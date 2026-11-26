const USGS_STAC_SEARCH_URL = 'https://landsatlook.usgs.gov/stac-server/search';
const USGS_SIGN_URL = 'https://landsatlook.usgs.gov/dynamic-tiler/sign';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Range',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

async function fetchWithRetry(url, init, attempts = 3) {
  let lastErr = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const resp = await fetch(url, init);
      if (
        (resp.status === 500 ||
          resp.status === 502 ||
          resp.status === 503 ||
          resp.status === 504) &&
        i < attempts - 1
      ) {
        await new Promise((r) => setTimeout(r, 350 * (i + 1)));
        continue;
      }
      return resp;
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 350 * (i + 1)));
      }
    }
  }
  throw lastErr ?? new Error('Upstream fetch failed');
}

// Per-isolate cache of presigned URLs. Each deck.gl tile is a separate Range
// request, so without this every tile triggers its own USGS sign call.
// USGS signatures can be valid for only a few minutes (they inherit the expiry
// of USGS's rotating AWS credentials), so each entry lives until the URL's own
// `Expires` time minus a safety margin.
// Only resolved strings are cached: Workers forbid awaiting a promise created
// by another request ("This promise was created by a request that has since
// ended"), so in-flight sign calls must not be shared across requests.
const SIGN_EXPIRY_MARGIN_MS = 60 * 1000;
const SIGN_FALLBACK_TTL_MS = 3 * 60 * 1000;
const SIGN_CACHE_MAX = 2000;
const signCache = new Map(); // s3Url -> { signed, expiresAt }

function signedUrlUsableUntil(signed) {
  const m = /[?&]Expires=(\d+)/.exec(signed);
  if (!m) return Date.now() + SIGN_FALLBACK_TTL_MS;
  return Number(m[1]) * 1000 - SIGN_EXPIRY_MARGIN_MS;
}

async function signS3Url(s3Url, { fresh = false } = {}) {
  if (!s3Url || !s3Url.startsWith('s3://usgs-landsat/')) {
    throw new Error(`Disallowed S3 URL: ${s3Url}`);
  }
  if (!fresh) {
    const cached = signCache.get(s3Url);
    if (cached && cached.expiresAt > Date.now()) return cached.signed;
  }

  const signed = await signS3UrlUncached(s3Url);
  const expiresAt = signedUrlUsableUntil(signed);
  signCache.delete(s3Url);
  if (expiresAt > Date.now()) {
    signCache.set(s3Url, { signed, expiresAt });
    if (signCache.size > SIGN_CACHE_MAX) {
      signCache.delete(signCache.keys().next().value);
    }
  }
  return signed;
}

/**
 * GET/HEAD an S3 object through a presigned URL. If S3 rejects it (expired or
 * revoked signature -> 403, transient 5xx, or a dropped connection), re-sign
 * and retry once.
 */
async function fetchS3(s3Url, init) {
  let resp = null;
  try {
    resp = await fetch(await signS3Url(s3Url), init);
    if (resp.status !== 403 && resp.status < 500) return resp;
  } catch {
    // fall through to a fresh signature
  }
  try {
    resp?.body?.cancel();
  } catch {
    // ignore
  }
  return fetch(await signS3Url(s3Url, { fresh: true }), init);
}

async function signS3UrlUncached(s3Url) {
  const resp = await fetchWithRetry(USGS_SIGN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ urls: [s3Url] }),
  });
  if (!resp.ok) {
    throw new Error(`USGS sign failed (${resp.status}): ${await resp.text()}`);
  }
  const json = await resp.json();
  const signed = json.signed_urls?.[0];
  if (!signed) throw new Error('Missing signed URL from USGS');
  return signed;
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    try {
      if (url.pathname === '/api/health') {
        return jsonResponse({ ok: true, runtime: globalThis.NIGHTSIGHT_RUNTIME ?? 'cloudflare-worker' });
      }

      if (url.pathname === '/api/stac/search' && request.method === 'POST') {
        const body = await request.text();
        const upstream = await fetchWithRetry(USGS_STAC_SEARCH_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        });
        const text = await upstream.text();
        return new Response(text, {
          status: upstream.status,
          headers: {
            ...CORS_HEADERS,
            'Content-Type': upstream.headers.get('content-type') || 'application/json',
          },
        });
      }

      if (url.pathname === '/api/s3-asset' && (request.method === 'GET' || request.method === 'HEAD')) {
        const s3Url = url.searchParams.get('s3Url');
        const download = url.searchParams.get('download');
        const headers = new Headers();
        const range = request.headers.get('range');
        if (range) headers.set('Range', range);

        const upstream = await fetchS3(s3Url, { method: request.method, headers });
        const outHeaders = new Headers(CORS_HEADERS);
        outHeaders.set(
          'Content-Type',
          upstream.headers.get('content-type') || 'application/octet-stream'
        );
        outHeaders.set('Accept-Ranges', 'bytes');
        const cl = upstream.headers.get('content-length');
        if (cl) outHeaders.set('Content-Length', cl);
        const cr = upstream.headers.get('content-range');
        if (cr) outHeaders.set('Content-Range', cr);
        if (download) {
          outHeaders.set('Content-Disposition', `attachment; filename="${download}"`);
        } else {
          outHeaders.set('Cache-Control', 'public, max-age=3600');
        }

        return new Response(request.method === 'HEAD' ? null : upstream.body, {
          status: upstream.status,
          headers: outHeaders,
        });
      }

      if (url.pathname === '/api/cog-overview' && request.method === 'GET') {
        const s3Url = url.searchParams.get('s3Url');
        const requestedBytes = Number(url.searchParams.get('maxBytes') || '1650000');
        const maxBytes = Math.min(Math.max(requestedBytes, 131072), 8_000_000);
        const upstream = await fetchS3(s3Url, {
          headers: { Range: `bytes=0-${maxBytes - 1}` },
        });
        if (!upstream.ok && upstream.status !== 206) {
          return jsonResponse(
            { error: `S3 Range fetch failed (${upstream.status})` },
            upstream.status
          );
        }

        const outHeaders = new Headers(CORS_HEADERS);
        outHeaders.set('Content-Type', 'image/tiff');
        outHeaders.set('Cache-Control', 'public, max-age=1800');
        const cl = upstream.headers.get('content-length');
        if (cl) outHeaders.set('Content-Length', cl);

        return new Response(upstream.body, {
          status: 200,
          headers: outHeaders,
        });
      }

      return jsonResponse({ error: `Not found: ${url.pathname}` }, 404);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Worker error' },
        500
      );
    }
  },
};

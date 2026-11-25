import { defineConfig, type Plugin, type Connect } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { IncomingMessage, ServerResponse } from 'node:http';

const USGS_STAC_SEARCH_URL = 'https://landsatlook.usgs.gov/stac-server/search';
const USGS_SIGN_URL = 'https://landsatlook.usgs.gov/dynamic-tiler/sign';
const SIGN_CACHE_TTL_MS = 40 * 60 * 1000; // 40 minutes (USGS tokens last >1 hr)

interface CachedSignEntry {
  signedUrl: string;
  expiresAt: number;
}

const signCache = new Map<string, CachedSignEntry>();

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.end(body);
}

function isAllowedS3Url(url: string): boolean {
  return url.startsWith('s3://usgs-landsat/');
}

async function signS3Urls(urls: string[]): Promise<string[]> {
  const now = Date.now();
  const results: string[] = new Array(urls.length);
  const missingIndices: number[] = [];
  const missingUrls: string[] = [];

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    if (!isAllowedS3Url(url)) {
      throw new Error(`Disallowed S3 URL: ${url}`);
    }
    const cached = signCache.get(url);
    if (cached && cached.expiresAt > now) {
      results[i] = cached.signedUrl;
    } else {
      missingIndices.push(i);
      missingUrls.push(url);
    }
  }

  if (missingUrls.length > 0) {
    const resp = await fetch(USGS_SIGN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urls: missingUrls }),
    });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`USGS sign failed (${resp.status}): ${text}`);
    }
    const json = (await resp.json()) as { signed_urls?: string[] };
    const signed = json.signed_urls ?? [];
    for (let j = 0; j < missingIndices.length; j++) {
      const idx = missingIndices[j];
      const sUrl = signed[j];
      if (!sUrl) {
        throw new Error(`Missing signed URL for ${urls[idx]}`);
      }
      signCache.set(urls[idx], {
        signedUrl: sUrl,
        expiresAt: now + SIGN_CACHE_TTL_MS,
      });
      results[idx] = sUrl;
    }
  }

  return results;
}

function attachMiddleware(middlewares: Connect.Server): void {
  middlewares.use(async (req, res, next) => {
    const rawUrl = req.url ?? '';
    if (!rawUrl.startsWith('/api/')) {
      next();
      return;
    }

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
      res.end();
      return;
    }

    const parsed = new URL(rawUrl, 'http://localhost');

    try {
      // 1. Proxy STAC Search
      if (parsed.pathname === '/api/stac/search' && req.method === 'POST') {
        const body = await readBody(req);
        const upstream = await fetch(USGS_STAC_SEARCH_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        });
        const text = await upstream.text();
        res.statusCode = upstream.status;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.end(text);
        return;
      }

      // 2. Presign S3 URLs
      if (parsed.pathname === '/api/sign' && req.method === 'POST') {
        const body = await readBody(req);
        const payload = JSON.parse(body || '{}') as { urls?: string[] };
        if (!Array.isArray(payload.urls) || payload.urls.length === 0) {
          sendJson(res, 400, { error: 'urls array is required' });
          return;
        }
        const signedUrls = await signS3Urls(payload.urls);
        sendJson(res, 200, { signed_urls: signedUrls });
        return;
      }

      // 3. Single-range COG Overview stream
      if (parsed.pathname === '/api/cog-overview' && req.method === 'GET') {
        const s3Url = parsed.searchParams.get('s3Url');
        const maxBytesParam = Number(parsed.searchParams.get('maxBytes') ?? '1600000');
        const maxBytes = Number.isFinite(maxBytesParam)
          ? Math.min(Math.max(maxBytesParam, 65536), 12_000_000)
          : 1_600_000;

        if (!s3Url || !isAllowedS3Url(s3Url)) {
          sendJson(res, 400, { error: 'Valid s3Url (s3://usgs-landsat/...) is required' });
          return;
        }

        const [signedUrl] = await signS3Urls([s3Url]);
        const rangeResp = await fetch(signedUrl, {
          headers: { Range: `bytes=0-${maxBytes - 1}` },
        });
        if (!rangeResp.ok && rangeResp.status !== 206) {
          const errText = await rangeResp.text();
          sendJson(res, rangeResp.status, { error: `S3 Range error: ${errText.slice(0, 300)}` });
          return;
        }

        const arrBuf = await rangeResp.arrayBuffer();
        const buf = Buffer.from(arrBuf);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Length', String(buf.length));
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.end(buf);
        return;
      }

      // 4. S3 asset proxy with HTTP Range support (COGs for deck.gl-raster, MTL.json, Browse JPEGs, GeoTIFF download)
      if (parsed.pathname === '/api/s3-asset' && (req.method === 'GET' || req.method === 'HEAD')) {
        const s3Url = parsed.searchParams.get('s3Url');
        const downloadName = parsed.searchParams.get('download');

        if (!s3Url || !isAllowedS3Url(s3Url)) {
          sendJson(res, 400, { error: 'Valid s3Url (s3://usgs-landsat/...) is required' });
          return;
        }

        const [signedUrl] = await signS3Urls([s3Url]);
        const rangeHeader = req.headers.range;
        const upstreamHeaders: Record<string, string> = {};
        if (typeof rangeHeader === 'string' && rangeHeader.trim()) {
          upstreamHeaders.Range = rangeHeader;
        }

        const upstream = await fetch(signedUrl, {
          method: req.method,
          headers: upstreamHeaders,
        });
        if (!upstream.ok && upstream.status !== 206) {
          const errText = await upstream.text();
          sendJson(res, upstream.status, { error: `S3 asset error: ${errText.slice(0, 300)}` });
          return;
        }

        let contentType = upstream.headers.get('content-type') || 'application/octet-stream';
        if (s3Url.endsWith('.json')) contentType = 'application/json';
        else if (s3Url.endsWith('.jpeg') || s3Url.endsWith('.jpg')) contentType = 'image/jpeg';
        else if (s3Url.endsWith('.TIF') || s3Url.endsWith('.tif')) contentType = 'image/tiff';

        res.statusCode = upstream.status;
        res.setHeader('Content-Type', contentType);
        res.setHeader('Accept-Ranges', 'bytes');
        const contentLen = upstream.headers.get('content-length');
        if (contentLen) res.setHeader('Content-Length', contentLen);
        const contentRange = upstream.headers.get('content-range');
        if (contentRange) res.setHeader('Content-Range', contentRange);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
        if (downloadName) {
          const safeName = downloadName.replace(/[^a-zA-Z0-9._-]/g, '_');
          res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
        }

        if (req.method === 'HEAD') {
          res.end();
          return;
        }

        if (!upstream.body) {
          const arrBuf = await upstream.arrayBuffer();
          res.end(Buffer.from(arrBuf));
          return;
        }

        const reader = upstream.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) res.write(Buffer.from(value));
        }
        res.end();
        return;
      }

      sendJson(res, 404, { error: `Unknown API route: ${parsed.pathname}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal proxy error';
      sendJson(res, 500, { error: message });
    }
  });
}

function usgsNighttimeProxyPlugin(): Plugin {
  return {
    name: 'usgs-nighttime-proxy',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), usgsNighttimeProxyPlugin()],
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/maplibre-gl')) return 'vendor-maplibre';
          if (
            id.includes('node_modules/@deck.gl') ||
            id.includes('node_modules/@luma.gl') ||
            id.includes('node_modules/@developmentseed') ||
            id.includes('node_modules/@loaders.gl')
          ) {
            return 'vendor-deckgl-raster';
          }
          if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
        },
      },
    },
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    esbuildOptions: {
      target: 'esnext',
    },
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
});

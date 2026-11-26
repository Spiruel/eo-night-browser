// Runs the Cloudflare Worker's fetch handler on Node for Google Cloud Run, the
// fallback proxy when *.workers.dev is blocked. deploy.sh copies worker.js here.
import http from 'node:http';
import { Readable } from 'node:stream';
import worker from './worker.js';

globalThis.NIGHTSIGHT_RUNTIME = 'cloud-run';

// Unlike Cloudflare, Cloud Run bills for egress, so only serve the NightSight
// site (and local dev) rather than act as an open Landsat download proxy.
// Browsers send Origin on CORS fetches and Referer on download links.
const ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGINS ?? 'https://spiruel.github.io,http://localhost,http://127.0.0.1'
).split(',');

function isAllowed(req) {
  const path = (req.url ?? '').split('?')[0];
  if (req.method === 'OPTIONS' || path === '/api/health') return true;
  const source = req.headers.origin ?? req.headers.referer ?? '';
  return ALLOWED_ORIGINS.some(
    (o) => source === o || source.startsWith(`${o}/`) || source.startsWith(`${o}:`)
  );
}

const server = http.createServer(async (req, res) => {
  if (!isAllowed(req)) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Origin not allowed' }));
    return;
  }
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  try {
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, {
      method: req.method,
      headers: Object.entries(req.headers).flatMap(([k, v]) =>
        v === undefined ? [] : [[k, Array.isArray(v) ? v.join(', ') : v]]
      ),
      body: hasBody ? Readable.toWeb(req) : undefined,
      duplex: hasBody ? 'half' : undefined,
      signal: abort.signal,
    });
    const response = await worker.fetch(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body && req.method !== 'HEAD') {
      Readable.fromWeb(response.body).on('error', () => res.destroy()).pipe(res);
    } else {
      res.end();
    }
  } catch (err) {
    if (res.headersSent) return res.destroy();
    res.writeHead(500, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(JSON.stringify({ error: String(err?.message ?? err) }));
  }
});

server.listen(Number(process.env.PORT) || 8080);

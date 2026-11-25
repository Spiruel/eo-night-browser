import { useSyncExternalStore } from 'react';

/**
 * Reachability tracking for the USGS CORS proxy (Cloudflare Worker).
 *
 * USGS STAC search and the s3://usgs-landsat bucket do not send CORS headers
 * that browsers accept, so live search and COG streaming must go through the
 * proxy. Some workplace / university networks, VPNs and privacy extensions
 * block *.workers.dev, so we detect that and tell the user instead of failing
 * silently.
 */

const DEFAULT_WORKER_URL = 'https://nightsight-usgs-proxy.spiruel.workers.dev';

export const API_BASE = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
  (import.meta.env.DEV ? '' : DEFAULT_WORKER_URL)
)
  .trim()
  .replace(/\/$/, '');

export const USE_LIVE_API = Boolean(API_BASE) || import.meta.env.DEV;

export const PROXY_HOST = (() => {
  if (!API_BASE) return 'the local dev proxy';
  try {
    return new URL(API_BASE).host;
  } catch {
    return API_BASE;
  }
})();

/**
 * Debug: `?debug=proxy-blocked` makes every proxy call fail as if a web filter
 * blocked it, so the offline fallback and map notice can be previewed.
 */
export const DEBUG_PARAM = 'debug';
export const DEBUG_PROXY_BLOCKED_VALUE = 'proxy-blocked';
export const SIMULATE_PROXY_BLOCKED =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get(DEBUG_PARAM) ===
    DEBUG_PROXY_BLOCKED_VALUE;

if (SIMULATE_PROXY_BLOCKED) {
  console.info(
    `[NightSight] Simulating a blocked data proxy (?${DEBUG_PARAM}=${DEBUG_PROXY_BLOCKED_VALUE}).`
  );
}

/** Keep the debug flag on URLs the app rewrites into the address bar. */
export function preserveDebugParam(params: URLSearchParams): URLSearchParams {
  if (SIMULATE_PROXY_BLOCKED) params.set(DEBUG_PARAM, DEBUG_PROXY_BLOCKED_VALUE);
  return params;
}

export type ProxyState = 'unknown' | 'ok' | 'unreachable';

let state: ProxyState =
  USE_LIVE_API && !SIMULATE_PROXY_BLOCKED ? 'unknown' : 'unreachable';
const listeners = new Set<() => void>();

function setState(next: ProxyState): void {
  if (state === next) return;
  state = next;
  listeners.forEach((l) => l());
}

export function getProxyState(): ProxyState {
  return state;
}

export function isProxyUnreachable(): boolean {
  return state === 'unreachable';
}

export function subscribeProxyState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export class ProxyUnreachableError extends Error {
  constructor(cause?: unknown) {
    super(
      `Couldn't reach the NightSight data proxy (${PROXY_HOST}). It may be blocked by your network, VPN or a browser extension.`
    );
    this.name = 'ProxyUnreachableError';
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

function isTimeoutOrNetworkError(err: unknown): boolean {
  if (err instanceof TypeError) return true; // fetch network / CORS / TLS failure
  if (err instanceof DOMException) {
    return err.name === 'TimeoutError' || err.name === 'AbortError';
  }
  return false;
}

/**
 * fetch() against the proxy. Marks the proxy unreachable on network errors,
 * timeouts, or an HTML response (typical of a web-filter block page), and
 * throws ProxyUnreachableError in those cases. Any other response (including
 * JSON 4xx/5xx from the Worker) counts as reachable and is returned as-is.
 */
export async function proxyFetch(
  path: string,
  init: RequestInit = {},
  timeoutMs = 20_000
): Promise<Response> {
  if (SIMULATE_PROXY_BLOCKED) {
    setState('unreachable');
    throw new ProxyUnreachableError();
  }
  let resp: Response;
  try {
    resp = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (isTimeoutOrNetworkError(err) && !init.signal?.aborted) {
      setState('unreachable');
      throw new ProxyUnreachableError(err);
    }
    throw err;
  }

  const ct = resp.headers.get('content-type') ?? '';
  if (ct.includes('text/html')) {
    setState('unreachable');
    throw new ProxyUnreachableError();
  }
  setState('ok');
  return resp;
}

let healthPromise: Promise<ProxyState> | null = null;

/** Probe /api/health once (or again with force=true, e.g. from a Retry button). */
export function checkProxyHealth(force = false): Promise<ProxyState> {
  if (!USE_LIVE_API) return Promise.resolve(state);
  if (healthPromise && !force) return healthPromise;
  healthPromise = (async () => {
    try {
      const resp = await proxyFetch('/api/health', {}, 10_000);
      if (!resp.ok) setState('unreachable');
    } catch {
      setState('unreachable');
    }
    return state;
  })();
  return healthPromise;
}

/** React hook: re-renders when the proxy reachability state changes. */
export function useProxyState(): ProxyState {
  return useSyncExternalStore(subscribeProxyState, getProxyState, getProxyState);
}

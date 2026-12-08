import { useSyncExternalStore } from 'react';
import { trackEventOnce } from './telemetry';

/**
 * Reachability tracking for the USGS CORS proxy (Google Cloud Run).
 *
 * USGS STAC search and the s3://usgs-landsat bucket do not send CORS headers
 * that browsers accept, so live search and COG streaming must go through the
 * proxy. Some networks, VPNs and privacy extensions block proxy domains, so we
 * detect that and tell the user instead of failing silently.
 */

// Temporarily disabled while workers.dev fails over inconsistently.
// const DEFAULT_WORKER_URL = 'https://nightsight-usgs-proxy.spiruel.workers.dev';
const DEFAULT_CLOUD_RUN_URL = 'https://nightsight-usgs-proxy-978104842457.us-west1.run.app';
const DEFAULT_FALLBACK_URL = '';

function normalizeBase(value: string | undefined): string {
  return (value ?? '').trim().replace(/\/$/, '');
}

const PRIMARY_BASE = normalizeBase(
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
    (import.meta.env.DEV ? '' : DEFAULT_CLOUD_RUN_URL)
);
const FALLBACK_BASE = normalizeBase(
  (import.meta.env.VITE_API_FALLBACK_URL as string | undefined) ??
    (import.meta.env.DEV ? '' : DEFAULT_FALLBACK_URL)
);

/**
 * Proxies in order of preference. When a fallback is configured, it is tried
 * once the primary has failed in this page load.
 */
const API_BASES = [
  PRIMARY_BASE,
  ...(FALLBACK_BASE && FALLBACK_BASE !== PRIMARY_BASE ? [FALLBACK_BASE] : []),
];
let activeBaseIndex = 0;

/** Base URL of the proxy currently in use ('' = same-origin dev proxy). */
export function getApiBase(): string {
  return API_BASES[activeBaseIndex];
}

export const USE_LIVE_API = Boolean(PRIMARY_BASE) || import.meta.env.DEV;

function hostOf(base: string): string {
  if (!base) return 'the local dev proxy';
  try {
    return new URL(base).host;
  } catch {
    return base;
  }
}

/** Every proxy host, for messages shown once all of them are unreachable. */
export const PROXY_HOST = API_BASES.map(hostOf).join(' and ');

/**
 * Debug: `?debug=proxy-blocked` makes every proxy call fail as if a web filter
 * blocked it, so the offline fallback and map notice can be previewed.
 * `?debug=primary-blocked` blocks only the primary, to preview the failover.
 */
export const DEBUG_PARAM = 'debug';
export const DEBUG_PROXY_BLOCKED_VALUE = 'proxy-blocked';
export const DEBUG_PRIMARY_BLOCKED_VALUE = 'primary-blocked';
const DEBUG_VALUE =
  typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get(DEBUG_PARAM)
    : null;
export const SIMULATE_PROXY_BLOCKED = DEBUG_VALUE === DEBUG_PROXY_BLOCKED_VALUE;
const SIMULATE_PRIMARY_BLOCKED = DEBUG_VALUE === DEBUG_PRIMARY_BLOCKED_VALUE;

if (SIMULATE_PROXY_BLOCKED || SIMULATE_PRIMARY_BLOCKED) {
  console.info(`[NightSight] Simulating a blocked data proxy (?${DEBUG_PARAM}=${DEBUG_VALUE}).`);
}

/** Keep the debug flag on URLs the app rewrites into the address bar. */
export function preserveDebugParam(params: URLSearchParams): URLSearchParams {
  if (SIMULATE_PROXY_BLOCKED || SIMULATE_PRIMARY_BLOCKED) {
    params.set(DEBUG_PARAM, DEBUG_VALUE as string);
  }
  return params;
}

export type ProxyState = 'unknown' | 'ok' | 'unreachable';

let state: ProxyState =
  USE_LIVE_API && !SIMULATE_PROXY_BLOCKED ? 'unknown' : 'unreachable';
const listeners = new Set<() => void>();

function setState(next: ProxyState): void {
  if (state === next) return;
  if (state === 'unreachable' && next === 'ok') {
    trackEventOnce('proxy_recovered', 'proxy_recovered');
  }
  state = next;
  listeners.forEach((l) => l());
}

export type UnreachableReason =
  | 'network' // fetch TypeError: DNS/firewall block, TLS interception, CORS-less block page, offline
  | 'timeout'
  | 'block-page' // HTML response with a 2xx-4xx status
  | 'health-status' // /api/health answered but not OK
  | 'simulated'; // ?debug=proxy-blocked

/**
 * Report why a proxy failed (once per proxy per page load). Only the last
 * proxy in the list marks the app unreachable; earlier ones fail over.
 */
function markUnreachable(
  reason: UnreachableReason,
  path: string,
  status?: number,
  baseIndex = API_BASES.length - 1
): void {
  const host = hostOf(API_BASES[baseIndex]);
  trackEventOnce(`proxy_unreachable:${host}`, 'proxy_unreachable', {
    reason,
    host,
    endpoint: path.split('?')[0],
    ...(status !== undefined ? { status } : {}),
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    simulated: SIMULATE_PROXY_BLOCKED || SIMULATE_PRIMARY_BLOCKED,
  });
  if (baseIndex === API_BASES.length - 1) setState('unreachable');
}

export function getProxyState(): ProxyState {
  return state;
}

export function isProxyUnreachable(): boolean {
  return state === 'unreachable';
}

/** Index into the proxy list; changes when the app fails over. */
export function getActiveProxyIndex(): number {
  return activeBaseIndex;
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
 * fetch() against the active proxy. A network error, timeout, or non-5xx HTML
 * response (typical of a web-filter block page) fails over to the next proxy
 * and retries there; once none is left it throws ProxyUnreachableError. Any
 * other response (including JSON 4xx/5xx from the proxy) counts as reachable
 * and is returned as-is.
 */
export async function proxyFetch(
  path: string,
  init: RequestInit = {},
  timeoutMs = 20_000
): Promise<Response> {
  for (;;) {
    const baseIndex = activeBaseIndex;
    try {
      return await fetchFromProxy(baseIndex, path, init, timeoutMs);
    } catch (err) {
      if (!(err instanceof ProxyUnreachableError)) throw err;
      // Another request may already have failed over while this one was in flight.
      if (baseIndex !== activeBaseIndex) continue;
      if (baseIndex + 1 >= API_BASES.length) throw err;
      activeBaseIndex = baseIndex + 1;
      trackEventOnce('proxy_failover', 'proxy_failover', {
        to: hostOf(API_BASES[activeBaseIndex]),
      });
      listeners.forEach((l) => l());
    }
  }
}

async function fetchFromProxy(
  baseIndex: number,
  path: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  if (SIMULATE_PROXY_BLOCKED || (SIMULATE_PRIMARY_BLOCKED && baseIndex === 0)) {
    markUnreachable('simulated', path, undefined, baseIndex);
    throw new ProxyUnreachableError();
  }
  let resp: Response;
  try {
    resp = await fetch(`${API_BASES[baseIndex]}${path}`, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (isTimeoutOrNetworkError(err) && !init.signal?.aborted) {
      const isTimeout =
        err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError');
      markUnreachable(isTimeout ? 'timeout' : 'network', path, undefined, baseIndex);
      throw new ProxyUnreachableError(err);
    }
    throw err;
  }

  const ct = resp.headers.get('content-type') ?? '';
  // HTML on a 2xx-4xx is typically a web-filter block page. HTML on a 5xx is
  // Cloudflare's own transient error page (e.g. 520): the proxy is reachable,
  // so hand the error response back for the caller to retry.
  if (ct.includes('text/html') && resp.status < 500) {
    markUnreachable('block-page', path, resp.status, baseIndex);
    throw new ProxyUnreachableError();
  }
  if (path === '/api/health' && !resp.ok) {
    markUnreachable('health-status', path, resp.status, baseIndex);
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
      await proxyFetch('/api/health', {}, 10_000);
    } catch {
      // proxyFetch already marked the proxy unreachable with a reason.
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

/** React hook: the active proxy's index, which changes on failover. */
export function useActiveProxyIndex(): number {
  return useSyncExternalStore(subscribeProxyState, getActiveProxyIndex, getActiveProxyIndex);
}

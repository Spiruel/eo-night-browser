/**
 * Thin wrapper over the shared, cookieless spiruel.github.io analytics loader
 * (https://spiruel.github.io/analytics.js, Umami Cloud). Events are aggregate
 * and carry no personal data; the loader is a no-op off spiruel.github.io.
 *
 * Reports go to Umami's own domain, not the data proxy, so "proxy blocked"
 * events still arrive when *.workers.dev is filtered.
 */

type EventData = Record<string, string | number | boolean>;

interface SpiruelAnalytics {
  track: (name: string, data?: EventData) => void;
}

declare global {
  interface Window {
    spiruelAnalytics?: SpiruelAnalytics;
    spiruelAnalyticsQueue?: Array<[string, EventData | undefined]> | { push: (item: [string, EventData | undefined]) => void };
  }
}

const sentOnce = new Set<string>();

export function trackEvent(name: string, data?: EventData): void {
  try {
    if (window.spiruelAnalytics) {
      window.spiruelAnalytics.track(name, data);
      return;
    }
    // Loader not run yet: queue; it drains this on load.
    const q = (window.spiruelAnalyticsQueue ??= []);
    q.push([name, data]);
  } catch {
    // Analytics must never break the app.
  }
}

/** Track an event at most once per page load for a given key. */
export function trackEventOnce(key: string, name: string, data?: EventData): void {
  if (sentOnce.has(key)) return;
  sentOnce.add(key);
  trackEvent(name, data);
}

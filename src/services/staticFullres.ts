import { useSyncExternalStore } from 'react';

/**
 * Native-resolution COG crops around each highlight, published with the site
 * (scripts/prefetch_fullres_highlights.py). GitHub Pages serves byte ranges with
 * open CORS, so the GPU layer can stream these directly when the proxy is blocked.
 */
interface FullresManifest {
  scenes: Record<string, { bands: string[]; bbox: [number, number, number, number] }>;
}

const MANIFEST_PATH = './static-cache/fullres/manifest.json';

let manifest: FullresManifest | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function loadStaticFullresManifest(): Promise<void> {
  if (!loading) {
    loading = fetch(MANIFEST_PATH)
      .then((resp) => (resp.ok ? (resp.json() as Promise<FullresManifest>) : null))
      .then((json) => {
        if (!json?.scenes) return;
        manifest = json;
        listeners.forEach((fn) => fn());
      })
      .catch(() => {
        // No full-res cache in this build; overviews remain the fallback.
      });
  }
  return loading;
}

export function getStaticFullresUrl(sceneId: string, bandKey: string): string | null {
  if (!manifest?.scenes[sceneId]?.bands.includes(bandKey)) return null;
  const path = `./static-cache/fullres/${encodeURIComponent(sceneId)}_${encodeURIComponent(bandKey)}.tif`;
  return new URL(path, document.baseURI).href;
}

export function useStaticFullresReady(): boolean {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => manifest !== null,
    () => false
  );
}

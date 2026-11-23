import { fromArrayBuffer } from 'geotiff';
import type {
  BandKey,
  MtlCalibration,
  RasterOverview,
  SearchFilters,
  StacItem,
  StacSearchResponse,
} from '../types/landsat';
import { getDefaultCalibration, parseMtlJson } from '../utils/calibration';

const DEFAULT_WORKER_URL = 'https://nightsight-usgs-proxy.spiruel.workers.dev';

export const API_BASE = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
  (import.meta.env.DEV ? '' : DEFAULT_WORKER_URL)
)
  .trim()
  .replace(/\/$/, '');

export const USE_LIVE_API = Boolean(API_BASE) || import.meta.env.DEV;
const PREFER_STATIC_CACHE =
  !API_BASE &&
  !import.meta.env.DEV &&
  import.meta.env.VITE_STATIC_PAGES === 'true';

const USGS_CORS_SIGN_URL = 'https://landsatlook.usgs.gov/dynamic-tiler/sign';

const overviewCache = new Map<string, Promise<RasterOverview>>();
const mtlCache = new Map<string, Promise<MtlCalibration>>();
const itemCache = new Map<string, StacItem>();
let staticCatalogPromise: Promise<StacItem[]> | null = null;

async function loadStaticCatalog(): Promise<StacItem[]> {
  if (staticCatalogPromise) return staticCatalogPromise;
  staticCatalogPromise = (async () => {
    try {
      const resp = await fetch('./static-cache/stac-highlights.json');
      const ct = resp.headers.get('content-type') ?? '';
      if (!resp.ok || ct.includes('text/html')) return [];
      const data = (await resp.json()) as { items?: StacItem[] };
      const items = data.items ?? [];
      for (const feat of items) {
        itemCache.set(feat.id, feat);
      }
      return items;
    } catch {
      return [];
    }
  })();
  return staticCatalogPromise;
}

function bboxesIntersect(
  a: [number, number, number, number],
  b: [number, number, number, number]
): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

function filterStaticItems(
  items: StacItem[],
  bbox: [number, number, number, number],
  filters: SearchFilters
): StacItem[] {
  const allowedPlatforms =
    filters.platforms.length > 0 ? filters.platforms : ['LANDSAT_8', 'LANDSAT_9'];

  return items
    .filter((item) => {
      if (!bboxesIntersect(item.bbox, bbox)) return false;
      if (!allowedPlatforms.includes(item.properties.platform)) return false;

      const sun = item.properties['view:sun_elevation'] ?? 0;
      if (filters.orbitMode === 'night-only' && sun >= filters.maxSunElevation) {
        return false;
      }
      if (filters.orbitMode === 'twilight-and-night' && sun >= 10) return false;
      if (filters.orbitMode === 'day-only' && sun <= 15) return false;

      if (
        filters.wrsPath.trim() &&
        item.properties['landsat:wrs_path'] !==
          filters.wrsPath.trim().padStart(3, '0')
      ) {
        return false;
      }
      if (
        filters.wrsRow.trim() &&
        item.properties['landsat:wrs_row'] !==
          filters.wrsRow.trim().padStart(3, '0')
      ) {
        return false;
      }

      const day = item.properties.datetime.slice(0, 10);
      if (filters.startDate && day < filters.startDate) return false;
      if (filters.endDate && day > filters.endDate) return false;

      return true;
    })
    .slice(0, filters.limit);
}

export async function signS3UrlDirect(s3Url: string): Promise<string> {
  const resp = await fetch(USGS_CORS_SIGN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ urls: [s3Url] }),
  });
  if (!resp.ok) {
    throw new Error(`USGS sign failed (${resp.status})`);
  }
  const json = (await resp.json()) as { signed_urls?: string[] };
  const signed = json.signed_urls?.[0];
  if (!signed) throw new Error('Missing signed URL');
  return signed;
}

export async function fetchScenesByIds(ids: string[]): Promise<StacItem[]> {
  if (ids.length === 0) return [];
  let missing = ids.filter((id) => !itemCache.has(id));

  if (missing.length > 0 && PREFER_STATIC_CACHE) {
    await loadStaticCatalog();
    missing = ids.filter((id) => !itemCache.has(id));
  }

  if (missing.length > 0 && USE_LIVE_API) {
    try {
      const resp = await fetch(`${API_BASE}/api/stac/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collections: ['landsat-c2l1'],
          ids: missing,
          limit: missing.length,
        }),
      });
      const ct = resp.headers.get('content-type') ?? '';
      if (resp.ok && ct.includes('json')) {
        const data = (await resp.json()) as StacSearchResponse;
        for (const feat of data.features ?? []) {
          itemCache.set(feat.id, feat);
        }
      }
    } catch {
      // Fallback to static catalog below
    }
  }

  if (ids.some((id) => !itemCache.has(id)) && !PREFER_STATIC_CACHE) {
    await loadStaticCatalog();
  }

  return ids
    .map((id) => itemCache.get(id))
    .filter((item): item is StacItem => Boolean(item));
}

export function getS3AssetHref(item: StacItem, assetKey: string): string | null {
  const asset = item.assets?.[assetKey];
  if (!asset) return null;
  if (asset.alternate?.s3?.href) return asset.alternate.s3.href;
  return null;
}

export function getBrowseThumbnailProxyUrl(
  item: StacItem,
  large = false
): string | null {
  if (!USE_LIVE_API) return null;
  const key = large ? 'reduced_resolution_browse' : 'thumbnail';
  const s3Url = getS3AssetHref(item, key) ?? getS3AssetHref(item, 'thumbnail');
  if (!s3Url) return null;
  return `${API_BASE}/api/s3-asset?s3Url=${encodeURIComponent(s3Url)}`;
}

export async function searchLandsatScenes(
  bbox: [number, number, number, number],
  filters: SearchFilters
): Promise<StacSearchResponse> {
  if (USE_LIVE_API) {
    const query: Record<string, unknown> = {
      platform: {
        in:
          filters.platforms.length > 0
            ? filters.platforms
            : ['LANDSAT_8', 'LANDSAT_9'],
      },
    };

    if (filters.orbitMode === 'night-only') {
      query['view:sun_elevation'] = { lt: filters.maxSunElevation };
    } else if (filters.orbitMode === 'twilight-and-night') {
      query['view:sun_elevation'] = { lt: 10 };
    } else if (filters.orbitMode === 'day-only') {
      query['view:sun_elevation'] = { gt: 15 };
    }

    if (filters.wrsPath.trim()) {
      query['landsat:wrs_path'] = {
        eq: filters.wrsPath.trim().padStart(3, '0'),
      };
    }
    if (filters.wrsRow.trim()) {
      query['landsat:wrs_row'] = {
        eq: filters.wrsRow.trim().padStart(3, '0'),
      };
    }

    const body: Record<string, unknown> = {
      collections: ['landsat-c2l1'],
      bbox,
      limit: filters.limit,
      query,
    };

    if (filters.startDate || filters.endDate) {
      const startIso = filters.startDate ? `${filters.startDate}T00:00:00Z` : '..';
      const endIso = filters.endDate ? `${filters.endDate}T23:59:59Z` : '..';
      body.datetime = `${startIso}/${endIso}`;
    }

    const resp = await fetch(`${API_BASE}/api/stac/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`USGS STAC search failed (${resp.status}): ${text}`);
    }

    return (await resp.json()) as StacSearchResponse;
  }

  // Static GitHub Pages fallback using pre-cached Highlights STAC catalog
  const allStatic = await loadStaticCatalog();
  const matched = filterStaticItems(allStatic, bbox, filters);
  if (matched.length === 0) {
    throw new Error(
      'Static build includes the curated Highlight scenes. Select a Highlight or configure VITE_API_BASE_URL (Cloudflare Worker) for live arbitrary STAC search.'
    );
  }
  return {
    type: 'FeatureCollection',
    numberMatched: matched.length,
    numberReturned: matched.length,
    features: matched,
  };
}

export async function findMatchingDaytimeScenes(
  nightItem: StacItem,
  viewportBbox?: [number, number, number, number]
): Promise<StacItem[]> {
  const [w, s, e, n] = viewportBbox ?? nightItem.bbox;
  const cx = (w + e) / 2;
  const cy = (s + n) / 2;
  const tightBbox: [number, number, number, number] = [
    cx - 0.12,
    cy - 0.12,
    cx + 0.12,
    cy + 0.12,
  ];

  if (USE_LIVE_API) {
    try {
      const resp = await fetch(`${API_BASE}/api/stac/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collections: ['landsat-c2l1'],
          bbox: tightBbox,
          limit: 12,
          query: {
            'view:sun_elevation': { gt: 20 },
            platform: { in: ['LANDSAT_8', 'LANDSAT_9'] },
          },
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as StacSearchResponse;
        if (data.features && data.features.length > 0) {
          return [...data.features].sort((a, b) => {
            const ca = a.properties['eo:cloud_cover'] ?? 50;
            const cb = b.properties['eo:cloud_cover'] ?? 50;
            return ca - cb;
          });
        }
      }
    } catch {
      // Fall through to static cache check
    }
  }

  const allStatic = await loadStaticCatalog();
  return allStatic
    .filter(
      (it) =>
        (it.properties['view:sun_elevation'] ?? 0) > 15 &&
        bboxesIntersect(it.bbox, tightBbox)
    )
    .sort((a, b) => {
      const ca = a.properties['eo:cloud_cover'] ?? 50;
      const cb = b.properties['eo:cloud_cover'] ?? 50;
      return ca - cb;
    });
}

export async function findMatchingDaytimeScene(
  nightItem: StacItem,
  viewportBbox?: [number, number, number, number]
): Promise<StacItem | null> {
  const sorted = await findMatchingDaytimeScenes(nightItem, viewportBbox);
  return sorted[0] ?? null;
}

export function fetchSceneMtl(item: StacItem): Promise<MtlCalibration> {
  const existing = mtlCache.get(item.id);
  if (existing) return existing;

  const promise = (async () => {
    // 1. Try local/worker proxy if configured
    if (USE_LIVE_API) {
      const s3Url = getS3AssetHref(item, 'MTL.json');
      if (s3Url) {
        try {
          const resp = await fetch(
            `${API_BASE}/api/s3-asset?s3Url=${encodeURIComponent(s3Url)}`
          );
          if (resp.ok && (resp.headers.get('content-type') ?? '').includes('json')) {
            const json = await resp.json();
            return parseMtlJson(json, item.id, item.properties.platform);
          }
        } catch {
          // Fall through to CORS-open USGS MTL endpoint
        }
      }
    }

    // 2. Direct CORS-open USGS dynamic-tiler MTL endpoint (works from static GitHub Pages!)
    try {
      const directResp = await fetch(
        `https://landsatlook.usgs.gov/dynamic-tiler/scenes/${encodeURIComponent(item.id)}_MTL.json`
      );
      if (directResp.ok) {
        const json = await directResp.json();
        return parseMtlJson(json, item.id, item.properties.platform);
      }
    } catch {
      // Fall back to USGS Collection 2 nominal constants
    }

    return getDefaultCalibration(item.id, item.properties.platform);
  })();

  mtlCache.set(item.id, promise);
  return promise;
}

async function fetchBandBuffer(
  item: StacItem,
  bandKey: BandKey,
  hdMode: boolean
): Promise<ArrayBuffer> {
  if (PREFER_STATIC_CACHE) {
    const staticResp = await fetch(
      `./static-cache/cog/${encodeURIComponent(item.id)}_${encodeURIComponent(bandKey)}.tif`
    );
    const ct = staticResp.headers.get('content-type') ?? '';
    if (staticResp.ok && !ct.includes('text/html')) {
      return await staticResp.arrayBuffer();
    }
  }

  if (USE_LIVE_API) {
    const s3Url = getS3AssetHref(item, bandKey);
    if (!s3Url) {
      throw new Error(
        `Band "${bandKey}" S3 asset missing in STAC item ${item.id}`
      );
    }
    const maxBytes = hdMode ? 5_800_000 : 1_650_000;
    const resp = await fetch(
      `${API_BASE}/api/cog-overview?s3Url=${encodeURIComponent(s3Url)}&maxBytes=${maxBytes}`
    );
    const ct = resp.headers.get('content-type') ?? '';
    if (resp.ok && !ct.includes('text/html')) {
      return await resp.arrayBuffer();
    }
  }

  if (!PREFER_STATIC_CACHE) {
    const fallbackResp = await fetch(
      `./static-cache/cog/${encodeURIComponent(item.id)}_${encodeURIComponent(bandKey)}.tif`
    );
    const ct = fallbackResp.headers.get('content-type') ?? '';
    if (fallbackResp.ok && !ct.includes('text/html')) {
      return await fallbackResp.arrayBuffer();
    }
  }

  throw new Error(
    `Unable to stream ${bandKey} overview for ${item.id} without a CORS proxy/static cache.`
  );
}

export function fetchBandOverview(
  item: StacItem,
  bandKey: BandKey,
  hdMode = false
): Promise<RasterOverview> {
  const cacheKey = `${item.id}:${bandKey}:${hdMode ? 'hd' : 'std'}`;
  const existing = overviewCache.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    const buffer = await fetchBandBuffer(item, bandKey, hdMode);
    const tiff = await fromArrayBuffer(buffer);
    const imageCount = await tiff.getImageCount();

    const fullImg = await tiff.getImage(0);
    const fullWidth = fullImg.getWidth();
    const fullHeight = fullImg.getHeight();

    // Find the highest-resolution IFD whose tile/strip bytes all fit in our downloaded buffer
    let chosenIdx = -1;
    let chosenImage = null;

    for (let idx = 0; idx < imageCount; idx++) {
      const img = await tiff.getImage(idx);
      const fd = img.fileDirectory as {
        TileOffsets?: number[] | Uint32Array;
        TileByteCounts?: number[] | Uint32Array;
        StripOffsets?: number[] | Uint32Array;
        StripByteCounts?: number[] | Uint32Array;
      };

      const offsets = fd.TileOffsets ?? fd.StripOffsets;
      const counts = fd.TileByteCounts ?? fd.StripByteCounts;

      if (!offsets || !counts || offsets.length === 0) continue;

      let maxEnd = 0;
      for (let i = 0; i < offsets.length; i++) {
        const end = Number(offsets[i]) + Number(counts[i]);
        if (end > maxEnd) maxEnd = end;
      }

      if (maxEnd <= buffer.byteLength) {
        chosenIdx = idx;
        chosenImage = img;
        break;
      }
    }

    if (!chosenImage) {
      chosenIdx = imageCount - 1;
      chosenImage = await tiff.getImage(chosenIdx);
    }

    const rasters = await chosenImage.readRasters();
    const bandArray = Array.isArray(rasters) ? rasters[0] : rasters;
    const uint16 =
      bandArray instanceof Uint16Array
        ? bandArray
        : new Uint16Array(bandArray as ArrayLike<number>);

    return {
      data: uint16,
      width: chosenImage.getWidth(),
      height: chosenImage.getHeight(),
      fullWidth,
      fullHeight,
      ifdIndex: chosenIdx,
      bandKey,
    };
  })().catch((err) => {
    overviewCache.delete(cacheKey);
    throw err;
  });

  overviewCache.set(cacheKey, promise);
  return promise;
}

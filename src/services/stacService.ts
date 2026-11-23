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

const overviewCache = new Map<string, Promise<RasterOverview>>();
const mtlCache = new Map<string, Promise<MtlCalibration>>();
const itemCache = new Map<string, StacItem>();

export async function fetchScenesByIds(ids: string[]): Promise<StacItem[]> {
  if (ids.length === 0) return [];
  const missing = ids.filter((id) => !itemCache.has(id));

  if (missing.length > 0) {
    const resp = await fetch('/api/stac/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        collections: ['landsat-c2l1'],
        ids: missing,
        limit: missing.length,
      }),
    });

    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Failed loading scenes by ID (${resp.status}): ${text}`);
    }

    const data = (await resp.json()) as StacSearchResponse;
    for (const feat of data.features ?? []) {
      itemCache.set(feat.id, feat);
    }
  }

  return ids.map((id) => itemCache.get(id)).filter((item): item is StacItem => Boolean(item));
}

export function getS3AssetHref(item: StacItem, assetKey: string): string | null {
  const asset = item.assets?.[assetKey];
  if (!asset) return null;
  if (asset.alternate?.s3?.href) return asset.alternate.s3.href;
  return null;
}

export function getBrowseThumbnailProxyUrl(item: StacItem, large = false): string | null {
  const key = large ? 'reduced_resolution_browse' : 'thumbnail';
  const s3Url = getS3AssetHref(item, key) ?? getS3AssetHref(item, 'thumbnail');
  if (!s3Url) return null;
  return `/api/s3-asset?s3Url=${encodeURIComponent(s3Url)}`;
}

export async function searchLandsatScenes(
  bbox: [number, number, number, number],
  filters: SearchFilters
): Promise<StacSearchResponse> {
  const query: Record<string, unknown> = {
    platform: { in: filters.platforms.length > 0 ? filters.platforms : ['LANDSAT_8', 'LANDSAT_9'] },
  };

  if (filters.orbitMode === 'night-only') {
    query['view:sun_elevation'] = { lt: filters.maxSunElevation };
  } else if (filters.orbitMode === 'twilight-and-night') {
    query['view:sun_elevation'] = { lt: 10 };
  } else if (filters.orbitMode === 'day-only') {
    query['view:sun_elevation'] = { gt: 15 };
  }

  if (filters.wrsPath.trim()) {
    query['landsat:wrs_path'] = { eq: filters.wrsPath.trim().padStart(3, '0') };
  }
  if (filters.wrsRow.trim()) {
    query['landsat:wrs_row'] = { eq: filters.wrsRow.trim().padStart(3, '0') };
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

  const resp = await fetch('/api/stac/search', {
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

export async function findMatchingDaytimeScenes(
  nightItem: StacItem,
  viewportBbox?: [number, number, number, number]
): Promise<StacItem[]> {
  const [w, s, e, n] = viewportBbox ?? nightItem.bbox;
  const cx = (w + e) / 2;
  const cy = (s + n) / 2;
  const tightBbox: [number, number, number, number] = [cx - 0.12, cy - 0.12, cx + 0.12, cy + 0.12];

  const resp = await fetch('/api/stac/search', {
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

  if (!resp.ok) return [];
  const data = (await resp.json()) as StacSearchResponse;
  if (!data.features || data.features.length === 0) return [];

  // Prefer lowest cloud cover daytime scenes
  return [...data.features].sort((a, b) => {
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
    const s3Url = getS3AssetHref(item, 'MTL.json');
    if (!s3Url) {
      return getDefaultCalibration(item.id, item.properties.platform);
    }
    try {
      const resp = await fetch(`/api/s3-asset?s3Url=${encodeURIComponent(s3Url)}`);
      if (!resp.ok) {
        return getDefaultCalibration(item.id, item.properties.platform);
      }
      const json = await resp.json();
      return parseMtlJson(json, item.id, item.properties.platform);
    } catch {
      return getDefaultCalibration(item.id, item.properties.platform);
    }
  })();

  mtlCache.set(item.id, promise);
  return promise;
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
    const s3Url = getS3AssetHref(item, bandKey);
    if (!s3Url) {
      throw new Error(`Band "${bandKey}" S3 asset missing in STAC item ${item.id}`);
    }

    // Standard mode fetches 1.65 MB (covers IFD 3: ~954x973)
    // HD mode fetches 5.8 MB (covers IFD 2: ~1908x1946)
    const maxBytes = hdMode ? 5_800_000 : 1_650_000;
    const resp = await fetch(
      `/api/cog-overview?s3Url=${encodeURIComponent(s3Url)}&maxBytes=${maxBytes}`
    );

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Failed loading ${bandKey} overview (${resp.status}): ${errText}`);
    }

    const buffer = await resp.arrayBuffer();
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
      // Fallback to smallest overview
      chosenIdx = imageCount - 1;
      chosenImage = await tiff.getImage(chosenIdx);
    }

    const rasters = await chosenImage.readRasters();
    const bandArray = Array.isArray(rasters) ? rasters[0] : rasters;
    const uint16 =
      bandArray instanceof Uint16Array ? bandArray : new Uint16Array(bandArray as ArrayLike<number>);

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

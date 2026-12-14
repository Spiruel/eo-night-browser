import { fromArrayBuffer, fromUrl } from 'geotiff';
import {
  isDirectHttpCogScene,
  type BandKey,
  type DaytimeCompositeInfo,
  type MtlCalibration,
  type RasterOverview,
  type SearchFilters,
  type SearchSortBy,
  type StacItem,
  type StacSearchResponse,
} from '../types/landsat';

export interface GeocodeResult {
  displayName: string;
  lat: number;
  lng: number;
  bbox?: [number, number, number, number];
}

export interface DaytimeCompositeResult {
  composite: DaytimeCompositeInfo;
  allCandidates: StacItem[];
}
import { getDefaultCalibration, parseMtlJson } from '../utils/calibration';
import {
  getApiBase,
  USE_LIVE_API,
  isProxyUnreachable,
  proxyFetch,
  PROXY_HOST,
  ProxyUnreachableError,
} from './proxyHealth';

export { getApiBase, USE_LIVE_API };

/** Live proxy configured and not known to be blocked. */
function canUseProxy(): boolean {
  return USE_LIVE_API && !isProxyUnreachable();
}

const USGS_CORS_SIGN_URL = 'https://landsatlook.usgs.gov/dynamic-tiler/sign';

export function normalizeLng(lng: number): number {
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 && lng > 0 ? 180 : wrapped;
}

export function normalizeBbox(
  bbox: [number, number, number, number]
): [number, number, number, number] {
  const [rawW, rawS, rawE, rawN] = bbox;
  const clampedS = Math.max(-85, Math.min(85, rawS));
  const clampedN = Math.max(-85, Math.min(85, rawN));
  const centerLat = (clampedS + clampedN) / 2;
  const halfLat = Math.max(Math.abs(clampedN - clampedS) / 2, 0.175);
  const south = Math.max(-85, centerLat - halfLat);
  const north = Math.min(85, centerLat + halfLat);

  const rawSpanLng = Math.abs(rawE - rawW);
  if (rawSpanLng >= 359) {
    return [-180, south, 180, north];
  }

  const minSpanLng = Math.max(rawSpanLng, 0.35);
  const centerLng = normalizeLng((rawW + rawE) / 2);
  let west = centerLng - minSpanLng / 2;
  let east = centerLng + minSpanLng / 2;

  if (west < -180) {
    west = -180;
    east = Math.min(180, -180 + minSpanLng);
  } else if (east > 180) {
    east = 180;
    west = Math.max(-180, 180 - minSpanLng);
  }

  return [west, south, east, north];
}

async function postStacSearchWithRetry(
  body: Record<string, unknown>,
  attempts = 3
): Promise<StacSearchResponse> {
  let lastError: unknown = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const resp = await proxyFetch('/api/stac/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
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
      if (!resp.ok) {
        const text = await resp.text();
        throw new Error(`USGS STAC search failed (${resp.status}): ${text}`);
      }
      return (await resp.json()) as StacSearchResponse;
    } catch (err) {
      if (err instanceof ProxyUnreachableError) throw err;
      lastError = err;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 350 * (i + 1)));
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('USGS STAC search failed');
}

function pointToBboxDistSq(
  lng: number,
  lat: number,
  bbox: [number, number, number, number]
): number {
  const [w, s, e, n] = bbox;
  const dx = lng < w ? w - lng : lng > e ? lng - e : 0;
  const dy = lat < s ? s - lat : lat > n ? lat - n : 0;
  return dx * dx + dy * dy;
}

const overviewCache = new Map<string, Promise<RasterOverview>>();
const mtlCache = new Map<string, Promise<MtlCalibration>>();
const itemCache = new Map<string, StacItem>();
const staticSceneIds = new Set<string>();
let staticCatalogPromise: Promise<StacItem[]> | null = null;
let s2CatalogPromise: Promise<StacItem[]> | null = null;

export const SENTINEL2_CATALOG_URL =
  'https://huggingface.co/datasets/spiruel/sentinel2-nighttime-cogs/resolve/main/catalog.json';

function normalizeSentinel2Item(raw: StacItem): StacItem {
  const [west, south, east, north] = raw.bbox;
  const firstAsset = (raw.assets?.red ?? raw.assets?.blue ?? Object.values(raw.assets ?? {})[0]) as
    | (StacItem['assets'][string] & { 'proj:shape'?: [number, number]; 'proj:epsg'?: number })
    | undefined;
  const shape: [number, number] =
    raw.properties?.['proj:shape'] ?? firstAsset?.['proj:shape'] ?? [15000, 30000];
  const [h, w] = shape;
  const pxX = w > 0 ? (east - west) / w : 0.0001;
  const pxY = h > 0 ? (north - south) / h : 0.0001;
  const transform: [number, number, number, number, number, number] =
    raw.properties?.['proj:transform'] ?? [pxX, 0, west, 0, -pxY, north];

  return {
    ...raw,
    properties: {
      ...raw.properties,
      platform: raw.properties?.platform ?? 'sentinel-2a',
      'view:sun_elevation': raw.properties?.['view:sun_elevation'] ?? -45,
      'view:sun_azimuth': raw.properties?.['view:sun_azimuth'] ?? 0,
      'proj:epsg': raw.properties?.['proj:epsg'] ?? firstAsset?.['proj:epsg'] ?? 4326,
      'proj:shape': shape,
      'proj:transform': transform,
      sensorFamily: 'sentinel2',
      radiometricUnit: 'radiance',
      radiometricUnitLabel: 'W/m²/sr/µm',
      attribution:
        raw.properties?.attribution ?? 'Contains modified Copernicus Sentinel data 2025',
    },
  };
}

export async function fetchSentinel2NightCatalog(): Promise<StacItem[]> {
  if (s2CatalogPromise) return s2CatalogPromise;
  s2CatalogPromise = (async () => {
    try {
      const resp = await fetch(SENTINEL2_CATALOG_URL);
      if (!resp.ok) return [];
      const data = (await resp.json()) as { features?: StacItem[] };
      const items = (data.features ?? []).map(normalizeSentinel2Item);
      for (const feat of items) {
        itemCache.set(feat.id, feat);
      }
      return items;
    } catch {
      s2CatalogPromise = null;
      return [];
    }
  })();
  return s2CatalogPromise;
}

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
        staticSceneIds.add(feat.id);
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

function sortStacItems(
  items: StacItem[],
  sortBy: SearchSortBy,
  centerLng: number,
  centerLat: number
): StacItem[] {
  return [...items].sort((a, b) => {
    if (sortBy === 'newest') {
      return b.properties.datetime.localeCompare(a.properties.datetime);
    }
    if (sortBy === 'oldest') {
      return a.properties.datetime.localeCompare(b.properties.datetime);
    }
    if (sortBy === 'darkest') {
      const sa = a.properties['view:sun_elevation'] ?? 90;
      const sb = b.properties['view:sun_elevation'] ?? 90;
      if (Math.abs(sa - sb) > 1e-4) return sa - sb;
      return b.properties.datetime.localeCompare(a.properties.datetime);
    }
    if (sortBy === 'clearest') {
      const ca = a.properties['eo:cloud_cover'] ?? 101;
      const cb = b.properties['eo:cloud_cover'] ?? 101;
      if (Math.abs(ca - cb) > 1e-4) return ca - cb;
      return b.properties.datetime.localeCompare(a.properties.datetime);
    }
    const da = pointToBboxDistSq(centerLng, centerLat, a.bbox);
    const db = pointToBboxDistSq(centerLng, centerLat, b.bbox);
    if (Math.abs(da - db) > 1e-6) {
      return da - db;
    }
    return b.properties.datetime.localeCompare(a.properties.datetime);
  });
}

function itemMatchesMonthAndCloud(
  item: StacItem,
  filters: SearchFilters
): boolean {
  if (filters.selectedMonths.length > 0) {
    const month = Number(item.properties.datetime.slice(5, 7));
    if (!filters.selectedMonths.includes(month)) return false;
  }

  if (filters.orbitMode !== 'night-only' && filters.maxCloudCover < 100) {
    const cc = item.properties['eo:cloud_cover'];
    if (filters.orbitMode === 'day-only') {
      if (cc === undefined || cc < 0 || cc > filters.maxCloudCover) return false;
    } else if (cc !== undefined && cc >= 0 && cc > filters.maxCloudCover) {
      return false;
    }
  }

  return true;
}

export async function geocodePlace(query: string): Promise<GeocodeResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const coordMatch = trimmed.match(
    /^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/
  );
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return [
        {
          displayName: `Coordinates (${lat.toFixed(4)}°, ${lng.toFixed(4)}°)`,
          lat,
          lng,
          bbox: [
            Math.max(-180, lng - 0.45),
            Math.max(-85, lat - 0.35),
            Math.min(180, lng + 0.45),
            Math.min(85, lat + 0.35),
          ],
        },
      ];
    }
  }

  const resp = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(trimmed)}`
  );
  if (!resp.ok) {
    throw new Error(`Place search failed (${resp.status})`);
  }
  const rows = (await resp.json()) as Array<{
    display_name: string;
    lat: string;
    lon: string;
    boundingbox?: [string, string, string, string];
  }>;

  return rows.map((row) => {
    const lat = Number(row.lat);
    const lng = Number(row.lon);
    const bb = row.boundingbox;
    const bbox: [number, number, number, number] | undefined =
      bb && bb.length === 4
        ? [Number(bb[2]), Number(bb[0]), Number(bb[3]), Number(bb[1])]
        : undefined;
    return {
      displayName: row.display_name,
      lat,
      lng,
      bbox,
    };
  });
}

function filterStaticItems(
  items: StacItem[],
  bbox: [number, number, number, number],
  filters: SearchFilters
): StacItem[] {
  const allowedPlatforms =
    filters.platforms.length > 0 ? filters.platforms : ['LANDSAT_8', 'LANDSAT_9'];
  const centerLng = (bbox[0] + bbox[2]) / 2;
  const centerLat = (bbox[1] + bbox[3]) / 2;

  const filtered = items.filter((item) => {
    if (!bboxesIntersect(item.bbox, bbox)) return false;
    if (!allowedPlatforms.includes(item.properties.platform)) return false;

    const sun = item.properties['view:sun_elevation'] ?? 0;
    if (filters.orbitMode === 'night-only' && sun >= filters.maxSunElevation) {
      return false;
    }
    if (filters.orbitMode === 'twilight-and-night' && sun >= 10) return false;
    if (filters.orbitMode === 'day-only' && sun <= 15) return false;

    if (
      filters.collectionCategory !== 'all' &&
      item.properties['landsat:collection_category'] !== filters.collectionCategory
    ) {
      return false;
    }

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

    return itemMatchesMonthAndCloud(item, filters);
  });

  return sortStacItems(filtered, filters.sortBy, centerLng, centerLat).slice(
    0,
    filters.limit
  );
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

  if (missing.some((id) => id.startsWith('S2A_') || id.startsWith('S2B_'))) {
    await fetchSentinel2NightCatalog();
    missing = ids.filter((id) => !itemCache.has(id));
  }

  if (missing.length > 0) {
    await loadStaticCatalog();
    missing = ids.filter((id) => !itemCache.has(id));
  }

  const missingLandsat = missing.filter(
    (id) => !id.startsWith('S2A_') && !id.startsWith('S2B_')
  );

  if (missingLandsat.length > 0 && canUseProxy()) {
    try {
      const resp = await proxyFetch('/api/stac/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collections: ['landsat-c2l1'],
          ids: missingLandsat,
          limit: missingLandsat.length,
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
      // Proxy search failed; return whatever is already cached
    }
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
  return `${getApiBase()}/api/s3-asset?s3Url=${encodeURIComponent(s3Url)}`;
}

function filterSentinel2Items(
  items: StacItem[],
  normBbox: [number, number, number, number],
  filters: SearchFilters
): StacItem[] {
  if (filters.orbitMode === 'day-only') return [];
  const startDay = filters.startDate?.trim() || '';
  const endDay = filters.endDate?.trim() || '';
  return items.filter((item) => {
    if (!bboxesIntersect(item.bbox, normBbox)) return false;
    const day = item.properties.datetime.slice(0, 10);
    if (startDay && day < startDay) return false;
    if (endDay && day > endDay) return false;
    if (filters.selectedMonths.length > 0) {
      const m = Number(item.properties.datetime.slice(5, 7));
      if (!filters.selectedMonths.includes(m)) return false;
    }
    return true;
  });
}

export async function searchLandsatScenes(
  bbox: [number, number, number, number],
  filters: SearchFilters
): Promise<StacSearchResponse> {
  const normBbox = normalizeBbox(bbox);
  const centerLng = (normBbox[0] + normBbox[2]) / 2;
  const centerLat = (normBbox[1] + normBbox[3]) / 2;

  const activePlatforms =
    filters.platforms.length > 0
      ? filters.platforms
      : (['LANDSAT_9', 'LANDSAT_8', 'SENTINEL_2A'] as const);
  const wantS2 = activePlatforms.includes('SENTINEL_2A');
  const landsatPlatforms = activePlatforms.filter(
    (p): p is 'LANDSAT_8' | 'LANDSAT_9' => p === 'LANDSAT_8' || p === 'LANDSAT_9'
  );
  const wantLandsat = landsatPlatforms.length > 0;

  // 1. Client-side Sentinel-2A search against HF catalog (never calls USGS STAC)
  let s2Matches: StacItem[] = [];
  if (wantS2) {
    const allS2 = await fetchSentinel2NightCatalog();
    s2Matches = filterSentinel2Items(allS2, normBbox, filters);
  }

  // If ONLY Sentinel-2A is selected, return immediately without touching USGS STAC
  if (!wantLandsat) {
    const sorted = sortStacItems(s2Matches, filters.sortBy, centerLng, centerLat);
    return {
      type: 'FeatureCollection',
      numberMatched: sorted.length,
      numberReturned: sorted.length,
      features: sorted,
    };
  }

  const landsatFilters: SearchFilters = {
    ...filters,
    platforms: landsatPlatforms,
  };

  let landsatFeatures: StacItem[] = [];
  if (canUseProxy()) {
    try {
      const liveResp = await searchLandsatScenesLive(normBbox, landsatFilters);
      landsatFeatures = liveResp.features ?? [];
    } catch (err) {
      // Blocked proxy: fall through to the bundled Highlights catalog below.
      if (!(err instanceof ProxyUnreachableError)) {
        if (s2Matches.length === 0) throw err;
      } else {
        const allStatic = await loadStaticCatalog();
        landsatFeatures = filterStaticItems(allStatic, normBbox, landsatFilters);
      }
    }
  } else {
    const allStatic = await loadStaticCatalog();
    landsatFeatures = filterStaticItems(allStatic, normBbox, landsatFilters);
  }

  const combined = sortStacItems(
    [...s2Matches, ...landsatFeatures],
    filters.sortBy,
    centerLng,
    centerLat
  ).slice(0, filters.limit);

  if (combined.length === 0 && !canUseProxy()) {
    throw new Error(
      USE_LIVE_API
        ? `Live Landsat search needs the NightSight data proxy (${PROXY_HOST}), which your browser can't reach. Curated Landsat & Sentinel-2A Highlights remain available — see the notice on the map.`
        : 'Static build includes the curated Landsat & Sentinel-2A Highlight scenes. Select a Highlight or pan over a covered region.'
    );
  }

  return {
    type: 'FeatureCollection',
    numberMatched: combined.length,
    numberReturned: combined.length,
    features: combined,
  };
}

async function searchLandsatScenesLive(
  normBbox: [number, number, number, number],
  filters: SearchFilters
): Promise<StacSearchResponse> {
  {
    const centerLng = (normBbox[0] + normBbox[2]) / 2;
    const centerLat = (normBbox[1] + normBbox[3]) / 2;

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
      if (filters.maxCloudCover < 100) {
        query['eo:cloud_cover'] = { lte: filters.maxCloudCover };
      }
    }

    if (filters.collectionCategory !== 'all') {
      query['landsat:collection_category'] = {
        eq: filters.collectionCategory,
      };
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

    const requestLimit =
      filters.selectedMonths.length > 0
        ? Math.min(120, Math.max(filters.limit * 2, 60))
        : filters.limit;

    const body: Record<string, unknown> = {
      collections: ['landsat-c2l1'],
      bbox: normBbox,
      limit: requestLimit,
      query,
    };

    if (filters.startDate || filters.endDate) {
      const startIso = filters.startDate ? `${filters.startDate}T00:00:00Z` : '..';
      const endIso = filters.endDate ? `${filters.endDate}T23:59:59Z` : '..';
      body.datetime = `${startIso}/${endIso}`;
    }

    let data = await postStacSearchWithRetry(body);
    const hasWrsFilter = Boolean(filters.wrsPath.trim() || filters.wrsRow.trim());

    if ((!data.features || data.features.length === 0) && !hasWrsFilter) {
      const spanW = normBbox[2] - normBbox[0];
      const spanH = normBbox[3] - normBbox[1];
      const halfExpandW = Math.max(spanW / 2 + 1.5, 2.2);
      const halfExpandH = Math.max(spanH / 2 + 1.2, 1.8);
      const regionalBbox: [number, number, number, number] = [
        Math.max(-180, centerLng - halfExpandW),
        Math.max(-85, centerLat - halfExpandH),
        Math.min(180, centerLng + halfExpandW),
        Math.min(85, centerLat + halfExpandH),
      ];
      data = await postStacSearchWithRetry({
        ...body,
        bbox: regionalBbox,
      });

      if (
        (!data.features || data.features.length === 0) &&
        filters.startDate &&
        filters.startDate > '2013-01-01'
      ) {
        const endIso = filters.endDate ? `${filters.endDate}T23:59:59Z` : '..';
        data = await postStacSearchWithRetry({
          ...body,
          bbox: regionalBbox,
          datetime: `2013-01-01T00:00:00Z/${endIso}`,
        });
      }
    }

    const filtered = (data.features ?? []).filter((item) =>
      itemMatchesMonthAndCloud(item, filters)
    );
    const sorted = sortStacItems(
      filtered,
      filters.sortBy,
      centerLng,
      centerLat
    ).slice(0, filters.limit);

    return {
      ...data,
      features: sorted,
    };
  }
}

function pointInRing(pt: [number, number], ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > pt[1] !== yj > pt[1] &&
      pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInGeometry(
  pt: [number, number],
  geom: StacItem['geometry'] | undefined
): boolean {
  if (!geom) return false;
  if (geom.type === 'Polygon') {
    return geom.coordinates.length > 0 && pointInRing(pt, geom.coordinates[0]);
  }
  if (geom.type === 'MultiPolygon') {
    return geom.coordinates.some(
      (poly) => poly.length > 0 && pointInRing(pt, poly[0])
    );
  }
  return false;
}

function sampleNightSwathPoints(nightItem: StacItem): [number, number][] {
  const [w, s, e, n] = nightItem.bbox;
  const gridN = 14;
  const polyPts: [number, number][] = [];
  const allPts: [number, number][] = [];
  for (let iy = 0; iy < gridN; iy++) {
    for (let ix = 0; ix < gridN; ix++) {
      const pt: [number, number] = [
        w + ((ix + 0.5) / gridN) * (e - w),
        s + ((iy + 0.5) / gridN) * (n - s),
      ];
      allPts.push(pt);
      if (pointInGeometry(pt, nightItem.geometry)) {
        polyPts.push(pt);
      }
    }
  }
  return polyPts.length >= 16 ? polyPts : allPts;
}

function buildDaytimeCompositeFromPool(
  nightItem: StacItem,
  pool: StacItem[],
  focalPt: [number, number],
  pts: [number, number][]
): DaytimeCompositeResult {
  const nightMs = Date.parse(nightItem.properties.datetime);
  const lhsWrs = `${nightItem.properties['landsat:wrs_path'] ?? '???'}/${nightItem.properties['landsat:wrs_row'] ?? '???'}`;

  const byTile = new Map<string, { item: StacItem; score: number }>();
  for (const item of pool) {
    const key = `${item.properties['landsat:wrs_path'] ?? '???'}/${item.properties['landsat:wrs_row'] ?? '???'}`;
    const dDays = Math.abs(Date.parse(item.properties.datetime) - nightMs) / 86_400_000;
    const cc = item.properties['eo:cloud_cover'] ?? 50;
    const thermalBonus = item.assets?.lwir11 ? 0 : 0.6;
    const score = dDays + cc * 0.45 + thermalBonus;
    const cur = byTile.get(key);
    if (!cur || score < cur.score) {
      byTile.set(key, { item, score });
    }
  }

  const tileEntries = Array.from(byTile.values()).map((entry) => {
    const coveredIdx: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      if (pointInGeometry(pts[i], entry.item.geometry)) {
        coveredIdx.push(i);
      }
    }
    const coversFocal = pointInGeometry(focalPt, entry.item.geometry);
    return { ...entry, coveredIdx, coversFocal };
  });

  const covered = new Set<number>();
  const chosen: typeof tileEntries = [];
  let singleTileCoveragePct = 0;

  for (let step = 0; step < 4; step++) {
    let best: (typeof tileEntries)[number] | null = null;
    let bestGain = 0;
    const candidates =
      step === 0 && tileEntries.some((t) => t.coversFocal)
        ? tileEntries.filter((t) => t.coversFocal)
        : tileEntries;

    for (const t of candidates) {
      if (chosen.includes(t)) continue;
      let gain = 0;
      for (const idx of t.coveredIdx) {
        if (!covered.has(idx)) gain++;
      }
      if (step === 0) {
        // Balance focal coverage fraction vs temporal proximity/clarity for tile #1
        const weightedGain = gain - t.score * 0.9;
        const bestWeighted = best ? bestGain - best.score * 0.9 : -Infinity;
        if (!best || weightedGain > bestWeighted) {
          best = t;
          bestGain = gain;
        }
      } else if (
        gain > bestGain ||
        (gain === bestGain && best && t.score < best.score)
      ) {
        best = t;
        bestGain = gain;
      }
    }

    if (!best || bestGain === 0) break;
    if (step > 0 && bestGain / pts.length < 0.025) break;

    chosen.push(best);
    if (step === 0) {
      singleTileCoveragePct = Math.round(
        (best.coveredIdx.length / pts.length) * 100
      );
    }
    for (const idx of best.coveredIdx) covered.add(idx);
    if (covered.size / pts.length >= 0.96) break;
  }

  const compositeCoveragePct =
    pts.length > 0 ? Math.round((covered.size / pts.length) * 100) : 0;

  // Candidate dropdown: nearest acquisition date first (focal-covering scenes before others)
  const sortedCandidates = [...pool].sort((a, b) => {
    const focA = pointInGeometry(focalPt, a.geometry) ? 0 : 1;
    const focB = pointInGeometry(focalPt, b.geometry) ? 0 : 1;
    if (focA !== focB) return focA - focB;
    const da = Math.abs(Date.parse(a.properties.datetime) - nightMs);
    const db = Math.abs(Date.parse(b.properties.datetime) - nightMs);
    if (da !== db) return da - db;
    return (a.properties['eo:cloud_cover'] ?? 50) - (b.properties['eo:cloud_cover'] ?? 50);
  });

  const tiles = chosen.map((c) => c.item);
  return {
    composite: {
      tiles,
      singleTileCoveragePct,
      compositeCoveragePct,
      isComposite: tiles.length > 1,
      lhsWrs,
    },
    allCandidates: sortedCandidates,
  };
}

export async function findMatchingDaytimeComposite(
  nightItem: StacItem,
  viewportBbox?: [number, number, number, number],
  requiredBands: BandKey[] = ['red', 'green', 'blue']
): Promise<DaytimeCompositeResult> {
  let anchorBbox = nightItem.bbox;
  if (viewportBbox && bboxesIntersect(viewportBbox, nightItem.bbox)) {
    anchorBbox = [
      Math.max(viewportBbox[0], nightItem.bbox[0]),
      Math.max(viewportBbox[1], nightItem.bbox[1]),
      Math.min(viewportBbox[2], nightItem.bbox[2]),
      Math.min(viewportBbox[3], nightItem.bbox[3]),
    ];
  }
  const focalPt: [number, number] = [
    (anchorBbox[0] + anchorBbox[2]) / 2,
    (anchorBbox[1] + anchorBbox[3]) / 2,
  ];
  const pts = sampleNightSwathPoints(nightItem);
  const nightMs = Date.parse(nightItem.properties.datetime);

  const isEligibleCandidate = (it: StacItem) =>
    it.id !== nightItem.id &&
    requiredBands.every((bk) => Boolean(it.assets?.[bk]));

  if (canUseProxy()) {
    const querySwathWindow = async (
      daysHalfWindow: number | null,
      maxCloud: number | null,
      limit: number,
      minSunElev = 12
    ): Promise<StacItem[]> => {
      const query: Record<string, unknown> = {
        'view:sun_elevation': { gt: minSunElev },
        platform: { in: ['LANDSAT_8', 'LANDSAT_9'] },
      };
      if (maxCloud !== null) {
        query['eo:cloud_cover'] = { lte: maxCloud };
      }
      const body: Record<string, unknown> = {
        collections: ['landsat-c2l1'],
        bbox: normalizeBbox(nightItem.bbox),
        limit,
        query,
      };
      if (daysHalfWindow !== null && Number.isFinite(nightMs)) {
        const msSpan = daysHalfWindow * 86_400_000;
        const startIso = new Date(nightMs - msSpan).toISOString();
        const endIso = new Date(
          Math.min(Date.now() + 86_400_000, nightMs + msSpan)
        ).toISOString();
        body.datetime = `${startIso}/${endIso}`;
      }
      const resp = await proxyFetch('/api/stac/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!resp.ok) return [];
      const data = (await resp.json()) as StacSearchResponse;
      return (data.features ?? []).filter(isEligibleCandidate);
    };

    try {
      const merged = new Map<string, StacItem>();
      // Always date-bounded around the night pass: an undated STAC query returns the
      // newest scenes (e.g. 2026) and produced wrong-year composites for older nights.
      const pass1 = await querySwathWindow(45, 35, 200);
      for (const f of pass1) merged.set(f.id, f);

      let result = buildDaytimeCompositeFromPool(
        nightItem,
        Array.from(merged.values()),
        focalPt,
        pts
      );

      if (result.composite.compositeCoveragePct < 85) {
        const pass2 = await querySwathWindow(120, 65, 250, 5);
        for (const f of pass2) merged.set(f.id, f);
        result = buildDaytimeCompositeFromPool(
          nightItem,
          Array.from(merged.values()),
          focalPt,
          pts
        );
      }

      if (result.composite.tiles.length === 0) {
        const pass3 = await querySwathWindow(365, null, 250, 5);
        for (const f of pass3) merged.set(f.id, f);
        result = buildDaytimeCompositeFromPool(
          nightItem,
          Array.from(merged.values()),
          focalPt,
          pts
        );
      }

      if (result.allCandidates.length > 0) {
        return result;
      }
    } catch {
      // Fall through to static cache check
    }
  }

  const allStatic = await loadStaticCatalog();
  const staticPool = allStatic.filter(
    (it) =>
      isEligibleCandidate(it) &&
      (it.properties['view:sun_elevation'] ?? 0) > 12 &&
      bboxesIntersect(it.bbox, nightItem.bbox)
  );
  return buildDaytimeCompositeFromPool(nightItem, staticPool, focalPt, pts);
}

export async function findMatchingDaytimeScenes(
  nightItem: StacItem,
  viewportBbox?: [number, number, number, number]
): Promise<StacItem[]> {
  const res = await findMatchingDaytimeComposite(nightItem, viewportBbox);
  return res.allCandidates;
}

export async function findMatchingDaytimeScene(
  nightItem: StacItem,
  viewportBbox?: [number, number, number, number]
): Promise<StacItem | null> {
  const sorted = await findMatchingDaytimeScenes(nightItem, viewportBbox);
  return sorted[0] ?? null;
}

/**
 * Finds multiple same-orbit Landsat passes across neighboring WRS-2 tracks within
 * [fromDate, toDate] for date-mosaic compositing around anchorScene.
 */
export async function findMosaicScenesInRange(
  anchorScene: StacItem,
  bbox: [number, number, number, number],
  fromDate: string,
  toDate: string,
  maxTiles = 4
): Promise<StacItem[]> {
  const isNight = (anchorScene.properties['view:sun_elevation'] ?? 0) < 0;
  const fromMs = Date.parse(`${fromDate}T00:00:00Z`);
  const toMs = Date.parse(`${toDate}T23:59:59Z`);
  const midMs =
    Number.isFinite(fromMs) && Number.isFinite(toMs)
      ? (fromMs + toMs) / 2
      : Date.parse(anchorScene.properties.datetime);

  const searchBbox = normalizeBbox([
    Math.min(anchorScene.bbox[0], bbox[0]),
    Math.min(anchorScene.bbox[1], bbox[1]),
    Math.max(anchorScene.bbox[2], bbox[2]),
    Math.max(anchorScene.bbox[3], bbox[3]),
  ]);

  const requiredKey: BandKey = isNight ? 'lwir11' : 'red';
  let candidates: StacItem[] = [];

  if (canUseProxy()) {
    try {
      const resp = await postStacSearchWithRetry({
        collections: ['landsat-c2l1'],
        bbox: searchBbox,
        datetime: `${fromDate}T00:00:00Z/${toDate}T23:59:59Z`,
        limit: 40,
        query: {
          platform: { in: ['LANDSAT_8', 'LANDSAT_9'] },
          'view:sun_elevation': isNight ? { lt: 0 } : { gt: 10 },
        },
      });
      candidates = resp.features ?? [];
    } catch {
      // Fall back to static catalog below
    }
  }

  if (candidates.length === 0) {
    const allStatic = await loadStaticCatalog();
    candidates = allStatic.filter((it) => {
      const t = Date.parse(it.properties.datetime);
      const sun = it.properties['view:sun_elevation'] ?? 0;
      return (
        (isNight ? sun < 0 : sun > 10) &&
        (!Number.isFinite(fromMs) || t >= fromMs) &&
        (!Number.isFinite(toMs) || t <= toMs) &&
        bboxesIntersect(it.bbox, searchBbox)
      );
    });
  }

  for (const c of candidates) {
    itemCache.set(c.id, c);
  }
  itemCache.set(anchorScene.id, anchorScene);

  const anchorWrs = `${anchorScene.properties['landsat:wrs_path'] ?? ''}/${anchorScene.properties['landsat:wrs_row'] ?? ''}`;
  const byWrs = new Map<string, StacItem>();

  for (const item of candidates) {
    if (item.id === anchorScene.id) continue;
    if (!item.assets?.[requiredKey]) continue;
    const wrs = `${item.properties['landsat:wrs_path'] ?? item.id}/${item.properties['landsat:wrs_row'] ?? ''}`;
    if (wrs === anchorWrs) continue;

    const existing = byWrs.get(wrs);
    if (!existing) {
      byWrs.set(wrs, item);
    } else {
      const dNew = Math.abs(Date.parse(item.properties.datetime) - midMs);
      const dOld = Math.abs(Date.parse(existing.properties.datetime) - midMs);
      if (dNew < dOld) byWrs.set(wrs, item);
    }
  }

  const neighbors = Array.from(byWrs.values())
    .sort(
      (a, b) =>
        Math.abs(Date.parse(a.properties.datetime) - midMs) -
        Math.abs(Date.parse(b.properties.datetime) - midMs)
    )
    .slice(0, Math.max(0, maxTiles - 1));

  return [anchorScene, ...neighbors];
}

export function fetchSceneMtl(item: StacItem): Promise<MtlCalibration> {
  if (isDirectHttpCogScene(item)) {
    return Promise.resolve(getDefaultCalibration(item.id, item.properties.platform));
  }
  const existing = mtlCache.get(item.id);
  if (existing) return existing;

  const promise = (async () => {
    // 1. Try local/worker proxy if configured
    if (canUseProxy()) {
      const s3Url = getS3AssetHref(item, 'MTL.json');
      if (s3Url) {
        try {
          const resp = await proxyFetch(
            `/api/s3-asset?s3Url=${encodeURIComponent(s3Url)}`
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
  let triedStatic = false;
  if (!hdMode) {
    await loadStaticCatalog();
    if (staticSceneIds.has(item.id)) {
      triedStatic = true;
      const staticResp = await fetch(
        `./static-cache/cog/${encodeURIComponent(item.id)}_${encodeURIComponent(bandKey)}.tif`
      );
      const ct = staticResp.headers.get('content-type') ?? '';
      if (staticResp.ok && !ct.includes('text/html')) {
        return await staticResp.arrayBuffer();
      }
    }
  }

  if (canUseProxy()) {
    const s3Url = getS3AssetHref(item, bandKey);
    if (!s3Url) {
      throw new Error(
        `Band "${bandKey}" S3 asset missing in STAC item ${item.id}`
      );
    }
    const maxBytes = hdMode ? 5_800_000 : 1_650_000;
    // One retry on transient upstream errors (5xx, incl. Cloudflare 520) or a
    // body that drops mid-stream.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const resp = await proxyFetch(
          `/api/cog-overview?s3Url=${encodeURIComponent(s3Url)}&maxBytes=${maxBytes}`,
          {},
          45_000
        );
        if (resp.ok) {
          return await resp.arrayBuffer();
        }
        if (resp.status < 500) break;
      } catch (err) {
        // Blocked proxy: try the bundled static overview below.
        if (err instanceof ProxyUnreachableError) break;
        if (attempt === 1) throw err;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  if (!triedStatic) {
    const fallbackResp = await fetch(
      `./static-cache/cog/${encodeURIComponent(item.id)}_${encodeURIComponent(bandKey)}.tif`
    );
    const ct = fallbackResp.headers.get('content-type') ?? '';
    if (fallbackResp.ok && !ct.includes('text/html')) {
      return await fallbackResp.arrayBuffer();
    }
  }

  if (isProxyUnreachable()) {
    throw new Error(
      `Can't load ${bandKey} for ${item.id}: the NightSight data proxy (${PROXY_HOST}) is unreachable from your browser, and this scene/band isn't in the offline Highlights cache. See the notice on the map.`
    );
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

  if (isDirectHttpCogScene(item)) {
    const assetHref = item.assets?.[bandKey]?.href;
    if (!assetHref) {
      return Promise.reject(new Error(`Missing ${bandKey} asset on COG scene ${item.id}`));
    }
    const s2Promise = (async () => {
      const tiff = await fromUrl(assetHref);
      const imageCount = await tiff.getImageCount();
      const fullImg = await tiff.getImage(0);
      const fullWidth = fullImg.getWidth();
      const fullHeight = fullImg.getHeight();
      const targetMaxDim = hdMode ? 1200 : 720;

      let chosenIdx = imageCount - 1;
      let chosenImage = await tiff.getImage(chosenIdx);
      for (let idx = 1; idx < imageCount; idx++) {
        const img = await tiff.getImage(idx);
        if (Math.max(img.getWidth(), img.getHeight()) <= targetMaxDim) {
          chosenIdx = idx;
          chosenImage = img;
          break;
        }
      }

      const rasters = await chosenImage.readRasters();
      // Interleaved RGB custom COGs keep R, G, B as samples 0-2 of one file.
      const sampleIndex = item.properties.customCogNativeRgb
        ? ({ red: 0, green: 1, blue: 2 } as Partial<Record<BandKey, number>>)[bandKey] ?? 0
        : 0;
      const bandArray = Array.isArray(rasters) ? (rasters[sampleIndex] ?? rasters[0]) : rasters;
      const float32 =
        bandArray instanceof Float32Array
          ? bandArray
          : new Float32Array(bandArray as ArrayLike<number>);

      return {
        data: float32,
        width: chosenImage.getWidth(),
        height: chosenImage.getHeight(),
        fullWidth,
        fullHeight,
        ifdIndex: chosenIdx,
        bandKey,
        isFloat32: true,
      };
    })().catch((err) => {
      overviewCache.delete(cacheKey);
      throw err;
    });
    overviewCache.set(cacheKey, s2Promise);
    return s2Promise;
  }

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

import { COGSource } from '@developmentseed/deck.gl-geotiff';
import { defaultDecoderPool } from '@developmentseed/geotiff';
import proj4 from 'proj4';
import type { StacItem, VisualizationPresetId } from '../types/landsat';
import { landsatEpsgResolver } from './deckRasterPipeline';

export interface CustomCogEntry {
  id: string;
  title: string;
  mode: 'single' | 'rgb';
  url: string;
  greenUrl?: string;
  blueUrl?: string;
  addedAt: string;
}

const RECENT_COGS_KEY = 'nightsight:recent-custom-cogs:v1';

export function loadRecentCustomCogs(): CustomCogEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_COGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomCogEntry[]).slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function saveRecentCustomCog(entry: CustomCogEntry): CustomCogEntry[] {
  const existing = loadRecentCustomCogs().filter(
    (e) =>
      !(
        e.url === entry.url &&
        e.mode === entry.mode &&
        (e.greenUrl ?? '') === (entry.greenUrl ?? '') &&
        (e.blueUrl ?? '') === (entry.blueUrl ?? '')
      )
  );
  const next = [entry, ...existing].slice(0, 12);
  try {
    localStorage.setItem(RECENT_COGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function removeRecentCustomCog(id: string): CustomCogEntry[] {
  const next = loadRecentCustomCogs().filter((e) => e.id !== id);
  try {
    localStorage.setItem(RECENT_COGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

function getProjStringForEpsg(epsg: number): string | null {
  if (epsg === 4326) return 'EPSG:4326';
  if (epsg === 3857) return 'EPSG:3857';
  const key = `EPSG:${epsg}`;
  if (proj4.defs(key) !== undefined) return key;
  if (epsg >= 32601 && epsg <= 32660) {
    const zone = epsg - 32600;
    proj4.defs(key, `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`);
    return key;
  }
  if (epsg >= 32701 && epsg <= 32760) {
    const zone = epsg - 32700;
    proj4.defs(key, `+proj=utm +zone=${zone} +south +datum=WGS84 +units=m +no_defs`);
    return key;
  }
  if (epsg === 3031) {
    proj4.defs(
      key,
      '+proj=stere +lat_0=-90 +lat_ts=-71 +lon_0=0 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs'
    );
    return key;
  }
  if (epsg === 3413) {
    proj4.defs(
      key,
      '+proj=stere +lat_0=90 +lat_ts=70 +lon_0=-45 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs'
    );
    return key;
  }
  return null;
}

function nativeBoundsToWgs84(
  nativeBounds: [number, number, number, number],
  epsg: number
): [number, number, number, number] {
  const [minX, minY, maxX, maxY] = nativeBounds;
  if (epsg === 4326) {
    return [
      Math.max(-180, Math.min(180, minX)),
      Math.max(-85, Math.min(85, minY)),
      Math.max(-180, Math.min(180, maxX)),
      Math.max(-85, Math.min(85, maxY)),
    ];
  }
  const projKey = getProjStringForEpsg(epsg);
  if (!projKey) {
    // Fallback: if values already look like lon/lat degrees
    if (Math.abs(minX) <= 180 && Math.abs(maxX) <= 180 && Math.abs(minY) <= 90 && Math.abs(maxY) <= 90) {
      return [minX, minY, maxX, maxY];
    }
    throw new Error(`Unsupported COG projection EPSG:${epsg}. Supported: EPSG:4326, EPSG:3857, UTM, Polar Stereographic.`);
  }
  const corners: [number, number][] = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
    [(minX + maxX) / 2, minY],
    [(minX + maxX) / 2, maxY],
  ];
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const [x, y] of corners) {
    const [lng, lat] = proj4(projKey, 'EPSG:4326', [x, y]);
    if (Number.isFinite(lng) && Number.isFinite(lat)) {
      if (lng < west) west = lng;
      if (lng > east) east = lng;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
    }
  }
  if (!Number.isFinite(west) || !Number.isFinite(south)) {
    throw new Error(`Could not reproject COG bounds from EPSG:${epsg} to WGS84.`);
  }
  return [
    Math.max(-180, Math.min(180, west)),
    Math.max(-85, Math.min(85, south)),
    Math.max(-180, Math.min(180, east)),
    Math.max(-85, Math.min(85, north)),
  ];
}

function inferFilenameTitle(url: string): string {
  try {
    const u = new URL(url);
    const seg = u.pathname.split('/').filter(Boolean).pop() ?? 'Custom COG';
    return decodeURIComponent(seg).replace(/\.(tiff?|cog)$/i, '');
  } catch {
    return 'Custom COG';
  }
}

export interface InspectedCustomCog {
  scene: StacItem;
  suggestedPreset: VisualizationPresetId;
  suggestedRange: [number, number];
  summary: {
    width: number;
    height: number;
    epsg: number;
    dtype: string;
    scale: number;
  };
}

export async function inspectAndBuildCustomCogScene(params: {
  url: string;
  greenUrl?: string;
  blueUrl?: string;
  mode: 'single' | 'rgb';
  title?: string;
}): Promise<InspectedCustomCog> {
  const mainUrl = params.url.trim();
  if (!/^https?:\/\//i.test(mainUrl)) {
    throw new Error('COG URL must start with https:// or http://');
  }
  const greenUrl = params.greenUrl?.trim();
  const blueUrl = params.blueUrl?.trim();
  if (params.mode === 'rgb') {
    if (!greenUrl || !/^https?:\/\//i.test(greenUrl) || !blueUrl || !/^https?:\/\//i.test(blueUrl)) {
      throw new Error('3-Band RGB mode requires valid https:// URLs for Red, Green, and Blue COGs.');
    }
  }

  let source: COGSource;
  try {
    source = await COGSource.open(mainUrl, { epsgResolver: landsatEpsgResolver });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Could not open COG (ensure the URL is a valid Cloud-Optimised GeoTIFF with CORS & HTTP Range enabled): ${msg}`
    );
  }

  const gtiff = source.geotiff as unknown as {
    width: number;
    height: number;
    bbox?: [number, number, number, number];
    crs?: number | { code?: number };
    nodataValue?: number | null;
    overviews?: Array<{
      width: number;
      height: number;
      read: (opts: { pool: unknown }) => Promise<{ data?: ArrayLike<number>; bands?: ArrayLike<number>[] }>;
    }>;
    read: (opts: { pool: unknown }) => Promise<{ data?: ArrayLike<number>; bands?: ArrayLike<number>[] }>;
  };

  // Pixel-interleaved multi-sample files (RGB drone orthomosaics, JPEG YCbCr
  // aerial imagery) are drawn with deck.gl-geotiff's default COGLayer pipeline,
  // which handles RGB, YCbCr and internal masks. The single-band shader can't.
  const samplesPerPixel =
    (source.geotiff as unknown as { cachedPrimaryImageTags?: { samplesPerPixel?: number } })
      .cachedPrimaryImageTags?.samplesPerPixel ?? 1;
  const nativeRgb = params.mode === 'single' && samplesPerPixel >= 3;

  const width = gtiff.width;
  const height = gtiff.height;
  const epsg =
    typeof gtiff.crs === 'number'
      ? gtiff.crs
      : typeof gtiff.crs?.code === 'number'
        ? gtiff.crs.code
        : 4326;

  const nativeBbox: [number, number, number, number] =
    Array.isArray(gtiff.bbox) && gtiff.bbox.length >= 4
      ? [gtiff.bbox[0], gtiff.bbox[1], gtiff.bbox[2], gtiff.bbox[3]]
      : [-180, -85, 180, 85];
  const wgsBbox = nativeBoundsToWgs84(nativeBbox, epsg);
  const [west, south, east, north] = wgsBbox;

  // Read coarsest overview (or base if tiny) to infer dtype, inputScale, and p2..p98 display stretch
  let dtype = 'float32';
  let scale = 1.0;
  let suggestedRange: [number, number] = [0.02, 0.45];
  try {
    const ovs = gtiff.overviews ?? [];
    const reader = ovs.length > 0 ? ovs[ovs.length - 1] : width * height <= 2_500_000 ? gtiff : null;
    if (reader) {
      const ras = await reader.read({ pool: defaultDecoderPool() });
      const raw =
        ras.data ??
        (Array.isArray(ras.bands) && ras.bands.length > 0 ? ras.bands[0] : null);
      if (raw && raw.length > 0) {
        if (raw instanceof Uint8Array || raw instanceof Uint8ClampedArray) {
          dtype = 'uint8';
          scale = 255.0;
        } else if (raw instanceof Uint16Array) {
          dtype = 'uint16';
          scale = 65535.0;
        } else if (raw instanceof Int16Array) {
          dtype = 'int16';
          scale = 1.0;
        } else {
          dtype = 'float32';
          scale = 1.0;
        }

        const nodata = gtiff.nodataValue;
        const vals: number[] = [];
        const step = Math.max(1, Math.floor(raw.length / 25000));
        for (let i = 0; i < raw.length; i += step) {
          const v = Number(raw[i]);
          if (!Number.isFinite(v)) continue;
          if (nodata !== undefined && nodata !== null && v === nodata) continue;
          if (v > 60000 && dtype === 'float32') continue;
          if (v === 0 && dtype !== 'float32') continue;
          vals.push(v);
        }
        if (vals.length >= 20) {
          vals.sort((a, b) => a - b);
          const p2 = vals[Math.floor(vals.length * 0.02)];
          const p98 = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.985))];
          if (Number.isFinite(p2) && Number.isFinite(p98) && p98 > p2) {
            suggestedRange = [Number(p2.toFixed(4)), Number(p98.toFixed(4))];
          }
        }
      }
    }
  } catch {
    // Keep sensible defaults if overview sampling fails
  }

  const cleanTitle = params.title?.trim() || inferFilenameTitle(mainUrl);
  const sceneId = `CUSTOM_COG_${Date.now().toString(36)}`;
  const pxX = width > 0 ? (east - west) / width : 0.0001;
  const pxY = height > 0 ? (north - south) / height : 0.0001;

  const makeAsset = (href: string) => ({
    href,
    type: 'image/tiff; application=geotiff; profile=cloud-optimized',
    roles: ['data'],
  });

  const assets: StacItem['assets'] =
    params.mode === 'rgb' && greenUrl && blueUrl
      ? {
          red: makeAsset(mainUrl),
          green: makeAsset(greenUrl),
          blue: makeAsset(blueUrl),
          swir22: makeAsset(mainUrl),
          nir08: makeAsset(mainUrl),
        }
      : {
          green: makeAsset(mainUrl),
          red: makeAsset(mainUrl),
          blue: makeAsset(mainUrl),
          swir22: makeAsset(mainUrl),
          nir08: makeAsset(mainUrl),
        };

  const scene: StacItem = {
    id: sceneId,
    type: 'Feature',
    stac_version: '1.0.0',
    bbox: wgsBbox,
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [west, south],
          [east, south],
          [east, north],
          [west, north],
          [west, south],
        ],
      ],
    },
    properties: {
      datetime: new Date().toISOString(),
      'view:sun_azimuth': 0,
      'view:sun_elevation': -45,
      platform: 'custom-cog',
      'proj:epsg': epsg,
      'proj:shape': [height, width],
      'proj:transform': [pxX, 0, west, 0, -pxY, north],
      sensorFamily: 'sentinel2',
      radiometricUnit: dtype === 'float32' ? 'radiance' : 'dn',
      radiometricUnitLabel: dtype === 'float32' ? 'Value' : 'DN',
      title: cleanTitle,
      region: `EPSG:${epsg} · ${width}×${height} (${nativeRgb ? `${samplesPerPixel}×` : ''}${dtype})`,
      attribution: 'User-supplied COG',
      customCog: true,
      customCogDtype: dtype,
      customCogScale: scale,
      customCogRange: suggestedRange,
      ...(nativeRgb ? { customCogNativeRgb: true } : {}),
    },
    assets,
  };

  return {
    scene,
    suggestedPreset: params.mode === 'rgb' || nativeRgb ? 's2-true-color-rgb' : 's2-night-lights',
    suggestedRange,
    summary: { width, height, epsg, dtype, scale },
  };
}

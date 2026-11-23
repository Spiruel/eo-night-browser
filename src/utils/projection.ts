import proj4 from 'proj4';
import type { StacItem } from '../types/landsat';

const REGISTERED_CRS = new Set<number>();

export function getProj4Def(epsg: number): string {
  if (epsg === 4326) return '+proj=longlat +datum=WGS84 +no_defs';
  if (epsg === 3857) {
    return '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs';
  }
  if (epsg === 3031) {
    return '+proj=stere +lat_0=-90 +lat_ts=-71 +lon_0=0 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs';
  }
  if (epsg === 3995) {
    return '+proj=stere +lat_0=90 +lat_ts=71 +lon_0=0 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs';
  }
  if (epsg >= 32601 && epsg <= 32660) {
    const zone = epsg - 32600;
    return `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`;
  }
  if (epsg >= 32701 && epsg <= 32760) {
    const zone = epsg - 32700;
    return `+proj=utm +zone=${zone} +south +datum=WGS84 +units=m +no_defs`;
  }
  // Fallback to WGS84 if unknown
  return '+proj=longlat +datum=WGS84 +no_defs';
}

export function ensureProjRegistered(epsg: number): string {
  const code = `EPSG:${epsg}`;
  if (!REGISTERED_CRS.has(epsg)) {
    proj4.defs(code, getProj4Def(epsg));
    REGISTERED_CRS.add(epsg);
  }
  return code;
}

export interface SceneGeoExtent {
  epsg: number;
  originX: number;
  originY: number;
  pixelSizeX: number;
  pixelSizeY: number;
  fullWidth: number;
  fullHeight: number;
  totalWidthMeters: number;
  totalHeightMeters: number;
}

export function getSceneGeoExtent(item: StacItem): SceneGeoExtent | null {
  const epsg = item.properties['proj:epsg'];
  const shape = item.properties['proj:shape'];
  const transform = item.properties['proj:transform'];

  if (!epsg || !shape || !transform || transform.length < 6) {
    return null;
  }

  const [fullHeight, fullWidth] = shape;
  const pixelSizeX = transform[0];
  const originX = transform[2];
  const pixelSizeY = Math.abs(transform[4]);
  const originY = transform[5];

  return {
    epsg,
    originX,
    originY,
    pixelSizeX,
    pixelSizeY,
    fullWidth,
    fullHeight,
    totalWidthMeters: fullWidth * pixelSizeX,
    totalHeightMeters: fullHeight * pixelSizeY,
  };
}

/**
 * Returns [topLeft, topRight, bottomRight, bottomLeft] in [lng, lat]
 * as required by MapLibre GL JS ImageSource.
 */
export function getSceneCornerCoordinates(
  item: StacItem
): [[number, number], [number, number], [number, number], [number, number]] {
  const extent = getSceneGeoExtent(item);
  if (!extent) {
    const [west, south, east, north] = item.bbox;
    return [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ];
  }

  const crsCode = ensureProjRegistered(extent.epsg);
  const { originX, originY, totalWidthMeters, totalHeightMeters } = extent;

  const minX = originX;
  const maxX = originX + totalWidthMeters;
  const maxY = originY;
  const minY = originY - totalHeightMeters;

  const ul = proj4(crsCode, 'EPSG:4326', [minX, maxY]) as [number, number];
  const ur = proj4(crsCode, 'EPSG:4326', [maxX, maxY]) as [number, number];
  const lr = proj4(crsCode, 'EPSG:4326', [maxX, minY]) as [number, number];
  const ll = proj4(crsCode, 'EPSG:4326', [minX, minY]) as [number, number];

  return [ul, ur, lr, ll];
}

export function lngLatToRasterPixel(
  lng: number,
  lat: number,
  item: StacItem,
  rasterWidth: number,
  rasterHeight: number
): { col: number; row: number; easting: number; northing: number; epsg: number } | null {
  const extent = getSceneGeoExtent(item);
  if (!extent || rasterWidth <= 0 || rasterHeight <= 0) return null;

  const crsCode = ensureProjRegistered(extent.epsg);
  const [easting, northing] = proj4('EPSG:4326', crsCode, [lng, lat]) as [number, number];

  const u = (easting - extent.originX) / extent.totalWidthMeters;
  const v = (extent.originY - northing) / extent.totalHeightMeters;

  if (u < 0 || u >= 1 || v < 0 || v >= 1) return null;

  const col = Math.min(Math.max(Math.floor(u * rasterWidth), 0), rasterWidth - 1);
  const row = Math.min(Math.max(Math.floor(v * rasterHeight), 0), rasterHeight - 1);

  return { col, row, easting, northing, epsg: extent.epsg };
}

export function rasterPixelToLngLat(
  col: number,
  row: number,
  item: StacItem,
  rasterWidth: number,
  rasterHeight: number
): [number, number] | null {
  const extent = getSceneGeoExtent(item);
  if (!extent || rasterWidth <= 0 || rasterHeight <= 0) return null;

  const crsCode = ensureProjRegistered(extent.epsg);
  const easting = extent.originX + ((col + 0.5) / rasterWidth) * extent.totalWidthMeters;
  const northing = extent.originY - ((row + 0.5) / rasterHeight) * extent.totalHeightMeters;
  const [lng, lat] = proj4(crsCode, 'EPSG:4326', [easting, northing]) as [number, number];
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return [lng, lat];
}

export function getOverviewPixelAreaKm2(
  item: StacItem,
  rasterWidth: number,
  rasterHeight: number
): number {
  const extent = getSceneGeoExtent(item);
  if (!extent || rasterWidth <= 0 || rasterHeight <= 0) {
    return 0.05; // fallback ~220m x 220m
  }
  const pxW = extent.totalWidthMeters / rasterWidth;
  const pxH = extent.totalHeightMeters / rasterHeight;
  return (pxW * pxH) / 1_000_000;
}

export function aoiBboxToPixelBounds(
  aoiBbox: [number, number, number, number],
  item: StacItem,
  rasterWidth: number,
  rasterHeight: number
): { minCol: number; maxCol: number; minRow: number; maxRow: number } | null {
  const extent = getSceneGeoExtent(item);
  if (!extent) return null;

  const crsCode = ensureProjRegistered(extent.epsg);
  const [west, south, east, north] = aoiBbox;
  const corners = [
    proj4('EPSG:4326', crsCode, [west, north]),
    proj4('EPSG:4326', crsCode, [east, north]),
    proj4('EPSG:4326', crsCode, [east, south]),
    proj4('EPSG:4326', crsCode, [west, south]),
  ];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of corners) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const uMin = Math.max(0, (minX - extent.originX) / extent.totalWidthMeters);
  const uMax = Math.min(1, (maxX - extent.originX) / extent.totalWidthMeters);
  const vMin = Math.max(0, (extent.originY - maxY) / extent.totalHeightMeters);
  const vMax = Math.min(1, (extent.originY - minY) / extent.totalHeightMeters);

  if (uMin >= uMax || vMin >= vMax) return null;

  return {
    minCol: Math.floor(uMin * rasterWidth),
    maxCol: Math.min(rasterWidth - 1, Math.ceil(uMax * rasterWidth)),
    minRow: Math.floor(vMin * rasterHeight),
    maxRow: Math.min(rasterHeight - 1, Math.ceil(vMax * rasterHeight)),
  };
}

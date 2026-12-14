import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import maplibregl, { type ImageSource, type StyleSpecification } from 'maplibre-gl';
import { MapboxOverlay } from '@deck.gl/mapbox';
import type { Layer } from '@deck.gl/core';
import type { COGSource, MultiCOGSource } from '@developmentseed/deck.gl-geotiff';
import { Trash2, EyeOff, X } from 'lucide-react';
import { UI_ICONS } from '../constants/uiIcons';

const MapPin = UI_ICONS.pin;
const Ruler = UI_ICONS.measure;
const GripVertical = UI_ICONS.curtainGrip;
const Crop = UI_ICONS.aoi;
const Maximize2 = UI_ICONS.fitScene;
const Search = UI_ICONS.search;
const Layers = UI_ICONS.layers;
const Eye = UI_ICONS.visibility;
const BarChart2 = UI_ICONS.histogram;
const TrendingUp = UI_ICONS.timeSeries;
const Film = UI_ICONS.timelapse;
const CalendarPlus = UI_ICONS.requestAcq;
const Download = UI_ICONS.download;
const Info = UI_ICONS.info;
import {
  isCustomCogScene,
  isNativeRgbCustomCog,
  isDirectHttpCogScene,
  isSentinel2Preset,
  isSentinel2Scene,
  type BandKey,
  type BlendMode,
  ColormapName,
  CompareMode,
  CompareRenderedTile,
  CursorReadout,
  CustomMathConfig,
  CustomOverlayLayer,
  CustomOverlayType,
  DaytimeCompositeInfo,
  EsriBasemapId,
  FootprintDisplayMode,
  JuxtaposeMode,
  MapCameraState,
  MtlCalibration,
  PinnedMarker,
  RenderedSceneOutput,
  StacItem,
  ThresholdMaskConfig,
  UpsamplingMode,
  VisualizationPresetId,
} from '../types/landsat';
import { ESRI_BASEMAPS, VISUALIZATION_PRESETS } from '../constants/basemaps';
import { getColormapCssGradient } from '../utils/colormaps';
import { getSceneCornerCoordinates, lngLatToRasterPixel } from '../utils/projection';
import { dnToCelsius, dnToKelvin, dnToRadiance } from '../utils/calibration';
import { geocodePlace, normalizeBbox, normalizeLng, type GeocodeResult } from '../services/stacService';
import {
  buildNightSightShaderProps,
  createNativeRgbCogLayer,
  createNightSightCogLayer,
  getPresetBandComposite,
  openNativeRgbCogSource,
  openSceneMultiCogSource,
} from '../services/deckRasterPipeline';
import { useActiveProxyIndex, useProxyState } from '../services/proxyHealth';
import {
  loadStaticFullresManifest,
  useStaticFullresReady,
} from '../services/staticFullres';
import { trackEventOnce } from '../services/telemetry';
import { HistogramChart } from './HistogramChart';

interface MapWorkspaceProps {
  isMobile?: boolean;
  isLoading?: boolean;
  loadingProgress?: number | null;
  compareLoadingProgress?: number | null;
  sidebarCollapsed?: boolean;
  basemap: EsriBasemapId;
  onSelectBasemap: (id: EsriBasemapId) => void;
  viewTarget: { center: [number, number]; zoom: number; seq: number };
  results: StacItem[];
  activeScene: StacItem | null;
  hoveredSceneId?: string | null;
  calibration: MtlCalibration;
  rendered: RenderedSceneOutput | null;
  primaryMosaicTiles?: CompareRenderedTile[];
  preset: VisualizationPresetId;
  colormap: ColormapName;
  minVal: number;
  maxVal: number;
  gamma?: number;
  thresholdMask?: ThresholdMaskConfig;
  customMath?: CustomMathConfig;
  opacity: number;
  onChangeOpacity: (o: number) => void;
  upsampling?: UpsamplingMode;
  blendMode?: BlendMode;
  showImageryLayer: boolean;
  onToggleImageryLayer: () => void;
  showLabelsOverlay: boolean;
  onToggleLabelsOverlay: () => void;
  labelsAboveImagery: boolean;
  onToggleLabelsAboveImagery: () => void;
  footprintMode: FootprintDisplayMode;
  onChangeFootprintMode: (mode: FootprintDisplayMode) => void;
  onSelectScene: (item: StacItem) => void;
  onJumpToLocation: (loc: GeocodeResult) => void;
  onMapBoundsChanged: (bbox: [number, number, number, number]) => void;
  onMapCameraChange?: (cam: MapCameraState) => void;
  onUserMapInteract?: () => void;
  onGpuPrimaryActiveChange?: (active: boolean) => void;
  onOpenTutorial: () => void;
  onSearchHere: (bbox: [number, number, number, number]) => void;
  searching?: boolean;
  mapMovedFromScene?: boolean;
  // AOI drawing
  drawingAoi: boolean;
  onToggleDrawAoi: () => void;
  onCancelDrawAoi?: () => void;
  onFinishDrawAoi: (bbox: [number, number, number, number]) => void;
  aoiBbox: [number, number, number, number] | null;
  onClearAoi: () => void;
  // Right-edge control actions
  histogramOpen: boolean;
  onToggleHistogram: () => void;
  onOpenTimeSeries?: () => void;
  onOpenTimelapse?: () => void;
  onOpenRequestAcquisition?: () => void;
  thresholdEnabled: boolean;
  thresholdTempC: number;
  onOpenExport: () => void;
  // Compare (Split / Opacity) mode
  swipeEnabled: boolean;
  compareMode: CompareMode;
  compareOpacity: number;
  swipePct: number;
  onChangeSwipePct: (pct: number) => void;
  autoSweep: boolean;
  onToggleAutoSweep: () => void;
  juxtaposeMode: JuxtaposeMode;
  compareScene: StacItem | null;
  compareRendered: RenderedSceneOutput | null;
  compareRenderedTiles?: CompareRenderedTile[];
  compareCompositeInfo?: DaytimeCompositeInfo | null;
  compareLoading?: boolean;
  findingDaytime?: boolean;
  comparePreset: VisualizationPresetId;
  compareCalibration?: MtlCalibration;
  // Markers
  pinnedMarkers: PinnedMarker[];
  onAddMarker: (marker: PinnedMarker) => void;
  onRemoveMarker: (id: string) => void;
  onClearMarkers: () => void;
  // External WMS / WMTS / XYZ overlays
  customOverlays?: CustomOverlayLayer[];
  onAddCustomOverlay?: (overlay: CustomOverlayLayer) => void;
  onUpdateCustomOverlay?: (id: string, patch: Partial<CustomOverlayLayer>) => void;
  onRemoveCustomOverlay?: (id: string) => void;
}

type ImageCoords = [[number, number], [number, number], [number, number], [number, number]];

/**
 * MapLibre 5.x ImageSource races when updateImage() is called while a previous
 * load is still in flight: the aborted load's catch nulls the new load's
 * AbortController, which then throws "Cannot read properties of null (reading
 * 'signal')" and the new image never appears. So: skip no-op updates, and while
 * a load is in flight remember only the latest request and apply it once the
 * source has finished loading.
 */
const imageSourceState = new WeakMap<
  maplibregl.Map,
  Map<
    string,
    {
      appliedUrl?: string;
      appliedCoords?: string;
      pending?: { url: string; coordinates: ImageCoords };
      timer?: number;
    }
  >
>();

const coordsKey = (c: ImageCoords) => c.flat().join(',');

function sourceStateFor(map: maplibregl.Map, sourceId: string) {
  let byId = imageSourceState.get(map);
  if (!byId) {
    byId = new Map();
    imageSourceState.set(map, byId);
  }
  let st = byId.get(sourceId);
  if (!st) {
    st = {};
    byId.set(sourceId, st);
  }
  return st;
}

/** Record what a freshly added image source is loading, so identical updates are skipped. */
function noteImageSourceAdded(map: maplibregl.Map, sourceId: string, url: string, coordinates: ImageCoords): void {
  const st = sourceStateFor(map, sourceId);
  if (st.timer) window.clearTimeout(st.timer);
  st.timer = undefined;
  st.pending = undefined;
  st.appliedUrl = url;
  st.appliedCoords = coordsKey(coordinates);
}

function updateImageSafely(map: maplibregl.Map, sourceId: string, url: string, coordinates: ImageCoords): void {
  const st = sourceStateFor(map, sourceId);
  const cKey = coordsKey(coordinates);
  // Full string compare: data URLs of same-size renders can share long suffixes.
  if (st.appliedUrl === url && st.appliedCoords === cKey && !st.pending) return;
  const src = map.getSource(sourceId) as ImageSource | undefined;
  if (!src) return;
  if (!src.loaded()) {
    st.pending = { url, coordinates };
    if (!st.timer) {
      st.timer = window.setTimeout(() => {
        st.timer = undefined;
        const next = st.pending;
        st.pending = undefined;
        if (next) updateImageSafely(map, sourceId, next.url, next.coordinates);
      }, 50);
    }
    return;
  }
  st.pending = undefined;
  st.appliedUrl = url;
  st.appliedCoords = cKey;
  src.updateImage({ url, coordinates });
}

/**
 * Map error handler. Registering any 'error' listener stops MapLibre printing
 * every map error with console.error. One known-harmless MapLibre 5.x race
 * (an ImageSource load that was superseded or torn down mid-flight reads a
 * nulled AbortController: "Cannot read properties of null (reading 'signal')")
 * is logged at debug level; everything else stays visible as a warning.
 */
function handleMapError(label: string) {
  return (e: { error?: unknown; sourceId?: string }) => {
    const err = e.error as Error | undefined;
    const msg = err?.message ?? String(e.error);
    if (err instanceof TypeError && msg.includes("reading 'signal'")) {
      console.debug(`[NightSight] ${label}: ignored superseded image load`, e.sourceId ?? '');
      return;
    }
    console.warn(`[NightSight] ${label} error${e.sourceId ? ` (${e.sourceId})` : ''}:`, e.error);
  };
}

type GpuSourceEntry = {
  scene: StacItem;
  /** Absent only for interleaved RGB custom COGs, which use nativeRgbSource. */
  source?: MultiCOGSource;
  bandSources?: Partial<Record<BandKey, MultiCOGSource>>;
  nativeRgbSource?: COGSource;
};

/**
 * Open deck.gl-raster sources for each scene independently. `onProgress` fires
 * with the sources opened so far (in scene order) as each one resolves, so one
 * slow or failing mosaic tile never blocks or discards the others. `onDone`
 * reports whether every scene opened. Returns a cancel function.
 */
function openGpuSourcesProgressively(
  scenes: StacItem[],
  bands: BandKey[],
  onProgress: (sources: GpuSourceEntry[]) => void,
  onDone: (result: { opened: number; failed: number }) => void
): () => void {
  let cancelled = false;
  const slots: Array<GpuSourceEntry | null> = scenes.map(() => null);
  let settled = 0;
  let failed = 0;
  const settle = () => {
    settled += 1;
    if (settled === scenes.length && !cancelled) {
      onDone({ opened: slots.filter(Boolean).length, failed });
    }
  };
  scenes.forEach((scene, idx) => {
    // Interleaved RGB custom COGs (drone orthomosaics) draw through COGLayer's
    // default pipeline, whatever bands the preset asks for.
    if (isNativeRgbCustomCog(scene)) {
      const p = openNativeRgbCogSource(scene);
      if (!p) {
        failed += 1;
        settle();
        return;
      }
      p.then(
        (nativeRgbSource) => {
          if (cancelled) return;
          slots[idx] = { scene, nativeRgbSource };
          onProgress(slots.filter((e): e is GpuSourceEntry => Boolean(e)));
          settle();
        },
        (err) => {
          if (cancelled) return;
          console.warn(`[NightSight] GPU source failed for ${scene.id}:`, err);
          failed += 1;
          settle();
        }
      );
      return;
    }

    // Sentinel-2A orthorectified bands have slightly differing outer bounding boxes (~7-12 px),
    // so open each band as an independent 1-band MultiCOGSource and stack them on the GPU.
    if (isDirectHttpCogScene(scene) && bands.length > 1) {
      const promises = bands.map((bk) => openSceneMultiCogSource(scene, [bk]));
      if (promises.some((p) => !p)) {
        failed += 1;
        settle();
        return;
      }
      Promise.all(promises as Promise<MultiCOGSource>[]).then(
        (openedSources) => {
          if (cancelled) return;
          const bandSources: Partial<Record<BandKey, MultiCOGSource>> = {};
          bands.forEach((bk, bi) => {
            bandSources[bk] = openedSources[bi];
          });
          slots[idx] = { scene, source: openedSources[0], bandSources };
          onProgress(slots.filter((e): e is GpuSourceEntry => Boolean(e)));
          settle();
        },
        (err) => {
          if (cancelled) return;
          console.warn(`[NightSight] GPU source failed for ${scene.id}:`, err);
          failed += 1;
          settle();
        }
      );
      return;
    }

    const p = openSceneMultiCogSource(scene, bands);
    if (!p) {
      failed += 1;
      settle();
      return;
    }
    p.then(
      (source) => {
        if (cancelled) return;
        slots[idx] = { scene, source };
        onProgress(slots.filter((e): e is GpuSourceEntry => Boolean(e)));
        settle();
      },
      (err) => {
        if (cancelled) return;
        console.warn(`[NightSight] GPU source failed for ${scene.id}:`, err);
        trackEventOnce(`gpu_source_failed:${scene.id}`, 'gpu_source_failed', {
          message: String((err as Error)?.message ?? err).slice(0, 200),
        });
        failed += 1;
        settle();
      }
    );
  });
  return () => {
    cancelled = true;
  };
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function computeMeasureStats(pts: [number, number][]): {
  distanceKm: number;
  areaKm2: number | null;
} {
  let distanceKm = 0;
  for (let i = 1; i < pts.length; i++) {
    distanceKm += haversineKm(pts[i - 1], pts[i]);
  }
  let areaKm2: number | null = null;
  if (pts.length >= 3) {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371.0088;
    let total = 0;
    for (let i = 0; i < pts.length; i++) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      total +=
        (toRad(p2[0]) - toRad(p1[0])) *
        (2 + Math.sin(toRad(p1[1])) + Math.sin(toRad(p2[1])));
    }
    areaKm2 = Math.abs((total * R * R) / 2);
  }
  return { distanceKm, areaKm2 };
}

function buildMeasureGeoJson(
  pts: [number, number][]
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  if (pts.length >= 3) {
    features.push({
      type: 'Feature',
      properties: { kind: 'polygon' },
      geometry: {
        type: 'Polygon',
        coordinates: [[...pts, pts[0]]],
      },
    });
  }
  if (pts.length >= 2) {
    features.push({
      type: 'Feature',
      properties: { kind: 'line' },
      geometry: {
        type: 'LineString',
        coordinates: pts,
      },
    });
  }
  for (const pt of pts) {
    features.push({
      type: 'Feature',
      properties: { kind: 'vertex' },
      geometry: {
        type: 'Point',
        coordinates: pt,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

const XYZ_PLACEHOLDER_RE = /\{-?[xyz]\}/i;

function upgradeInsecureOverlayUrl(raw: string): string {
  const trimmed = raw.trim();
  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    /^http:\/\//i.test(trimmed) &&
    !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(trimmed)
  ) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  return trimmed;
}

function buildCustomOverlayTileUrl(overlay: CustomOverlayLayer): string {
  const raw = upgradeInsecureOverlayUrl(overlay.url);
  if (
    overlay.type === 'wmts' ||
    raw.includes('{bbox-epsg-3857}') ||
    XYZ_PLACEHOLDER_RE.test(raw)
  ) {
    return raw.replace(/\{(-?[xyz])\}/gi, (_, token: string) => `{${token.toLowerCase()}}`);
  }
  const sep = raw.includes('?') ? '&' : '?';
  const version = overlay.version ?? '1.3.0';
  const crsParam = version === '1.1.1' ? 'SRS=EPSG:3857' : 'CRS=EPSG:3857';
  const layersParam = encodeURIComponent((overlay.layers ?? '').trim());
  return `${raw}${sep}SERVICE=WMS&REQUEST=GetMap&VERSION=${version}&${crsParam}&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&LAYERS=${layersParam}&STYLES=&FORMAT=image/png&TRANSPARENT=true`;
}

function syncCustomWmsOverlaysOnMap(
  map: maplibregl.Map,
  overlays: CustomOverlayLayer[],
  prevIdsRef: React.MutableRefObject<string[]>
) {
  const layerIdFor = (ov: CustomOverlayLayer) =>
    `custom-overlay-${ov.id}${ov.enlargePoints ? '-2x' : ''}`;

  const nextIds = new Set(overlays.map(layerIdFor));
  for (const prevId of prevIdsRef.current) {
    if (!nextIds.has(prevId)) {
      if (map.getLayer(prevId)) map.removeLayer(prevId);
      if (map.getSource(prevId)) map.removeSource(prevId);
    }
  }

  const beforeId = map.getLayer('footprints-fill') ? 'footprints-fill' : undefined;
  const activeIds: string[] = [];

  for (const ov of overlays) {
    const id = layerIdFor(ov);
    activeIds.push(id);
    const tileUrl = buildCustomOverlayTileUrl(ov);
    const enlarge = Boolean(ov.enlargePoints && ov.type === 'wms');

    if (!map.getSource(id)) {
      try {
        map.addSource(id, {
          type: 'raster',
          tiles: [tileUrl],
          // 512px display footprint for 256px WMS tiles doubles point marker size (2× width / 4× area)
          // and capping maxzoom at 11 overzooms crisply at z12–16 instead of shrinking dots.
          tileSize: enlarge ? 512 : 256,
          ...(enlarge ? { maxzoom: 11 } : {}),
        });
      } catch {
        continue;
      }
    }
    if (!map.getLayer(id)) {
      try {
        map.addLayer(
          {
            id,
            type: 'raster',
            source: id,
            paint: {
              'raster-opacity': ov.visible ? ov.opacity : 0,
              'raster-resampling': enlarge ? 'nearest' : 'linear',
            },
          },
          beforeId
        );
      } catch {
        continue;
      }
    } else {
      map.setPaintProperty(id, 'raster-opacity', ov.visible ? ov.opacity : 0);
    }
  }

  prevIdsRef.current = activeIds;
}

const BASEMAP_SWATCHES: Record<EsriBasemapId, string> = {
  'dark-osm': 'from-neutral-950 via-zinc-900 to-black',
  'world-imagery': 'from-emerald-700 via-sky-800 to-amber-900',
  terrain: 'from-stone-400 via-emerald-600 to-sky-400',
};

function getMapStyleForBasemap(basemapId: EsriBasemapId): StyleSpecification | string {
  const cfg = ESRI_BASEMAPS[basemapId];
  if (cfg.vectorStyleUrl) {
    return cfg.vectorStyleUrl;
  }
  return buildEsriStyle(basemapId);
}

// Scene outlines sit directly beneath imagery: visible over the bare basemap
// while searching, but never drawn across a visualised swath.
const FOOTPRINT_LAYER_IDS = ['footprints-fill', 'footprints-line', 'compare-lhs-footprint-line'];
const IMAGERY_LAYER_PREFIXES = [
  'active-raster-layer',
  'compare-raster-layer',
  'deck-layer-group', // deck.gl MultiCOGLayers (interleaved into the MapLibre style)
  'custom-overlay-',
];

// deck.gl's interleaved overlay inserts its layers into MapLibre as group
// layers named `deck-layer-group-*`, re-gluing each group directly before its
// beforeId on every style change. So GPU layers must anchor to a layer we never
// move: this invisible marker sits just above the imagery stack.
const DECK_GROUP_PREFIX = 'deck-layer-group';
const IMAGERY_ANCHOR_ID = 'nightsight-imagery-anchor';

function firstDeckGroupId(map: maplibregl.Map): string | undefined {
  return map.getLayersOrder().find((id) => id.startsWith(DECK_GROUP_PREFIX));
}

function addImageryAnchor(map: maplibregl.Map): void {
  if (map.getLayer(IMAGERY_ANCHOR_ID)) return;
  map.addLayer({ id: IMAGERY_ANCHOR_ID, type: 'background', layout: { visibility: 'none' } });
}

/** Where imagery goes when labels don't dictate it: just below the anchor. */
function imageryAnchorBeforeId(map: maplibregl.Map): string | undefined {
  return map.getLayer(IMAGERY_ANCHOR_ID) ? IMAGERY_ANCHOR_ID : undefined;
}

function isImageryLayerId(id: string): boolean {
  return IMAGERY_LAYER_PREFIXES.some((prefix) => id.startsWith(prefix));
}

function keepFootprintsBelowImagery(map: maplibregl.Map): void {
  const order = map.getLayersOrder();
  const firstImagery = order.findIndex(isImageryLayerId);
  if (firstImagery < 0) return;
  const anchor = order[firstImagery];
  for (const id of FOOTPRINT_LAYER_IDS) {
    // Only move when out of place, so the resulting styledata event is a no-op.
    if (order.indexOf(id) > firstImagery) map.moveLayer(id, anchor);
  }
}

/**
 * Put the Esri reference labels directly above or below the imagery stack.
 * Positions come from the live layer order, so the GPU (deck.gl) layers count
 * as imagery too, not just the CPU fallback raster.
 */
function placeEsriRefLayer(map: maplibregl.Map, labelsAboveImagery: boolean): void {
  if (!map.getLayer('esri-ref-layer')) return;
  const order = map.getLayersOrder().filter((id) => id !== 'esri-ref-layer');
  const imagery = order.flatMap((id, i) => (isImageryLayerId(id) ? [i] : []));
  let beforeId: string | undefined;
  if (imagery.length === 0 && !(labelsAboveImagery && order.includes(IMAGERY_ANCHOR_ID))) {
    beforeId = order[order.indexOf('esri-base-layer') + 1];
  } else if (labelsAboveImagery) {
    // Imagery always ends at the anchor, so labels go directly above it.
    const anchorIdx = order.indexOf(IMAGERY_ANCHOR_ID);
    beforeId = anchorIdx >= 0 ? order[anchorIdx + 1] : order[imagery[imagery.length - 1] + 1];
  } else {
    beforeId = order[imagery[0]];
  }
  const current = map.getLayersOrder();
  if (current[current.indexOf('esri-ref-layer') + 1] === beforeId) return;
  map.moveLayer('esri-ref-layer', beforeId);
}

function getVectorLabelInsertBeforeId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers;
  if (!layers) return undefined;
  const match = layers.find(
    (l) =>
      l.type === 'symbol' &&
      (l.id.startsWith('highway_name') || l.id.startsWith('place_'))
  );
  return match?.id;
}

function syncOverlayLabels(
  map: maplibregl.Map,
  showLabels: boolean,
  labelsAboveRaster: boolean,
  rasterLayerIds: string | string[],
  topBoundaryLayerId?: string
): void {
  const ids = (Array.isArray(rasterLayerIds) ? rasterLayerIds : [rasterLayerIds]).filter(
    (id) => Boolean(map.getLayer(id))
  );

  if (map.getLayer('esri-ref-layer')) {
    map.setLayoutProperty(
      'esri-ref-layer',
      'visibility',
      showLabels ? 'visible' : 'none'
    );
    placeEsriRefLayer(map, labelsAboveRaster);
    return;
  }

  const layers = map.getStyle()?.layers ?? [];
  const vis = showLabels ? 'visible' : 'none';
  for (const layer of layers) {
    if (layer.type === 'symbol' && map.getLayer(layer.id)) {
      map.setLayoutProperty(layer.id, 'visibility', vis);
    }
  }

  if (ids.length > 0) {
    const labelBefore = labelsAboveRaster
      ? getVectorLabelInsertBeforeId(map)
      : undefined;
    const beforeId =
      labelBefore ??
      (topBoundaryLayerId && map.getLayer(topBoundaryLayerId)
        ? topBoundaryLayerId
        : undefined);
    for (const id of ids) {
      map.moveLayer(id, beforeId);
    }
  }
}

function buildEsriStyle(basemapId: EsriBasemapId): StyleSpecification {
  const cfg = ESRI_BASEMAPS[basemapId];
  const sources: StyleSpecification['sources'] = {
    'esri-base': {
      type: 'raster',
      tiles: [cfg.baseTileUrl],
      tileSize: 256,
      maxzoom: cfg.maxZoom,
      attribution: cfg.attribution,
    },
  };
  const layers: StyleSpecification['layers'] = [
    {
      id: 'esri-base-layer',
      type: 'raster',
      source: 'esri-base',
    },
  ];
  if (cfg.referenceTileUrl) {
    sources['esri-ref'] = {
      type: 'raster',
      tiles: [cfg.referenceTileUrl],
      tileSize: 256,
      maxzoom: cfg.maxZoom,
    };
    layers.push({
      id: 'esri-ref-layer',
      type: 'raster',
      source: 'esri-ref',
    });
  }
  return {
    version: 8,
    sources,
    layers,
  };
}

function bboxToPolygonGeoJson(bbox: [number, number, number, number] | null) {
  if (!bbox) {
    return { type: 'FeatureCollection' as const, features: [] };
  }
  const [w, s, e, n] = bbox;
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: {
          type: 'Polygon' as const,
          coordinates: [
            [
              [w, s],
              [e, s],
              [e, n],
              [w, n],
              [w, s],
            ],
          ],
        },
      },
    ],
  };
}

function filterFootprintFeatures(
  results: StacItem[],
  activeScene: StacItem | null,
  mode: FootprintDisplayMode,
  hoveredSceneId?: string | null
) {
  if (mode === 'none') return [];
  const items =
    mode === 'active-only'
      ? activeScene
        ? [activeScene]
        : []
      : results;

  return items.map((item) => ({
    type: 'Feature' as const,
    properties: {
      id: item.id,
      isActive: activeScene?.id === item.id,
      isHovered: hoveredSceneId === item.id,
      isNight: item.properties['view:sun_elevation'] < 0,
      datetime: item.properties.datetime,
    },
    geometry: item.geometry,
  }));
}

function applyBasemapLayersToMap(
  map: maplibregl.Map,
  basemapId: EsriBasemapId,
  showLabels: boolean,
  labelsAboveRaster: boolean
): void {
  const cfg = ESRI_BASEMAPS[basemapId];

  if (map.getLayer('esri-base-layer')) map.removeLayer('esri-base-layer');
  if (map.getSource('esri-base')) map.removeSource('esri-base');
  if (map.getLayer('esri-ref-layer')) map.removeLayer('esri-ref-layer');
  if (map.getSource('esri-ref')) map.removeSource('esri-ref');

  // The basemap always goes at the very bottom. Anchoring it to the CPU
  // fallback raster put it above the GPU layers, hiding the imagery.
  const baseBeforeId = map.getLayersOrder()[0];

  map.addSource('esri-base', {
    type: 'raster',
    tiles: [cfg.baseTileUrl],
    tileSize: 256,
    maxzoom: cfg.maxZoom,
    attribution: cfg.attribution,
  });
  map.addLayer(
    {
      id: 'esri-base-layer',
      type: 'raster',
      source: 'esri-base',
    },
    baseBeforeId
  );

  if (cfg.referenceTileUrl) {
    map.addSource('esri-ref', {
      type: 'raster',
      tiles: [cfg.referenceTileUrl],
      tileSize: 256,
      maxzoom: cfg.maxZoom,
    });
    map.addLayer(
      {
        id: 'esri-ref-layer',
        type: 'raster',
        source: 'esri-ref',
        layout: {
          visibility: showLabels ? 'visible' : 'none',
        },
      },
      baseBeforeId
    );
    placeEsriRefLayer(map, labelsAboveRaster);
  }
}

function useDeterminateProgress(active: boolean, targetProgress: number | null) {
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(false);
  const wasActiveRef = useRef(false);
  const targetRef = useRef<number | null>(targetProgress);
  targetRef.current = targetProgress;

  useEffect(() => {
    const risingEdge = active && !wasActiveRef.current;
    wasActiveRef.current = active;

    if (active) {
      visibleRef.current = true;
      setVisible(true);
      const initialFloor =
        targetRef.current !== null ? Math.max(8, Math.min(94, targetRef.current)) : 12;
      setProgress((prev) =>
        risingEdge || prev >= 98 ? initialFloor : Math.max(prev, initialFloor)
      );

      const id = window.setInterval(() => {
        setProgress((prev) => {
          const ceiling =
            targetRef.current !== null
              ? Math.min(95, Math.max(prev, targetRef.current + 8))
              : 92;
          if (prev >= ceiling) return prev;
          return Math.min(ceiling, prev + Math.max(0.5, (ceiling - prev) * 0.09));
        });
      }, 150);
      return () => window.clearInterval(id);
    }

    if (visibleRef.current) {
      setProgress(100);
      const hideTimer = window.setTimeout(() => {
        visibleRef.current = false;
        setVisible(false);
      }, 280);
      const resetTimer = window.setTimeout(() => {
        setProgress(0);
      }, 600);
      return () => {
        window.clearTimeout(hideTimer);
        window.clearTimeout(resetTimer);
      };
    }
  }, [active]);

  useEffect(() => {
    if (active && targetProgress !== null) {
      const clamped = Math.max(8, Math.min(96, targetProgress));
      setProgress((prev) => (prev >= 98 ? clamped : Math.max(prev, clamped)));
    }
  }, [active, targetProgress]);

  return { progress, visible };
}

export const MapWorkspace: React.FC<MapWorkspaceProps> = ({
  isMobile = false,
  isLoading = false,
  loadingProgress = null,
  compareLoadingProgress = null,
  sidebarCollapsed = false,
  basemap,
  onSelectBasemap,
  viewTarget,
  results,
  activeScene,
  hoveredSceneId = null,
  calibration,
  rendered,
  primaryMosaicTiles = [],
  preset,
  colormap,
  minVal,
  maxVal,
  gamma = 1.0,
  thresholdMask = { enabled: false, minTempC: 35, highlightColor: '#22d3ee' },
  customMath = {
    mode: 'rgb',
    rBand: 'swir22',
    gBand: 'swir16',
    bBand: 'lwir11',
    indexA: 'swir22',
    indexB: 'lwir11',
  },
  opacity,
  onChangeOpacity,
  upsampling = 'bicubic',
  blendMode = 'normal',
  showImageryLayer,
  onToggleImageryLayer,
  showLabelsOverlay,
  onToggleLabelsOverlay,
  labelsAboveImagery,
  onToggleLabelsAboveImagery,
  footprintMode,
  onChangeFootprintMode,
  onSelectScene,
  onJumpToLocation,
  onMapBoundsChanged,
  onMapCameraChange,
  onUserMapInteract,
  onGpuPrimaryActiveChange,
  onOpenTutorial,
  onSearchHere,
  searching = false,
  mapMovedFromScene = false,
  drawingAoi,
  onToggleDrawAoi,
  onCancelDrawAoi,
  onFinishDrawAoi,
  aoiBbox,
  onClearAoi,
  histogramOpen,
  onToggleHistogram,
  onOpenTimeSeries,
  onOpenTimelapse,
  onOpenRequestAcquisition,
  thresholdEnabled,
  thresholdTempC,
  onOpenExport,
  swipeEnabled,
  compareMode,
  compareOpacity,
  swipePct,
  onChangeSwipePct,
  autoSweep,
  onToggleAutoSweep,
  juxtaposeMode,
  compareScene,
  compareRendered,
  compareRenderedTiles = [],
  compareCompositeInfo = null,
  compareLoading = false,
  findingDaytime = false,
  comparePreset,
  compareCalibration,
  pinnedMarkers,
  onAddMarker,
  onRemoveMarker,
  onClearMarkers,
  customOverlays = [],
  onAddCustomOverlay,
  onUpdateCustomOverlay,
  onRemoveCustomOverlay,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoadedRef = useRef(false);
  const deckOverlayRef = useRef<MapboxOverlay | null>(null);

  const compareContainerRef = useRef<HTMLDivElement>(null);
  const compareMapRef = useRef<maplibregl.Map | null>(null);
  const compareLoadedRef = useRef(false);
  const compareDeckOverlayRef = useRef<MapboxOverlay | null>(null);
  const isSyncingRef = useRef(false);
  const prevBasemapRef = useRef<EsriBasemapId>(basemap);
  const prevCompareBasemapRef = useRef<EsriBasemapId | null>(null);
  const lastActiveSceneIdRef = useRef<string | null>(null);
  const lastCompareSceneIdRef = useRef<string | null>(null);
  const compareLayerIdsRef = useRef<string[]>([]);
  const compareSourceIdsRef = useRef<string[]>([]);
  const primaryLayerIdsRef = useRef<string[]>([]);
  const primarySourceIdsRef = useRef<string[]>([]);

  const layersPopoverRef = useRef<HTMLDivElement>(null);
  const placeBoxRef = useRef<HTMLDivElement>(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [openToolGroup, setOpenToolGroup] = useState<'draw' | 'analysis' | null>(null);
  const [compactRail, setCompactRail] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerWidth < 640 || window.innerHeight < 630
      : false
  );
  const [peekingBasemap, setPeekingBasemap] = useState(false);
  const [hudCopied, setHudCopied] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<[number, number][]>([]);
  const [hoverCoords, setHoverCoords] = useState<{
    lat: number;
    lng: number;
    zoom: number;
  } | null>(null);

  const [compareMapTilesLoading, setCompareMapTilesLoading] = useState(false);
  const [gpuPrimaryOpening, setGpuPrimaryOpening] = useState(false);
  const [gpuPrimaryTilesPending, setGpuPrimaryTilesPending] = useState(false);
  const [gpuCompareOpening, setGpuCompareOpening] = useState(false);
  const [gpuCompareTilesPending, setGpuCompareTilesPending] = useState(false);

  // Safety watchdogs so stalled network tiles can never leave progress bars stuck
  useEffect(() => {
    if (!gpuPrimaryTilesPending) return;
    const t = window.setTimeout(() => setGpuPrimaryTilesPending(false), 14000);
    return () => window.clearTimeout(t);
  }, [gpuPrimaryTilesPending]);

  useEffect(() => {
    if (!gpuCompareTilesPending) return;
    const t = window.setTimeout(() => setGpuCompareTilesPending(false), 14000);
    return () => window.clearTimeout(t);
  }, [gpuCompareTilesPending]);

  useEffect(() => {
    if (!compareMapTilesLoading) return;
    const t = window.setTimeout(() => setCompareMapTilesLoading(false), 12000);
    return () => window.clearTimeout(t);
  }, [compareMapTilesLoading]);

  const isSplitCompare = swipeEnabled && compareMode === 'split';
  const lhsLoading = Boolean(
    isLoading || gpuPrimaryOpening || gpuPrimaryTilesPending
  );
  const lhsTargetProgress: number | null = isLoading
    ? loadingProgress !== null
      ? Math.round(loadingProgress * 0.65)
      : 16
    : gpuPrimaryOpening
      ? 76
      : gpuPrimaryTilesPending
        ? 88
        : null;

  const rhsLoading = Boolean(
    compareLoading ||
      findingDaytime ||
      gpuCompareOpening ||
      gpuCompareTilesPending ||
      (swipeEnabled && juxtaposeMode === 'esri-day-satellite' && compareMapTilesLoading)
  );
  const rhsTargetProgress: number | null =
    juxtaposeMode === 'esri-day-satellite'
      ? null
      : findingDaytime
        ? 22
        : compareLoading
          ? compareLoadingProgress !== null
            ? Math.round(22 + compareLoadingProgress * 0.48)
            : 36
          : gpuCompareOpening
            ? 78
            : gpuCompareTilesPending
              ? 89
              : null;

  const lhsBar = useDeterminateProgress(
    isSplitCompare ? lhsLoading : lhsLoading || rhsLoading,
    isSplitCompare ? lhsTargetProgress : lhsLoading ? lhsTargetProgress : rhsTargetProgress
  );
  const rhsBar = useDeterminateProgress(
    isSplitCompare ? rhsLoading : false,
    rhsTargetProgress
  );
  const [placeOpen, setPlaceOpen] = useState(false);
  const [wmsOpen, setWmsOpen] = useState(false);
  const [wmsType, setWmsType] = useState<CustomOverlayType>('wms');
  const [wmsName, setWmsName] = useState('');
  const [wmsUrl, setWmsUrl] = useState('');
  const [wmsLayers, setWmsLayers] = useState('');
  const [wmsVersion, setWmsVersion] = useState<'1.3.0' | '1.1.1'>('1.3.0');
  const [wmsCapsLayers, setWmsCapsLayers] = useState<string[]>([]);
  const [wmsCapsLoading, setWmsCapsLoading] = useState(false);
  const [wmsError, setWmsError] = useState<string | null>(null);
  const customOverlayIdsRef = useRef<string[]>([]);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<GeocodeResult[]>([]);
  const [placeSearching, setPlaceSearching] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);

  const [draggingSwipe, setDraggingSwipe] = useState(false);

  const [pinMode, setPinMode] = useState(false);
  const [cursorReadout, setCursorReadout] = useState<CursorReadout | null>(null);
  const [tempDrawRect, setTempDrawRect] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  const [gpuPrimary, setGpuPrimary] = useState<{
    key: string;
    sources: GpuSourceEntry[];
  } | null>(null);
  const [gpuPrimaryReadyKey, setGpuPrimaryReadyKey] = useState<string | null>(null);
  // Set once every scene's GPU source opened; only then may the CPU fallback hide.
  const [gpuPrimaryCompleteKey, setGpuPrimaryCompleteKey] = useState<string | null>(null);
  const [primaryStyleEpoch, setPrimaryStyleEpoch] = useState(0);

  const [gpuCompare, setGpuCompare] = useState<{
    key: string;
    sources: GpuSourceEntry[];
  } | null>(null);
  const [gpuCompareReadyKey, setGpuCompareReadyKey] = useState<string | null>(null);
  const [gpuCompareCompleteKey, setGpuCompareCompleteKey] = useState<string | null>(null);
  const [compareStyleEpoch, setCompareStyleEpoch] = useState(0);

  const primaryBandSpec = useMemo(
    () => getPresetBandComposite(preset, customMath),
    [preset, customMath]
  );
  const primaryTargetScenes = useMemo(
    () =>
      primaryMosaicTiles.length > 0
        ? primaryMosaicTiles.map((t) => t.scene)
        : activeScene
          ? [activeScene]
          : [],
    [primaryMosaicTiles, activeScene]
  );
  const proxyState = useProxyState();
  const activeProxyIndex = useActiveProxyIndex();
  const staticFullresReady = useStaticFullresReady();
  useEffect(() => {
    if (proxyState === 'unreachable') void loadStaticFullresManifest();
  }, [proxyState]);
  // Sources reopen when the app fails over to another proxy. With every proxy
  // blocked they switch to the full-res highlight crops on github.io, which
  // cover only part of each scene, so the CPU overview stays visible beneath.
  const gpuSourceMode =
    proxyState !== 'unreachable'
      ? `live${activeProxyIndex}`
      : staticFullresReady
        ? 'static'
        : 'none';
  const primaryAllDirectS2 =
    primaryTargetScenes.length > 0 &&
    primaryTargetScenes.every((s) => isDirectHttpCogScene(s));
  const primaryGpuKey =
    primaryTargetScenes.length > 0
      ? `${primaryTargetScenes.map((s) => s.id).join('+')}:${primaryBandSpec.bands.join(',')}:${primaryAllDirectS2 ? 'direct-hf' : gpuSourceMode}`
      : null;
  const gpuPrimaryActive = Boolean(
    (proxyState !== 'unreachable' || primaryAllDirectS2) &&
    primaryGpuKey &&
      gpuPrimary?.key === primaryGpuKey &&
      gpuPrimary.sources.length > 0 &&
      gpuPrimaryReadyKey === primaryGpuKey &&
      gpuPrimaryCompleteKey === primaryGpuKey
  );

  const compareBandSpec = useMemo(
    () => getPresetBandComposite(comparePreset, customMath),
    [comparePreset, customMath]
  );
  const compareTargetScenes = useMemo(() => {
    if (!swipeEnabled || juxtaposeMode === 'esri-day-satellite') return [];
    if (compareRenderedTiles.length > 0) {
      return compareRenderedTiles.map((t) => t.scene);
    }
    return compareScene ? [compareScene] : [];
  }, [swipeEnabled, juxtaposeMode, compareRenderedTiles, compareScene]);
  const compareAllDirectS2 =
    compareTargetScenes.length > 0 &&
    compareTargetScenes.every((s) => isDirectHttpCogScene(s));
  const compareGpuKey =
    compareTargetScenes.length > 0
      ? `${compareTargetScenes.map((s) => s.id).join('+')}:${compareBandSpec.bands.join(',')}:${compareAllDirectS2 ? 'direct-hf' : gpuSourceMode}`
      : null;
  const gpuCompareActive = Boolean(
    (proxyState !== 'unreachable' || compareAllDirectS2) &&
    compareGpuKey &&
      gpuCompare?.key === compareGpuKey &&
      gpuCompare.sources.length > 0 &&
      gpuCompareReadyKey === compareGpuKey &&
      gpuCompareCompleteKey === compareGpuKey
  );

  const [showCompareImageryLayer, setShowCompareImageryLayer] = useState(true);
  const [compareRasterOpacity, setCompareRasterOpacity] = useState(0.95);
  useEffect(() => {
    setShowCompareImageryLayer(true);
  }, [compareScene?.id]);

  const effectiveOpacity = !showImageryLayer || peekingBasemap ? 0 : opacity;
  const effectiveCompareOpacity =
    !showCompareImageryLayer || peekingBasemap ? 0 : compareRasterOpacity;
  const fallbackPrimaryOpacity = gpuPrimaryActive ? 0 : effectiveOpacity;
  const fallbackCompareOpacity = gpuCompareActive ? 0 : effectiveCompareOpacity;

  useEffect(() => {
    onGpuPrimaryActiveChange?.(gpuPrimaryActive);
  }, [gpuPrimaryActive, onGpuPrimaryActiveChange]);

  // Refs for stable event callbacks inside MapLibre listeners
  const latestPropsRef = useRef({
    activeScene,
    hoveredSceneId,
    calibration,
    rendered,
    primaryMosaicTiles,
    preset,
    opacity,
    effectiveOpacity: fallbackPrimaryOpacity,
    compareFallbackOpacity: fallbackCompareOpacity,
    upsampling,
    showLabelsOverlay,
    labelsAboveImagery,
    footprintMode,
    juxtaposeMode,
    compareScene,
    compareRendered,
    compareRenderedTiles,
    drawingAoi,
    aoiBbox,
    pinMode,
    measureMode,
    measurePoints,
    results,
    onSelectScene,
    onFinishDrawAoi,
    onAddMarker,
    onMapBoundsChanged,
    onMapCameraChange,
    onUserMapInteract,
    customOverlays,
  });
  latestPropsRef.current = {
    activeScene,
    hoveredSceneId,
    calibration,
    rendered,
    primaryMosaicTiles,
    preset,
    opacity,
    effectiveOpacity: fallbackPrimaryOpacity,
    compareFallbackOpacity: fallbackCompareOpacity,
    upsampling,
    showLabelsOverlay,
    labelsAboveImagery,
    footprintMode,
    juxtaposeMode,
    compareScene,
    compareRendered,
    compareRenderedTiles,
    drawingAoi,
    aoiBbox,
    pinMode,
    measureMode,
    measurePoints,
    results,
    onSelectScene,
    onFinishDrawAoi,
    onAddMarker,
    onMapBoundsChanged,
    onMapCameraChange,
    onUserMapInteract,
    customOverlays,
  };

  const markerInstancesRef = useRef<maplibregl.Marker[]>([]);

  const handlePlaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = placeQuery.trim();
    if (!q) return;
    setPlaceSearching(true);
    setPlaceError(null);
    try {
      const hits = await geocodePlace(q);
      setPlaceResults(hits);
      if (hits.length === 0) {
        setPlaceError('No places found.');
      } else if (hits.length === 1) {
        onJumpToLocation(hits[0]);
        setPlaceResults([]);
        setPlaceOpen(false);
      }
    } catch (err) {
      setPlaceError(err instanceof Error ? err.message : 'Place search failed');
    } finally {
      setPlaceSearching(false);
    }
  };

  // Close Layers Popover and Go to Place dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (layersPopoverRef.current && !layersPopoverRef.current.contains(target)) {
        setLayersOpen(false);
        setOpenToolGroup(null);
        setPlaceOpen(false);
      }
      if (placeBoxRef.current && !placeBoxRef.current.contains(target)) {
        setPlaceResults([]);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Collapse RHS tool groups into 2 flyouts on narrow (mobile) or short viewports; expand all when space permits
  useEffect(() => {
    const onResize = () => {
      const compact = window.innerWidth < 640 || window.innerHeight < 630;
      setCompactRail(compact);
      if (!compact) setOpenToolGroup(null);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Escape exits active map drawing/pin/measure modes and closes popovers
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPinMode(false);
      setMeasureMode(false);
      setLayersOpen(false);
      setOpenToolGroup(null);
      setPlaceOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  // Spacebar Hold-to-Peek Basemap shortcut
  useEffect(() => {
    const isEditable = (el: Element | null) => {
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON';
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isEditable(document.activeElement)) {
        e.preventDefault();
        setPeekingBasemap(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setPeekingBasemap(false);
      }
    };
    const onBlur = () => setPeekingBasemap(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Auto-Sweep animation for Compare curtain
  useEffect(() => {
    if (!swipeEnabled || compareMode !== 'split' || !autoSweep) return;
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      const pct = 50 + 32 * Math.sin(elapsed * 1.35);
      onChangeSwipePct(pct);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [swipeEnabled, compareMode, autoSweep, onChangeSwipePct]);

  useEffect(() => {
    if (!swipeEnabled && autoSweep) {
      onToggleAutoSweep();
    }
  }, [swipeEnabled, autoSweep, onToggleAutoSweep]);

  // Compute pixel readout for any lngLat (supports single scene or Date: Mosaic composite)
  const evaluatePixelAt = useCallback((lng: number, lat: number): CursorReadout | null => {
    const {
      activeScene: scene,
      rendered: ren,
      primaryMosaicTiles: mosaicTiles,
      calibration: cal,
      preset: pr,
    } = latestPropsRef.current;

    const candidates: Array<{ sc: StacItem; r: RenderedSceneOutput }> =
      mosaicTiles && mosaicTiles.length > 0
        ? mosaicTiles.map((t) => ({ sc: t.scene, r: t.rendered }))
        : scene && ren
          ? [{ sc: scene, r: ren }]
          : [];
    if (candidates.length === 0) return null;

    for (const cand of candidates) {
      const px = lngLatToRasterPixel(lng, lat, cand.sc, cand.r.width, cand.r.height);
      if (!px) continue;

      const idx = px.row * cand.r.width + px.col;
      const rawDn = cand.r.primaryRawDn ? cand.r.primaryRawDn[idx] : 0;
      if (rawDn === 0 && !cand.r.valuesGrid) continue;

      const metricVal = cand.r.valuesGrid ? cand.r.valuesGrid[idx] : null;
      if (rawDn === 0 && (metricVal === null || !Number.isFinite(metricVal))) {
        continue;
      }

      const isThermalBand =
        pr === 'thermal-b10' ||
        pr === 'thermal-b11' ||
        pr === 'swir-thermal-fusion' ||
        pr === 'split-window';

      let radiance: number | null = null;
      let tempC: number | null = null;
      let tempK: number | null = null;

      if (rawDn > 0 && isThermalBand) {
        const bandNum: 10 | 11 = pr === 'thermal-b11' ? 11 : 10;
        radiance = dnToRadiance(rawDn, bandNum, cal);
        tempK = dnToKelvin(rawDn, bandNum, cal);
        tempC = dnToCelsius(rawDn, bandNum, cal);
      }

      return {
        lng,
        lat,
        easting: px.easting,
        northing: px.northing,
        epsg: px.epsg,
        col: px.col,
        row: px.row,
        rawDn,
        radiance: radiance !== null && Number.isFinite(radiance) ? radiance : null,
        tempC: tempC !== null && Number.isFinite(tempC) ? tempC : null,
        tempK: tempK !== null && Number.isFinite(tempK) ? tempK : null,
        metricValue: metricVal !== null && Number.isFinite(metricVal) ? metricVal : null,
        metricUnit: cand.r.stats.unit,
      };
    }

    return null;
  }, []);

  const applyPrimaryRaster = useCallback((map: maplibregl.Map) => {
    if (!map.getStyle()) return;
    const {
      activeScene: scene,
      rendered: ren,
      primaryMosaicTiles: mosaicTiles,
      effectiveOpacity: targetOpacity,
      labelsAboveImagery: lblAbove,
      upsampling: upMode,
    } = latestPropsRef.current;

    const tilesToRender: CompareRenderedTile[] =
      mosaicTiles && mosaicTiles.length > 0
        ? mosaicTiles
        : scene && ren
          ? [{ scene, rendered: ren }]
          : [];

    const clearAllPrimaryLayers = () => {
      for (const lid of primaryLayerIdsRef.current) {
        if (map.getLayer(lid)) map.removeLayer(lid);
      }
      for (const sid of primarySourceIdsRef.current) {
        if (map.getSource(sid)) map.removeSource(sid);
      }
      if (map.getLayer('active-raster-layer')) map.removeLayer('active-raster-layer');
      if (map.getSource('active-raster-source')) map.removeSource('active-raster-source');
      primaryLayerIdsRef.current = [];
      primarySourceIdsRef.current = [];
    };

    if (tilesToRender.length === 0) {
      clearAllPrimaryLayers();
      lastActiveSceneIdRef.current = null;
      return;
    }

    const rasterKey = tilesToRender
      .map((t) => `${t.scene.id}:${t.rendered.width}x${t.rendered.height}`)
      .join('|');
    const needsRebuild =
      lastActiveSceneIdRef.current !== rasterKey ||
      primaryLayerIdsRef.current.length !== tilesToRender.length ||
      primaryLayerIdsRef.current.some((lid) => !map.getLayer(lid));

    if (needsRebuild) {
      clearAllPrimaryLayers();
      lastActiveSceneIdRef.current = rasterKey;

      const vectorBefore = lblAbove ? getVectorLabelInsertBeforeId(map) : undefined;
      // Below any GPU group, so full-res GPU tiles draw over this overview.
      const beforeId = firstDeckGroupId(map) ?? vectorBefore ?? imageryAnchorBeforeId(map);

      const nextSourceIds: string[] = [];
      const nextLayerIds: string[] = [];
      for (let idx = tilesToRender.length - 1; idx >= 0; idx--) {
        const tile = tilesToRender[idx];
        const coords = tile.rendered.mapCoordinates ?? getSceneCornerCoordinates(tile.scene);
        const sourceId = `active-raster-source-${idx}`;
        const layerId = `active-raster-layer-${idx}`;

        map.addSource(sourceId, {
          type: 'image',
          url: tile.rendered.mapDataUrl ?? tile.rendered.dataUrl,
          coordinates: coords,
        });
        noteImageSourceAdded(map, sourceId, tile.rendered.mapDataUrl ?? tile.rendered.dataUrl, coords);
        map.addLayer(
          {
            id: layerId,
            type: 'raster',
            source: sourceId,
            paint: {
              'raster-fade-duration': 0,
              'raster-opacity': targetOpacity,
              'raster-resampling': upMode === 'bicubic' ? 'linear' : 'nearest',
            },
          },
          beforeId
        );
        nextSourceIds.push(sourceId);
        nextLayerIds.push(layerId);
      }
      primarySourceIdsRef.current = nextSourceIds;
      primaryLayerIdsRef.current = nextLayerIds;
    } else {
      for (let rev = 0; rev < primaryLayerIdsRef.current.length; rev++) {
        const tileIdx = tilesToRender.length - 1 - rev;
        const tile = tilesToRender[tileIdx];
        if (tile) {
          updateImageSafely(
            map,
            `active-raster-source-${tileIdx}`,
            tile.rendered.mapDataUrl ?? tile.rendered.dataUrl,
            tile.rendered.mapCoordinates ?? getSceneCornerCoordinates(tile.scene)
          );
        }
      }
    }

    for (const lid of primaryLayerIdsRef.current) {
      if (map.getLayer(lid)) {
        map.setPaintProperty(lid, 'raster-opacity', targetOpacity);
        map.setPaintProperty(
          lid,
          'raster-resampling',
          upMode === 'bicubic' ? 'linear' : 'nearest'
        );
      }
    }
  }, []);

  const initCustomOverlays = useCallback(
    (map: maplibregl.Map) => {
      if (!map.getSource('stac-footprints')) {
        map.addSource('stac-footprints', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
      if (!map.getLayer('footprints-fill')) {
        map.addLayer({
          id: 'footprints-fill',
          type: 'fill',
          source: 'stac-footprints',
          paint: {
            'fill-color': [
              'case',
              ['boolean', ['get', 'isHovered'], false],
              '#eef2f6',
              ['boolean', ['get', 'isActive'], false],
              '#e59a24',
              '#7ea8be',
            ],
            'fill-opacity': [
              'case',
              ['boolean', ['get', 'isHovered'], false],
              0.1,
              ['boolean', ['get', 'isActive'], false],
              0.03,
              0.02,
            ],
          },
        });
      }
      if (!map.getLayer('footprints-line')) {
        map.addLayer({
          id: 'footprints-line',
          type: 'line',
          source: 'stac-footprints',
          paint: {
            'line-color': [
              'case',
              ['boolean', ['get', 'isHovered'], false],
              '#eef2f6',
              ['boolean', ['get', 'isActive'], false],
              '#e59a24',
              '#7ea8be',
            ],
            'line-width': [
              'case',
              ['boolean', ['get', 'isHovered'], false],
              2,
              ['boolean', ['get', 'isActive'], false],
              1.5,
              1,
            ],
            'line-opacity': [
              'case',
              ['boolean', ['get', 'isHovered'], false],
              0.95,
              ['boolean', ['get', 'isActive'], false],
              0.8,
              0.35,
            ],
          },
        });
      }

      addImageryAnchor(map);

      if (!map.getSource('aoi-box')) {
        map.addSource('aoi-box', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
      if (!map.getSource('measure-geom')) {
        map.addSource('measure-geom', {
          type: 'geojson',
          data: buildMeasureGeoJson(latestPropsRef.current.measurePoints ?? []),
        });
      }
      if (!map.getLayer('measure-fill')) {
        map.addLayer({
          id: 'measure-fill',
          type: 'fill',
          source: 'measure-geom',
          filter: ['==', ['get', 'kind'], 'polygon'],
          paint: {
            'fill-color': '#e59a24',
            'fill-opacity': 0.14,
          },
        });
      }
      if (!map.getLayer('measure-line')) {
        map.addLayer({
          id: 'measure-line',
          type: 'line',
          source: 'measure-geom',
          filter: ['==', ['get', 'kind'], 'line'],
          paint: {
            'line-color': '#e59a24',
            'line-width': 2,
            'line-dasharray': [2, 1.5],
          },
        });
      }
      if (!map.getLayer('measure-points')) {
        map.addLayer({
          id: 'measure-points',
          type: 'circle',
          source: 'measure-geom',
          filter: ['==', ['get', 'kind'], 'vertex'],
          paint: {
            'circle-radius': 4,
            'circle-color': '#0c1016',
            'circle-stroke-color': '#e59a24',
            'circle-stroke-width': 2,
          },
        });
      }
      if (!map.getLayer('aoi-box-fill')) {
        map.addLayer({
          id: 'aoi-box-fill',
          type: 'fill',
          source: 'aoi-box',
          paint: { 'fill-color': '#e59a24', 'fill-opacity': 0.08 },
        });
      }
      if (!map.getLayer('aoi-box-line')) {
        map.addLayer({
          id: 'aoi-box-line',
          type: 'line',
          source: 'aoi-box',
          paint: {
            'line-color': '#e59a24',
            'line-width': 2,
            'line-dasharray': [3, 2],
          },
        });
      }

      const fpSrc = map.getSource('stac-footprints') as maplibregl.GeoJSONSource | undefined;
      if (fpSrc) {
        fpSrc.setData({
          type: 'FeatureCollection',
          features: filterFootprintFeatures(
            latestPropsRef.current.results,
            latestPropsRef.current.activeScene,
            latestPropsRef.current.footprintMode,
            latestPropsRef.current.hoveredSceneId
          ),
        });
      }
      const aoiSrc = map.getSource('aoi-box') as maplibregl.GeoJSONSource | undefined;
      if (aoiSrc) {
        aoiSrc.setData(bboxToPolygonGeoJson(latestPropsRef.current.aoiBbox));
      }

      lastActiveSceneIdRef.current = null;
      customOverlayIdsRef.current = [];
      applyPrimaryRaster(map);
      syncCustomWmsOverlaysOnMap(
        map,
        latestPropsRef.current.customOverlays ?? [],
        customOverlayIdsRef
      );
      syncOverlayLabels(
        map,
        latestPropsRef.current.showLabelsOverlay,
        latestPropsRef.current.labelsAboveImagery,
        primaryLayerIdsRef.current.length > 0
          ? primaryLayerIdsRef.current
          : ['active-raster-layer'],
        IMAGERY_ANCHOR_ID
      );
      setPrimaryStyleEpoch((e) => e + 1);
    },
    [applyPrimaryRaster]
  );

  // Initialize Primary MapLibre Map
  useEffect(() => {
    if (!containerRef.current) return;

    const initialBasemap = basemap;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: getMapStyleForBasemap(initialBasemap),
      center: viewTarget.center,
      zoom: viewTarget.zoom,
      attributionControl: false,
    });

    map.on('error', handleMapError('map'));
    map.on('styledata', () => keepFootprintsBelowImagery(map));
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false, visualizePitch: false }),
      'bottom-right'
    );

    const deckOverlay = new MapboxOverlay({ interleaved: true, layers: [] });
    map.addControl(deckOverlay as unknown as maplibregl.IControl);
    deckOverlayRef.current = deckOverlay;

    let initialOverlaysReady = false;
    const ensureInitialOverlays = () => {
      if (initialOverlaysReady || prevBasemapRef.current !== initialBasemap) return;
      initialOverlaysReady = true;
      mapLoadedRef.current = true;
      initCustomOverlays(map);
    };

    map.once('style.load', ensureInitialOverlays);
    map.on('load', () => {
      ensureInitialOverlays();

      const c = map.getCenter();
      latestPropsRef.current.onMapCameraChange?.({
        lat: c.lat,
        lng: normalizeLng(c.lng),
        zoom: map.getZoom(),
      });
      const b = map.getBounds();
      latestPropsRef.current.onMapBoundsChanged(
        normalizeBbox([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()])
      );
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      if (c.lng < -180 || c.lng > 180) {
        map.setCenter([normalizeLng(c.lng), c.lat]);
      }
      const normCenter = map.getCenter();
      latestPropsRef.current.onMapCameraChange?.({
        lat: normCenter.lat,
        lng: normalizeLng(normCenter.lng),
        zoom: map.getZoom(),
      });
      const b = map.getBounds();
      latestPropsRef.current.onMapBoundsChanged(
        normalizeBbox([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()])
      );
    });

    map.on('move', () => {
      if (isSyncingRef.current || !compareMapRef.current) return;
      isSyncingRef.current = true;
      compareMapRef.current.jumpTo({
        center: map.getCenter(),
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
      });
      isSyncingRef.current = false;
    });

    map.on('movestart', (ev) => {
      if (ev && 'originalEvent' in ev && ev.originalEvent) {
        latestPropsRef.current.onUserMapInteract?.();
      }
    });

    map.on('mousemove', (e) => {
      setHoverCoords({
        lat: e.lngLat.lat,
        lng: normalizeLng(e.lngLat.lng),
        zoom: map.getZoom(),
      });
      const readout = evaluatePixelAt(e.lngLat.lng, e.lngLat.lat);
      setCursorReadout(readout);
    });

    map.on('mouseout', () => {
      setHoverCoords(null);
      setCursorReadout(null);
    });

    map.on('click', (e) => {
      const {
        pinMode: isPin,
        measureMode: isMeasure,
        drawingAoi: isAoi,
        results: list,
        activeScene: cur,
      } = latestPropsRef.current;
      if (isAoi) return;

      if (isMeasure) {
        setMeasurePoints((prev) => [
          ...prev,
          [normalizeLng(e.lngLat.lng), e.lngLat.lat],
        ]);
        return;
      }

      if (isPin) {
        const readout = evaluatePixelAt(e.lngLat.lng, e.lngLat.lat);
        if (readout) {
          latestPropsRef.current.onAddMarker({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            lng: e.lngLat.lng,
            lat: e.lngLat.lat,
            label:
              readout.tempC !== null
                ? `${readout.tempC.toFixed(1)}°C`
                : readout.metricValue !== null
                  ? `${readout.metricValue.toFixed(2)}`
                  : `DN ${readout.rawDn}`,
            tempC: readout.tempC,
            tempK: readout.tempK,
            rawDn: readout.rawDn,
            metricValue: readout.metricValue,
            metricUnit: readout.metricUnit,
          });
        }
        return;
      }

      const features = map.queryRenderedFeatures(e.point, { layers: ['footprints-fill'] });
      if (features.length > 0) {
        const clickedId = features[0].properties?.id;
        if (clickedId && clickedId !== cur?.id) {
          const found = list.find((it) => it.id === clickedId);
          if (found) {
            latestPropsRef.current.onSelectScene(found);
            return;
          }
        }
      }

      setCursorReadout(evaluatePixelAt(e.lngLat.lng, e.lngLat.lat));
    });

    const containerEl = containerRef.current;
    const resizeObs =
      typeof ResizeObserver !== 'undefined' && containerEl
        ? new ResizeObserver(() => {
            map.resize();
            compareMapRef.current?.resize();
          })
        : null;
    if (resizeObs && containerEl) {
      resizeObs.observe(containerEl);
    }

    mapRef.current = map;

    return () => {
      resizeObs?.disconnect();
      if (deckOverlayRef.current) {
        try {
          map.removeControl(deckOverlayRef.current as unknown as maplibregl.IControl);
        } catch {
          // Ignore if map already torn down
        }
        deckOverlayRef.current.finalize();
        deckOverlayRef.current = null;
      }
      mapLoadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update Primary Basemap (supports both raster Esri and OpenFreeMap vector styles)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || prevBasemapRef.current === basemap) return;

    const prev = prevBasemapRef.current;
    prevBasemapRef.current = basemap;

    const involvesVector =
      Boolean(ESRI_BASEMAPS[prev].vectorStyleUrl) ||
      Boolean(ESRI_BASEMAPS[basemap].vectorStyleUrl);

    if (involvesVector || !mapLoadedRef.current) {
      mapLoadedRef.current = false;
      lastActiveSceneIdRef.current = null;
      deckOverlayRef.current?.setProps({ layers: [] });
      let cancelled = false;
      const handleStyleLoad = () => {
        if (cancelled) return;
        mapLoadedRef.current = true;
        initCustomOverlays(map);
      };
      map.once('style.load', handleStyleLoad);
      map.setStyle(getMapStyleForBasemap(basemap), { diff: false });
      return () => {
        cancelled = true;
        map.off('style.load', handleStyleLoad);
      };
    }

    applyBasemapLayersToMap(
      map,
      basemap,
      latestPropsRef.current.showLabelsOverlay,
      latestPropsRef.current.labelsAboveImagery
    );
  }, [basemap, initCustomOverlays]);

  // Fast toggle/reorder for Labels without recreating tile sources when only visibility/order changes
  useEffect(() => {
    const map = mapRef.current;
    if (map && mapLoadedRef.current) {
      syncOverlayLabels(
        map,
        showLabelsOverlay,
        labelsAboveImagery,
        primaryLayerIdsRef.current.length > 0
          ? primaryLayerIdsRef.current
          : ['active-raster-layer'],
        IMAGERY_ANCHOR_ID
      );
    }

    const cmap = compareMapRef.current;
    if (cmap && compareLoadedRef.current) {
      syncOverlayLabels(
        cmap,
        showLabelsOverlay,
        labelsAboveImagery,
        compareLayerIdsRef.current.length > 0
          ? compareLayerIdsRef.current
          : ['compare-raster-layer']
      );
    }
  }, [showLabelsOverlay, labelsAboveImagery]);

  // Fly to viewTarget when seq changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || viewTarget.seq === 0) return;
    map.flyTo({
      center: viewTarget.center,
      zoom: viewTarget.zoom,
      duration: 950,
    });
  }, [viewTarget]);

  // Sync Measure GeoJSON whenever vertices change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const src = map.getSource('measure-geom') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData(buildMeasureGeoJson(measurePoints));
  }, [measurePoints]);

  // Sync External WMS / WMTS / XYZ Overlays on Primary Map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    syncCustomWmsOverlaysOnMap(map, customOverlays, customOverlayIdsRef);
  }, [customOverlays, basemap]);

  const handleFetchWmsCapabilities = async () => {
    const raw = upgradeInsecureOverlayUrl(wmsUrl);
    if (!raw) return;
    setWmsCapsLoading(true);
    setWmsError(null);
    setWmsCapsLayers([]);
    try {
      const base = raw.split('?')[0];
      const capUrl = `${base}?SERVICE=WMS&REQUEST=GetCapabilities`;
      const res = await fetch(capUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xmlText = await res.text();
      const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
      const names = Array.from(doc.querySelectorAll('Layer > Name'))
        .map((n) => n.textContent?.trim() ?? '')
        .filter(Boolean);
      const unique = Array.from(new Set(names)).slice(0, 60);
      if (unique.length === 0) {
        setWmsError('No queryable WMS layers found in GetCapabilities XML.');
      } else {
        setWmsCapsLayers(unique);
        if (!wmsLayers.trim()) setWmsLayers(unique[0]);
      }
    } catch {
      setWmsError('Could not fetch GetCapabilities (CORS or network). Enter layer name manually.');
    } finally {
      setWmsCapsLoading(false);
    }
  };

  const handleAddWmsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = upgradeInsecureOverlayUrl(wmsUrl);
    if (!cleanUrl) {
      setWmsError('Enter a WMS endpoint or WMTS/XYZ tile URL.');
      return;
    }
    const isXyzTemplate = XYZ_PLACEHOLDER_RE.test(cleanUrl);
    const effectiveType = isXyzTemplate ? 'wmts' : wmsType;
    if (effectiveType === 'wms' && !wmsLayers.trim() && !cleanUrl.includes('{bbox-epsg-3857}')) {
      setWmsError('Enter a WMS layer name (e.g. from GetCapabilities).');
      return;
    }
    let derivedName = wmsName.trim();
    if (!derivedName) {
      if (effectiveType === 'wms' && wmsLayers.trim()) {
        derivedName = wmsLayers.trim().split(',')[0];
      } else {
        try {
          derivedName = new URL(cleanUrl.replace(/\{[^}]+\}/g, '0')).hostname;
        } catch {
          derivedName = 'Custom Overlay';
        }
      }
    }
    const isFirmsPointWms =
      effectiveType === 'wms' && cleanUrl.toLowerCase().includes('firms.modaps.eosdis.nasa.gov');
    onAddCustomOverlay?.({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: derivedName,
      type: effectiveType,
      url: cleanUrl,
      layers: effectiveType === 'wms' ? wmsLayers.trim() : undefined,
      version: effectiveType === 'wms' ? wmsVersion : undefined,
      visible: true,
      opacity: 0.85,
      enlargePoints: isFirmsPointWms,
    });
    setWmsName('');
    setWmsUrl('');
    setWmsLayers('');
    setWmsCapsLayers([]);
    setWmsError(null);
    setWmsOpen(false);
  };

  // Sync STAC Footprints GeoJSON according to footprintMode
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const src = map.getSource('stac-footprints') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    src.setData({
      type: 'FeatureCollection',
      features: filterFootprintFeatures(results, activeScene, footprintMode, hoveredSceneId),
    });
  }, [results, activeScene, footprintMode, hoveredSceneId]);

  // Sync AOI Box GeoJSON
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const src = map.getSource('aoi-box') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData(bboxToPolygonGeoJson(aoiBbox));
  }, [aoiBbox]);

  // Update Primary Rendered Raster Image Layer (fallback until deck.gl-raster GPU tiles paint)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    applyPrimaryRaster(map);
  }, [activeScene, rendered, primaryMosaicTiles, fallbackPrimaryOpacity, upsampling, applyPrimaryRaster]);

  // Open deck.gl-raster MultiCOGSource(s) for active scene or Date: Timespan mosaic
  useEffect(() => {
    if (!primaryGpuKey || primaryTargetScenes.length === 0) {
      setGpuPrimary(null);
      setGpuPrimaryReadyKey(null);
      setGpuPrimaryCompleteKey(null);
      setGpuPrimaryOpening(false);
      setGpuPrimaryTilesPending(false);
      return;
    }
    setGpuPrimaryOpening(true);
    setGpuPrimaryTilesPending(true);
    setGpuPrimaryCompleteKey(null);
    return openGpuSourcesProgressively(
      primaryTargetScenes,
      primaryBandSpec.bands,
      (sources) => setGpuPrimary({ key: primaryGpuKey, sources }),
      ({ opened, failed }) => {
        setGpuPrimaryOpening(false);
        if (opened === 0) {
          setGpuPrimary(null);
          setGpuPrimaryReadyKey(null);
          setGpuPrimaryTilesPending(false);
        } else if (failed === 0) {
          setGpuPrimaryCompleteKey(primaryGpuKey);
        }
      }
    );
  }, [primaryGpuKey, primaryTargetScenes, primaryBandSpec.bands]);

  // Push 60 fps GPU MultiCOGLayer stack (single scene or Timespan mosaic) to Primary MapLibre MapboxOverlay
  useEffect(() => {
    const overlay = deckOverlayRef.current;
    const map = mapRef.current;
    if (!overlay || !map || !mapLoadedRef.current) return;

    if (
      !primaryGpuKey ||
      !gpuPrimary ||
      gpuPrimary.key !== primaryGpuKey ||
      gpuPrimary.sources.length === 0 ||
      effectiveOpacity <= 0
    ) {
      overlay.setProps({ layers: [] });
      return;
    }

    const vectorBefore = labelsAboveImagery
      ? getVectorLabelInsertBeforeId(map)
      : undefined;
    // Esri reference labels are placed relative to the anchor (placeEsriRefLayer),
    // so only vector-style labels change where imagery goes.
    const beforeId = vectorBefore ?? imageryAnchorBeforeId(map);

    const shaderProps = buildNightSightShaderProps({
      preset,
      colormap,
      calibration,
      minVal,
      maxVal,
      gamma,
      thresholdMask,
      customMath,
      inputScaleOverride: activeScene?.properties?.customCogScale,
    });

    // Stack back-to-front so index 0 (newest/anchor pass) sits cleanly on top
    const layers = [...gpuPrimary.sources].reverse().flatMap<Layer>((entry, revIdx) => {
      const isTop = revIdx === gpuPrimary.sources.length - 1;
      const onLoad = isTop
        ? () => {
            setGpuPrimaryTilesPending(false);
            setGpuPrimaryReadyKey((prev) =>
              prev === primaryGpuKey ? prev : primaryGpuKey
            );
          }
        : undefined;
      if (entry.nativeRgbSource) {
        return [
          createNativeRgbCogLayer({
            id: `nightsight-gpu-${primaryGpuKey}-${entry.scene.id}-native-rgb`,
            source: entry.nativeRgbSource,
            opacity: effectiveOpacity,
            blendMode,
            beforeId,
            onViewportLoad: onLoad,
          }),
        ];
      }
      if (!entry.source) return [];
      if (entry.bandSources && preset === 's2-night-fusion' && entry.bandSources.green && entry.bandSources.swir22) {
        const baseProps = {
          ...buildNightSightShaderProps({
            preset: 's2-night-lights',
            colormap,
            calibration,
            minVal,
            maxVal,
            gamma,
            thresholdMask,
            customMath,
          }),
          mode: 8,
        };
        const flareProps = buildNightSightShaderProps({
          preset: 's2-swir-flares',
          colormap: 'ember-glow',
          calibration,
          minVal: 0.012,
          maxVal: 1.2,
          gamma,
          thresholdMask,
          customMath,
        });
        return [
          createNightSightCogLayer({
            id: `nightsight-gpu-${primaryGpuKey}-${entry.scene.id}-base`,
            source: entry.bandSources.green,
            composite: { r: 'green' },
            shaderProps: baseProps,
            opacity: effectiveOpacity,
            upsampling,
            blendMode,
            beforeId,
          }),
          createNightSightCogLayer({
            id: `nightsight-gpu-${primaryGpuKey}-${entry.scene.id}-flares`,
            source: entry.bandSources.swir22,
            composite: { r: 'swir22' },
            shaderProps: flareProps,
            opacity: effectiveOpacity,
            upsampling,
            beforeId,
            onViewportLoad: onLoad,
          }),
        ];
      }
      if (entry.bandSources && preset === 's2-true-color-rgb' && entry.bandSources.red && entry.bandSources.green && entry.bandSources.blue) {
        const rProps = { ...shaderProps, mode: 11, minVal, maxVal };
        const gProps = { ...shaderProps, mode: 12, minVal: minVal + 0.013, maxVal: maxVal + 0.013 };
        const bProps = { ...shaderProps, mode: 13, minVal: minVal + 0.027, maxVal: maxVal + 0.027 };
        return [
          createNightSightCogLayer({
            id: `nightsight-gpu-${primaryGpuKey}-${entry.scene.id}-r`,
            source: entry.bandSources.red,
            composite: { r: 'red' },
            shaderProps: rProps,
            opacity: effectiveOpacity,
            upsampling,
            blendMode,
            beforeId,
          }),
          createNightSightCogLayer({
            id: `nightsight-gpu-${primaryGpuKey}-${entry.scene.id}-g`,
            source: entry.bandSources.green,
            composite: { r: 'green' },
            shaderProps: gProps,
            opacity: effectiveOpacity,
            upsampling,
            beforeId,
            additiveBlend: true,
          }),
          createNightSightCogLayer({
            id: `nightsight-gpu-${primaryGpuKey}-${entry.scene.id}-b`,
            source: entry.bandSources.blue,
            composite: { r: 'blue' },
            shaderProps: bProps,
            opacity: effectiveOpacity,
            upsampling,
            beforeId,
            additiveBlend: true,
            onViewportLoad: onLoad,
          }),
        ];
      }
      if (entry.bandSources && preset === 's2-swir-rgb' && entry.bandSources.swir22 && entry.bandSources.swir16 && entry.bandSources.nir08) {
        const span = Math.max(0.05, maxVal - minVal);
        const rProps = { ...shaderProps, mode: 11, minVal, maxVal, invGamma: 0.7 * shaderProps.invGamma };
        const gProps = { ...shaderProps, mode: 12, minVal: Math.max(0.025, minVal * 2), maxVal: Math.max(0.025, minVal * 2) + span * 1.3, invGamma: 0.74 * shaderProps.invGamma };
        const bProps = { ...shaderProps, mode: 13, minVal: 0.052, maxVal: 0.052 + Math.max(0.35, span * 0.5), invGamma: 0.85 * shaderProps.invGamma };
        return [
          createNightSightCogLayer({
            id: `nightsight-gpu-${primaryGpuKey}-${entry.scene.id}-swir22`,
            source: entry.bandSources.swir22,
            composite: { r: 'swir22' },
            shaderProps: rProps,
            opacity: effectiveOpacity,
            upsampling,
            blendMode,
            beforeId,
          }),
          createNightSightCogLayer({
            id: `nightsight-gpu-${primaryGpuKey}-${entry.scene.id}-swir16`,
            source: entry.bandSources.swir16,
            composite: { r: 'swir16' },
            shaderProps: gProps,
            opacity: effectiveOpacity,
            upsampling,
            beforeId,
            additiveBlend: true,
          }),
          createNightSightCogLayer({
            id: `nightsight-gpu-${primaryGpuKey}-${entry.scene.id}-nir08`,
            source: entry.bandSources.nir08,
            composite: { r: 'nir08' },
            shaderProps: bProps,
            opacity: effectiveOpacity,
            upsampling,
            beforeId,
            additiveBlend: true,
            onViewportLoad: onLoad,
          }),
        ];
      }
      return [
        createNightSightCogLayer({
          id: `nightsight-gpu-${primaryGpuKey}-${entry.scene.id}`,
          source: entry.source,
          composite: primaryBandSpec.composite,
          shaderProps,
          opacity: effectiveOpacity,
          upsampling,
          blendMode,
          beforeId,
          onViewportLoad: onLoad,
        }),
      ];
    });
    overlay.setProps({ layers });
  }, [
    primaryGpuKey,
    gpuPrimary,
    primaryBandSpec.composite,
    preset,
    colormap,
    calibration,
    minVal,
    maxVal,
    gamma,
    thresholdMask,
    customMath,
    effectiveOpacity,
    upsampling,
    blendMode,
    labelsAboveImagery,
    showLabelsOverlay,
    primaryStyleEpoch,
  ]);

  // Render Pinned Thermal Markers on Map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markerInstancesRef.current.forEach((m) => m.remove());
    markerInstancesRef.current = [];

    pinnedMarkers.forEach((pm, idx) => {
      const el = document.createElement('div');
      el.className = 'flex items-center gap-1 pointer-events-auto cursor-pointer group';
      el.innerHTML = `
        <div style="background:#11161d;border:1.5px solid #e59a24;color:#eef2f6;padding:2px 6px;border-radius:2px;font-size:11px;font-family:'IBM Plex Mono',monospace;box-shadow:0 2px 8px rgba(0,0,0,0.65);white-space:nowrap;">
          <span style="color:#e59a24;font-weight:700;">#${idx + 1}</span> ${pm.label}
        </div>
      `;
      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([pm.lng, pm.lat])
        .addTo(map);
      markerInstancesRef.current.push(marker);
    });
  }, [pinnedMarkers]);

  const applyCompareRaster = useCallback((cmap: maplibregl.Map) => {
    if (!cmap.getStyle()) return;
    const {
      activeScene: lhsScene,
      footprintMode: fpMode,
      juxtaposeMode: jMode,
      compareScene: cs,
      compareRendered: cr,
      compareRenderedTiles: tilesList,
      compareFallbackOpacity: op,
      labelsAboveImagery: lblAbove,
      upsampling: upMode,
    } = latestPropsRef.current;

    const tilesToRender: CompareRenderedTile[] =
      tilesList && tilesList.length > 0
        ? tilesList
        : cs && cr
          ? [{ scene: cs, rendered: cr }]
          : [];

    const clearAllCompareLayers = () => {
      for (const lid of compareLayerIdsRef.current) {
        if (cmap.getLayer(lid)) cmap.removeLayer(lid);
      }
      for (const sid of compareSourceIdsRef.current) {
        if (cmap.getSource(sid)) cmap.removeSource(sid);
      }
      if (cmap.getLayer('compare-raster-layer')) cmap.removeLayer('compare-raster-layer');
      if (cmap.getSource('compare-raster-source')) cmap.removeSource('compare-raster-source');
      compareLayerIdsRef.current = [];
      compareSourceIdsRef.current = [];
    };

    if (jMode === 'esri-day-satellite' || tilesToRender.length === 0) {
      clearAllCompareLayers();
      lastCompareSceneIdRef.current = null;
      if (cmap.getLayer('compare-lhs-footprint-line')) {
        cmap.removeLayer('compare-lhs-footprint-line');
      }
      if (cmap.getSource('compare-lhs-footprint')) {
        cmap.removeSource('compare-lhs-footprint');
      }
      return;
    }

    const rasterKey = tilesToRender
      .map((t) => `${t.scene.id}:${t.rendered.width}x${t.rendered.height}`)
      .join('|');

    const needsRebuild =
      lastCompareSceneIdRef.current !== rasterKey ||
      compareLayerIdsRef.current.length !== tilesToRender.length ||
      compareLayerIdsRef.current.some((lid) => !cmap.getLayer(lid));

    if (needsRebuild) {
      clearAllCompareLayers();
      lastCompareSceneIdRef.current = rasterKey;

      const vectorBefore = lblAbove ? getVectorLabelInsertBeforeId(cmap) : undefined;
      const beforeId =
        firstDeckGroupId(cmap) ??
        (lblAbove && cmap.getLayer('esri-ref-layer') ? 'esri-ref-layer' : vectorBefore);

      // Add fill tiles from back to front so index 0 sits at the top of the mosaic
      const nextLayerIds: string[] = [];
      const nextSourceIds: string[] = [];
      for (let idx = tilesToRender.length - 1; idx >= 0; idx--) {
        const tile = tilesToRender[idx];
        const coords = tile.rendered.mapCoordinates ?? getSceneCornerCoordinates(tile.scene);
        const sourceId = `compare-raster-source-${idx}`;
        const layerId = `compare-raster-layer-${idx}`;

        cmap.addSource(sourceId, {
          type: 'image',
          url: tile.rendered.mapDataUrl ?? tile.rendered.dataUrl,
          coordinates: coords,
        });
        noteImageSourceAdded(cmap, sourceId, tile.rendered.mapDataUrl ?? tile.rendered.dataUrl, coords);
        cmap.addLayer(
          {
            id: layerId,
            type: 'raster',
            source: sourceId,
            paint: {
              'raster-fade-duration': 0,
              'raster-opacity': op,
              'raster-resampling': upMode === 'bicubic' ? 'linear' : 'nearest',
            },
          },
          beforeId
        );
        nextSourceIds.push(sourceId);
        nextLayerIds.push(layerId);
      }
      compareSourceIdsRef.current = nextSourceIds;
      compareLayerIdsRef.current = nextLayerIds;
    } else {
      for (let rev = 0; rev < compareLayerIdsRef.current.length; rev++) {
        const tileIdx = tilesToRender.length - 1 - rev;
        const tile = tilesToRender[tileIdx];
        if (tile) {
          updateImageSafely(
            cmap,
            `compare-raster-source-${tileIdx}`,
            tile.rendered.mapDataUrl ?? tile.rendered.dataUrl,
            tile.rendered.mapCoordinates ?? getSceneCornerCoordinates(tile.scene)
          );
        }
      }
    }

    for (const lid of compareLayerIdsRef.current) {
      if (cmap.getLayer(lid)) {
        cmap.setPaintProperty(lid, 'raster-opacity', op);
        cmap.setPaintProperty(
          lid,
          'raster-resampling',
          upMode === 'bicubic' ? 'linear' : 'nearest'
        );
      }
    }

    // Subtle LHS nighttime swath outline on RHS compare map to verify overlap geometry
    if (jMode === 'landsat-day-pass' && lhsScene && fpMode !== 'none') {
      const geo = {
        type: 'FeatureCollection' as const,
        features: [
          {
            type: 'Feature' as const,
            properties: {},
            geometry: lhsScene.geometry,
          },
        ],
      };
      const fpSrc = cmap.getSource('compare-lhs-footprint') as maplibregl.GeoJSONSource | undefined;
      if (fpSrc) {
        fpSrc.setData(geo);
      } else {
        cmap.addSource('compare-lhs-footprint', { type: 'geojson', data: geo });
        cmap.addLayer({
          id: 'compare-lhs-footprint-line',
          type: 'line',
          source: 'compare-lhs-footprint',
          paint: {
            'line-color': '#fb923c',
            'line-width': 1.5,
            'line-opacity': 0.65,
            'line-dasharray': [4, 3],
          },
        });
      }
    } else {
      if (cmap.getLayer('compare-lhs-footprint-line')) {
        cmap.removeLayer('compare-lhs-footprint-line');
      }
      if (cmap.getSource('compare-lhs-footprint')) {
        cmap.removeSource('compare-lhs-footprint');
      }
    }
  }, []);

  const syncCompareStyle = useCallback(
    (cmap: maplibregl.Map) => {
      compareLoadedRef.current = true;
      lastCompareSceneIdRef.current = null;
      applyCompareRaster(cmap);
      syncOverlayLabels(
        cmap,
        latestPropsRef.current.showLabelsOverlay,
        latestPropsRef.current.labelsAboveImagery,
        compareLayerIdsRef.current.length > 0
          ? compareLayerIdsRef.current
          : ['compare-raster-layer']
      );
      setCompareStyleEpoch((e) => e + 1);
    },
    [applyCompareRaster]
  );

  // Synchronized Secondary Comparison Map (Juxtapose Split-Screen)
  useEffect(() => {
    if (!swipeEnabled) {
      if (compareMapRef.current) {
        compareLoadedRef.current = false;
        prevCompareBasemapRef.current = null;
        compareMapRef.current.remove();
        compareMapRef.current = null;
      }
      return;
    }

    if (!compareContainerRef.current) return;
    const primary = mapRef.current;
    const initCenter = primary ? primary.getCenter() : viewTarget.center;
    const initZoom = primary ? primary.getZoom() : viewTarget.zoom;
    const initBasemap: EsriBasemapId =
      juxtaposeMode === 'esri-day-satellite' ? 'world-imagery' : basemap;
    prevCompareBasemapRef.current = initBasemap;

    const cmap = new maplibregl.Map({
      container: compareContainerRef.current,
      style: getMapStyleForBasemap(initBasemap),
      center: initCenter,
      zoom: initZoom,
      attributionControl: false,
    });
    cmap.on('error', handleMapError('compare map'));
    cmap.on('styledata', () => keepFootprintsBelowImagery(cmap));

    const compareDeckOverlay = new MapboxOverlay({ interleaved: true, layers: [] });
    cmap.addControl(compareDeckOverlay as unknown as maplibregl.IControl);
    compareDeckOverlayRef.current = compareDeckOverlay;

    setCompareMapTilesLoading(true);
    const onCompareDataLoading = () => setCompareMapTilesLoading(true);
    const onCompareIdle = () => setCompareMapTilesLoading(false);
    cmap.on('dataloading', onCompareDataLoading);
    cmap.on('idle', onCompareIdle);

    let synced = false;
    const onStyleReady = () => {
      if (synced) return;
      synced = true;
      syncCompareStyle(cmap);
    };

    if (cmap.isStyleLoaded()) {
      onStyleReady();
    } else {
      cmap.once('style.load', onStyleReady);
      cmap.once('load', onStyleReady);
    }

    cmap.on('move', () => {
      if (isSyncingRef.current || !mapRef.current) return;
      isSyncingRef.current = true;
      mapRef.current.jumpTo({
        center: cmap.getCenter(),
        zoom: cmap.getZoom(),
        bearing: cmap.getBearing(),
        pitch: cmap.getPitch(),
      });
      isSyncingRef.current = false;
    });

    cmap.on('click', (e) => {
      setCursorReadout(evaluatePixelAt(e.lngLat.lng, e.lngLat.lat));
    });

    compareMapRef.current = cmap;

    return () => {
      cmap.off('dataloading', onCompareDataLoading);
      cmap.off('idle', onCompareIdle);
      if (compareDeckOverlayRef.current) {
        try {
          cmap.removeControl(compareDeckOverlayRef.current as unknown as maplibregl.IControl);
        } catch {
          // Ignore if map already torn down
        }
        compareDeckOverlayRef.current.finalize();
        compareDeckOverlayRef.current = null;
      }
      setCompareMapTilesLoading(false);
      compareLoadedRef.current = false;
      prevCompareBasemapRef.current = null;
      cmap.remove();
      compareMapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swipeEnabled]);

  // Update Secondary Map Basemap when juxtaposeMode or basemap changes
  useEffect(() => {
    const cmap = compareMapRef.current;
    if (!swipeEnabled || !cmap) return;

    const targetBasemap: EsriBasemapId =
      juxtaposeMode === 'esri-day-satellite' ? 'world-imagery' : basemap;
    if (prevCompareBasemapRef.current === targetBasemap) return;

    const prev = prevCompareBasemapRef.current;
    prevCompareBasemapRef.current = targetBasemap;

    const involvesVector =
      Boolean(prev && ESRI_BASEMAPS[prev].vectorStyleUrl) ||
      Boolean(ESRI_BASEMAPS[targetBasemap].vectorStyleUrl);

    if (involvesVector || !compareLoadedRef.current) {
      compareLoadedRef.current = false;
      lastCompareSceneIdRef.current = null;
      compareDeckOverlayRef.current?.setProps({ layers: [] });
      let cancelled = false;
      const handleStyleLoad = () => {
        if (cancelled) return;
        syncCompareStyle(cmap);
      };
      cmap.once('style.load', handleStyleLoad);
      cmap.setStyle(getMapStyleForBasemap(targetBasemap), { diff: false });
      return () => {
        cancelled = true;
        cmap.off('style.load', handleStyleLoad);
      };
    }

    applyBasemapLayersToMap(
      cmap,
      targetBasemap,
      latestPropsRef.current.showLabelsOverlay,
      latestPropsRef.current.labelsAboveImagery
    );
  }, [swipeEnabled, juxtaposeMode, basemap, syncCompareStyle]);

  // Update Secondary Map's Rendered Scene Image
  useEffect(() => {
    const cmap = compareMapRef.current;
    if (!swipeEnabled || !cmap) return;

    if (compareLoadedRef.current || cmap.isStyleLoaded()) {
      compareLoadedRef.current = true;
      applyCompareRaster(cmap);
      return;
    }
    const handleReady = () => {
      compareLoadedRef.current = true;
      applyCompareRaster(cmap);
    };
    cmap.once('style.load', handleReady);
    return () => {
      cmap.off('style.load', handleReady);
    };
  }, [
    swipeEnabled,
    juxtaposeMode,
    compareScene,
    compareRendered,
    compareRenderedTiles,
    activeScene,
    footprintMode,
    fallbackCompareOpacity,
    upsampling,
    applyCompareRaster,
  ]);

  // Open deck.gl-raster MultiCOGSource(s) for Compare RHS scene or multi-tile Daytime Mosaic
  useEffect(() => {
    if (!compareGpuKey || compareTargetScenes.length === 0) {
      setGpuCompare(null);
      setGpuCompareReadyKey(null);
      setGpuCompareCompleteKey(null);
      setGpuCompareOpening(false);
      setGpuCompareTilesPending(false);
      return;
    }
    setGpuCompareOpening(true);
    setGpuCompareTilesPending(true);
    setGpuCompareCompleteKey(null);
    return openGpuSourcesProgressively(
      compareTargetScenes,
      compareBandSpec.bands,
      (sources) => setGpuCompare({ key: compareGpuKey, sources }),
      ({ opened, failed }) => {
        setGpuCompareOpening(false);
        if (opened === 0) {
          setGpuCompare(null);
          setGpuCompareReadyKey(null);
          setGpuCompareTilesPending(false);
        } else if (failed === 0) {
          setGpuCompareCompleteKey(compareGpuKey);
        }
      }
    );
  }, [compareGpuKey, compareTargetScenes, compareBandSpec.bands]);

  // Push 60 fps GPU MultiCOGLayer stack to Compare MapLibre MapboxOverlay
  useEffect(() => {
    const overlay = compareDeckOverlayRef.current;
    const cmap = compareMapRef.current;
    if (!overlay || !cmap || !compareLoadedRef.current) return;

    if (
      !swipeEnabled ||
      !compareGpuKey ||
      !gpuCompare ||
      gpuCompare.key !== compareGpuKey ||
      gpuCompare.sources.length === 0 ||
      effectiveCompareOpacity <= 0
    ) {
      overlay.setProps({ layers: [] });
      return;
    }

    const vectorBefore = labelsAboveImagery
      ? getVectorLabelInsertBeforeId(cmap)
      : undefined;
    const beforeId =
      labelsAboveImagery && cmap.getLayer('esri-ref-layer')
        ? 'esri-ref-layer'
        : vectorBefore;

    const cPresetMeta = VISUALIZATION_PRESETS[comparePreset];
    const [cMin, cMax] =
      isSentinel2Preset(comparePreset) || !compareRendered
        ? cPresetMeta.defaultRange
        : [compareRendered.stats.p2, compareRendered.stats.p98];

    const shaderProps = buildNightSightShaderProps({
      preset: comparePreset,
      colormap: cPresetMeta.defaultColormap,
      calibration: compareCalibration ?? calibration,
      minVal: cMin,
      maxVal: cMax,
      gamma: comparePreset === 'true-color' ? 1.25 : 1.0,
      thresholdMask: { enabled: false, minTempC: 35, highlightColor: '#22d3ee' },
      customMath,
    });

    const layers = [...gpuCompare.sources].reverse().flatMap<Layer>((entry, revIdx) => {
      const isTop = revIdx === gpuCompare.sources.length - 1;
      const onLoad = isTop
        ? () => {
            setGpuCompareTilesPending(false);
            setGpuCompareReadyKey((prev) =>
              prev === compareGpuKey ? prev : compareGpuKey
            );
          }
        : undefined;
      if (entry.nativeRgbSource) {
        return [
          createNativeRgbCogLayer({
            id: `nightsight-gpu-compare-${compareGpuKey}-${entry.scene.id}-native-rgb`,
            source: entry.nativeRgbSource,
            opacity: effectiveCompareOpacity,
            beforeId,
            onViewportLoad: onLoad,
          }),
        ];
      }
      if (!entry.source) return [];
      if (entry.bandSources && comparePreset === 's2-night-fusion' && entry.bandSources.green && entry.bandSources.swir22) {
        const baseProps = {
          ...buildNightSightShaderProps({
            preset: 's2-night-lights',
            colormap: 'grayscale',
            calibration: compareCalibration ?? calibration,
            minVal: 0.068,
            maxVal: 0.45,
            gamma: 1.0,
            thresholdMask: { enabled: false, minTempC: 35, highlightColor: '#22d3ee' },
            customMath,
          }),
          mode: 8,
        };
        const flareProps = buildNightSightShaderProps({
          preset: 's2-swir-flares',
          colormap: 'ember-glow',
          calibration: compareCalibration ?? calibration,
          minVal: 0.012,
          maxVal: 1.2,
          gamma: 1.0,
          thresholdMask: { enabled: false, minTempC: 35, highlightColor: '#22d3ee' },
          customMath,
        });
        return [
          createNightSightCogLayer({
            id: `nightsight-gpu-compare-${compareGpuKey}-${entry.scene.id}-base`,
            source: entry.bandSources.green,
            composite: { r: 'green' },
            shaderProps: baseProps,
            opacity: effectiveCompareOpacity,
            upsampling,
            beforeId,
          }),
          createNightSightCogLayer({
            id: `nightsight-gpu-compare-${compareGpuKey}-${entry.scene.id}-flares`,
            source: entry.bandSources.swir22,
            composite: { r: 'swir22' },
            shaderProps: flareProps,
            opacity: effectiveCompareOpacity,
            upsampling,
            beforeId,
            onViewportLoad: onLoad,
          }),
        ];
      }
      if (entry.bandSources && comparePreset === 's2-true-color-rgb' && entry.bandSources.red && entry.bandSources.green && entry.bandSources.blue) {
        const rProps = { ...shaderProps, mode: 11, minVal: 0.055, maxVal: 0.45 };
        const gProps = { ...shaderProps, mode: 12, minVal: 0.068, maxVal: 0.463 };
        const bProps = { ...shaderProps, mode: 13, minVal: 0.082, maxVal: 0.477 };
        return [
          createNightSightCogLayer({
            id: `nightsight-gpu-compare-${compareGpuKey}-${entry.scene.id}-r`,
            source: entry.bandSources.red,
            composite: { r: 'red' },
            shaderProps: rProps,
            opacity: effectiveCompareOpacity,
            upsampling,
            beforeId,
          }),
          createNightSightCogLayer({
            id: `nightsight-gpu-compare-${compareGpuKey}-${entry.scene.id}-g`,
            source: entry.bandSources.green,
            composite: { r: 'green' },
            shaderProps: gProps,
            opacity: effectiveCompareOpacity,
            upsampling,
            beforeId,
            additiveBlend: true,
          }),
          createNightSightCogLayer({
            id: `nightsight-gpu-compare-${compareGpuKey}-${entry.scene.id}-b`,
            source: entry.bandSources.blue,
            composite: { r: 'blue' },
            shaderProps: bProps,
            opacity: effectiveCompareOpacity,
            upsampling,
            beforeId,
            additiveBlend: true,
            onViewportLoad: onLoad,
          }),
        ];
      }
      if (entry.bandSources && comparePreset === 's2-swir-rgb' && entry.bandSources.swir22 && entry.bandSources.swir16 && entry.bandSources.nir08) {
        const rProps = { ...shaderProps, mode: 11, minVal: 0.012, maxVal: 1.4, invGamma: 0.7 };
        const gProps = { ...shaderProps, mode: 12, minVal: 0.025, maxVal: 1.8, invGamma: 0.74 };
        const bProps = { ...shaderProps, mode: 13, minVal: 0.052, maxVal: 0.65, invGamma: 0.85 };
        return [
          createNightSightCogLayer({
            id: `nightsight-gpu-compare-${compareGpuKey}-${entry.scene.id}-swir22`,
            source: entry.bandSources.swir22,
            composite: { r: 'swir22' },
            shaderProps: rProps,
            opacity: effectiveCompareOpacity,
            upsampling,
            beforeId,
          }),
          createNightSightCogLayer({
            id: `nightsight-gpu-compare-${compareGpuKey}-${entry.scene.id}-swir16`,
            source: entry.bandSources.swir16,
            composite: { r: 'swir16' },
            shaderProps: gProps,
            opacity: effectiveCompareOpacity,
            upsampling,
            beforeId,
            additiveBlend: true,
          }),
          createNightSightCogLayer({
            id: `nightsight-gpu-compare-${compareGpuKey}-${entry.scene.id}-nir08`,
            source: entry.bandSources.nir08,
            composite: { r: 'nir08' },
            shaderProps: bProps,
            opacity: effectiveCompareOpacity,
            upsampling,
            beforeId,
            additiveBlend: true,
            onViewportLoad: onLoad,
          }),
        ];
      }
      return [
        createNightSightCogLayer({
          id: `nightsight-gpu-compare-${compareGpuKey}-${entry.scene.id}`,
          source: entry.source,
          composite: compareBandSpec.composite,
          shaderProps,
          opacity: effectiveCompareOpacity,
          upsampling,
          beforeId,
          onViewportLoad: onLoad,
        }),
      ];
    });
    overlay.setProps({ layers });
  }, [
    swipeEnabled,
    compareGpuKey,
    gpuCompare,
    compareBandSpec.composite,
    comparePreset,
    compareCalibration,
    compareRendered,
    calibration,
    customMath,
    effectiveCompareOpacity,
    upsampling,
    labelsAboveImagery,
    showLabelsOverlay,
    compareStyleEpoch,
  ]);

  // Swipe Divider Drag Handling (mouse + touch pointer events)
  useEffect(() => {
    if (!draggingSwipe) return;
    const onMove = (e: PointerEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      onChangeSwipePct(Math.max(4, Math.min(96, pct)));
    };
    const onUp = () => setDraggingSwipe(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [draggingSwipe, onChangeSwipePct]);

  // AOI Rectangle Drag Handler overlay (mouse + touch pointer events)
  const handleAoiPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingAoi) return;
    if (e.currentTarget.setPointerCapture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setTempDrawRect({ x0: x, y0: y, x1: x, y1: y });
  };

  const handleAoiPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingAoi || !tempDrawRect) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTempDrawRect({
      ...tempDrawRect,
      x1: e.clientX - rect.left,
      y1: e.clientY - rect.top,
    });
  };

  const handleAoiPointerUp = () => {
    if (!drawingAoi || !tempDrawRect || !mapRef.current) {
      setTempDrawRect(null);
      return;
    }
    const minX = Math.min(tempDrawRect.x0, tempDrawRect.x1);
    const maxX = Math.max(tempDrawRect.x0, tempDrawRect.x1);
    const minY = Math.min(tempDrawRect.y0, tempDrawRect.y1);
    const maxY = Math.max(tempDrawRect.y0, tempDrawRect.y1);
    setTempDrawRect(null);

    if (maxX - minX < 10 || maxY - minY < 10) return;

    const sw = mapRef.current.unproject([minX, maxY]);
    const ne = mapRef.current.unproject([maxX, minY]);
    onFinishDrawAoi([sw.lng, sw.lat, ne.lng, ne.lat]);
  };

  const triggerSearchHere = () => {
    const map = mapRef.current;
    if (!map) return;
    const c = map.getCenter();
    if (c.lng < -180 || c.lng > 180) {
      map.setCenter([normalizeLng(c.lng), c.lat]);
    }
    const b = map.getBounds();
    onSearchHere(
      normalizeBbox([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()])
    );
  };

  const triggerZoomToScene = () => {
    const map = mapRef.current;
    if (!map || !activeScene) return;
    const [w, s, e, n] = activeScene.bbox;
    map.fitBounds(
      [
        [w, s],
        [e, n],
      ],
      { padding: 50, duration: 800 }
    );
  };

  const presetMeta = VISUALIZATION_PRESETS[preset];
  const comparePresetMeta = VISUALIZATION_PRESETS[comparePreset];
  const leftIsCustomCog = isCustomCogScene(activeScene);
  const leftIsS2 = isSentinel2Scene(activeScene);
  const rightIsS2 = isSentinel2Scene(compareScene);

  const activeSensorTag = leftIsCustomCog
    ? `CUSTOM COG${activeScene?.properties.customCogDtype ? ` (${activeScene.properties.customCogDtype})` : ''}`
    : leftIsS2
      ? 'SENTINEL-2A (10–20m)'
      : activeScene?.properties.platform === 'LANDSAT_9'
        ? 'LANDSAT 9 (30m/100m)'
        : 'LANDSAT 8 (30m/100m)';

  const leftCurtainLabel = leftIsCustomCog
    ? `${activeSensorTag} — ${activeScene?.properties.title ?? presetMeta.shortLabel}`
    : `${activeSensorTag} — ${presetMeta.shortLabel}`;

  const rightCurtainLabel = (() => {
    if (juxtaposeMode === 'esri-day-satellite') return 'DAY — Esri World Imagery';
    if (juxtaposeMode === 'dual-night-spectral') {
      return `${leftIsS2 ? 'SENTINEL-2A' : 'NIGHT'} — ${comparePresetMeta.shortLabel}`;
    }
    if (juxtaposeMode === 'cross-sensor-night' || rightIsS2) {
      if (compareLoading) return 'SENTINEL-2A (10–20m) — Streaming COGs…';
      return `SENTINEL-2A (10–20m) — ${comparePresetMeta.shortLabel}`;
    }
    const isCompareNight =
      compareScene !== null &&
      (compareScene.properties['view:sun_elevation'] ?? 0) < 0;
    const periodPrefix = isCompareNight ? 'NIGHT' : 'DAY';
    if (findingDaytime) return 'DAY — Matching Nearest L8/9…';
    if (compareLoading) return `${periodPrefix} — Streaming COGs…`;
    if (
      !isCompareNight &&
      compareCompositeInfo &&
      compareCompositeInfo.tiles.length > 1 &&
      compareRenderedTiles.length > 1
    ) {
      const dates = compareRenderedTiles
        .map((t) => t.scene.properties.datetime.slice(0, 10))
        .sort();
      const d0 = dates[0];
      const d1 = dates[dates.length - 1];
      const span =
        d0 === d1
          ? d0
          : d0.slice(0, 5) === d1.slice(0, 5)
            ? `${d0}..${d1.slice(5)}`
            : `${d0}..${d1}`;
      return `DAY — ${compareRenderedTiles.length}-Tile Mosaic (${span})`;
    }
    return compareScene
      ? `${periodPrefix} — ${compareScene.properties.datetime.slice(0, 10)}`
      : 'DAY — Nearest L8/9 Pass';
  })();

  return (
    <div className="relative flex-1 h-full overflow-hidden bg-[#0a0d12]">
      {/* Top progress bars (one per side in split compare) */}
      <div
        role="progressbar"
        aria-label={isSplitCompare ? 'Loading left comparison imagery' : 'Loading map imagery'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(lhsBar.progress)}
        aria-busy={isSplitCompare ? lhsLoading : lhsLoading || rhsLoading}
        style={{ width: isSplitCompare ? `${swipePct}%` : '100%' }}
        className={`absolute top-0 left-0 h-[5px] z-50 pointer-events-none overflow-hidden transition-opacity duration-300 ${
          lhsBar.visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          className="h-full bg-[#e59a24] transition-[width] duration-200 ease-out"
          style={{ width: `${lhsBar.progress}%` }}
        />
      </div>
      {isSplitCompare && (
        <div
          role="progressbar"
          aria-label="Loading right comparison imagery"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(rhsBar.progress)}
          aria-busy={rhsLoading}
          style={{ left: `${swipePct}%`, width: `${100 - swipePct}%` }}
          className={`absolute top-0 h-[5px] z-50 pointer-events-none overflow-hidden transition-opacity duration-300 ${
            rhsBar.visible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            className="h-full bg-[#7ea8be] transition-[width] duration-200 ease-out"
            style={{ width: `${rhsBar.progress}%` }}
          />
        </div>
      )}

      {/* Primary Map Container */}
      <div
        ref={containerRef}
        className={`w-full h-full ${pinMode || measureMode ? 'cursor-crosshair' : ''}`}
      />

      {/* Active Distance / Area Measurement Bar */}
      {(measureMode || measurePoints.length > 0) && (() => {
        const { distanceKm, areaKm2 } = computeMeasureStats(measurePoints);
        const distStr =
          distanceKm >= 1
            ? `${distanceKm.toFixed(2)} km`
            : `${Math.round(distanceKm * 1000)} m`;
        return (
          <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 bg-[#11161d] border border-[#e59a24] rounded-[2px] px-3 h-[36px] shadow-[0_1px_6px_rgba(0,0,0,0.6)] flex items-center gap-2.5 text-[11.5px] max-w-[92vw]">
            <Ruler className="w-3.5 h-3.5 text-[#e59a24] shrink-0" />
            {measurePoints.length < 2 ? (
              <span className="text-[#c5d0de] truncate">
                {measurePoints.length === 0
                  ? 'Click map to start measuring'
                  : 'Click next point'}
              </span>
            ) : (
              <span className="font-mono text-[#eef2f6] whitespace-nowrap">
                {distStr}
                {areaKm2 !== null && (
                  <span className="text-[#9aa7b8] ml-2">
                    Area {areaKm2 >= 1 ? `${areaKm2.toFixed(2)} km²` : `${(areaKm2 * 1e6).toFixed(0)} m²`}
                  </span>
                )}
              </span>
            )}
            {measurePoints.length > 0 && (
              <button
                type="button"
                onClick={() => setMeasurePoints((prev) => prev.slice(0, -1))}
                className="text-[11px] text-[#9aa7b8] hover:text-[#eef2f6] cursor-pointer"
              >
                Undo
              </button>
            )}
            {measurePoints.length > 0 && (
              <button
                type="button"
                onClick={() => setMeasurePoints([])}
                className="text-[11px] text-[#d9534f] hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMeasureMode(false);
                setMeasurePoints([]);
              }}
              className="text-[#8c9aad] hover:text-[#eef2f6] cursor-pointer"
              aria-label="Exit measure tool"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })()}

      {/* Sensor pill for single-scene view */}
      {activeScene && !swipeEnabled && !measureMode && measurePoints.length === 0 && (
        <div
          className={`absolute top-14 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-2.5 py-1 rounded-[2px] bg-[#11161d]/95 border text-[10.5px] font-medium shadow-[0_1px_6px_rgba(0,0,0,0.55)] flex items-center gap-2 max-w-[88vw] whitespace-nowrap ${
            leftIsS2
              ? 'border-[#2dd4bf]/60 text-[#2dd4bf]'
              : 'border-[#e59a24]/50 text-[#eef2f6]'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              leftIsS2 ? 'bg-[#2dd4bf]' : 'bg-[#e59a24]'
            }`}
          />
          <span className="font-mono font-semibold tracking-tight shrink-0">
            {activeSensorTag}
          </span>
          <span className="text-[#667589] shrink-0">·</span>
          <span className="text-[#d6dce6] truncate">{presetMeta.shortLabel}</span>
          <span className="hidden sm:inline font-mono text-[10px] text-[#8c9aad] shrink-0">
            {activeScene.properties.datetime.slice(0, 10)}
          </span>
        </div>
      )}

      {/* Secondary Synchronized Map for Compare (Split or Opacity) */}
      {swipeEnabled && (
        <>
          <div
            className="absolute inset-0 z-[5] pointer-events-none"
            style={
              compareMode === 'split'
                ? { clipPath: `inset(0 0 0 ${swipePct}%)` }
                : { opacity: compareOpacity }
            }
          >
            <div ref={compareContainerRef} className="w-full h-full pointer-events-auto" />
          </div>

          {/* Split curtain handle and labels */}
          {compareMode === 'split' ? (
            <>
              <div className="md:hidden absolute top-14 left-2.5 right-14 z-20 pointer-events-none flex items-center justify-between gap-1.5">
                <div
                  className={`px-2 py-1 rounded-[2px] bg-[#11161d] border text-[10px] font-medium truncate shadow-[0_1px_4px_rgba(0,0,0,0.45)] ${
                    leftIsS2
                      ? 'border-[#2dd4bf]/60 text-[#2dd4bf]'
                      : 'border-[#e59a24]/50 text-[#eef2f6]'
                  }`}
                >
                  ◀ {leftCurtainLabel}
                </div>
                <div
                  className={`px-2 py-1 rounded-[2px] bg-[#11161d] border text-[10px] font-medium truncate shadow-[0_1px_4px_rgba(0,0,0,0.45)] ${
                    rightIsS2
                      ? 'border-[#2dd4bf]/60 text-[#2dd4bf]'
                      : 'border-[#2b3646] text-[#d6dce6]'
                  }`}
                >
                  {rightCurtainLabel} ▶
                </div>
              </div>
              <div
                className="absolute top-0 bottom-0 z-25 w-12 md:w-7 -translate-x-1/2 cursor-ew-resize flex items-center justify-center group touch-none"
                style={{ left: `${swipePct}%` }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (autoSweep) onToggleAutoSweep();
                  setDraggingSwipe(true);
                }}
              >
                <div className="w-[2px] h-full bg-[#e59a24]" />

                <div
                  className={`hidden sm:block absolute top-14 right-[calc(50%+10px)] pointer-events-none px-2 py-1 rounded-[2px] bg-[#11161d] border text-[10.5px] font-medium whitespace-nowrap max-w-[270px] truncate shadow-[0_1px_4px_rgba(0,0,0,0.45)] ${
                    leftIsS2
                      ? 'border-[#2dd4bf]/60 text-[#2dd4bf]'
                      : 'border-[#e59a24]/50 text-[#eef2f6]'
                  }`}
                >
                  ◀ {leftCurtainLabel}
                </div>

                <div
                  className={`hidden sm:block absolute top-14 left-[calc(50%+10px)] pointer-events-none px-2 py-1 rounded-[2px] bg-[#11161d] border text-[10.5px] font-medium whitespace-nowrap max-w-[270px] truncate shadow-[0_1px_4px_rgba(0,0,0,0.45)] ${
                    rightIsS2
                      ? 'border-[#2dd4bf]/60 text-[#2dd4bf]'
                      : 'border-[#2b3646] text-[#d6dce6]'
                  }`}
                >
                  {rightCurtainLabel} ▶
                </div>

                <div className="absolute top-1/2 -translate-y-1/2 w-8 h-10 md:w-7 md:h-9 rounded-[2px] bg-[#11161d] border border-[#e59a24] flex items-center justify-center shadow-[0_1px_6px_rgba(0,0,0,0.6)] text-[#e59a24] group-hover:bg-[#18202b] transition-colors">
                  <GripVertical className="w-4 h-4" />
                </div>
              </div>
            </>
          ) : (
            <div className="absolute top-14 left-1/2 -translate-x-1/2 z-25 pointer-events-none px-3 py-1 rounded-[2px] bg-[#11161d] border border-[#2b3646] text-[11px] font-medium text-[#eef2f6] shadow-[0_1px_4px_rgba(0,0,0,0.45)] flex items-center gap-2 max-w-[92vw] truncate">
              <span className="truncate">{presetMeta.shortLabel}</span>
              <span className="text-[#667589] shrink-0">↔</span>
              <span className="text-[#c5d0de] truncate">{rightCurtainLabel}</span>
              <span className="font-mono text-[#e59a24] shrink-0">
                {Math.round(compareOpacity * 100)}%
              </span>
            </div>
          )}
        </>
      )}

      {/* AOI Drag Drawing Overlay */}
      {drawingAoi && (
        <div
          className="absolute inset-0 z-30 cursor-crosshair bg-[#e59a24]/5 touch-none"
          onPointerDown={handleAoiPointerDown}
          onPointerMove={handleAoiPointerMove}
          onPointerUp={handleAoiPointerUp}
          onPointerCancel={handleAoiPointerUp}
        >
          <div className="absolute top-14 sm:top-4 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-[2px] bg-[#e59a24] text-[#0a0d12] text-xs font-semibold shadow-lg flex items-center gap-2 max-w-[92vw] pointer-events-none">
            <span className="sm:hidden truncate">Drag to draw AOI</span>
            <span className="hidden sm:inline">
              Drag a rectangle to define Area of Interest (AOI)
            </span>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setTempDrawRect(null);
                onCancelDrawAoi?.();
              }}
              className="pointer-events-auto px-2 py-0.5 rounded-[2px] bg-[#0a0d12] text-[#e59a24] text-[11px] font-semibold hover:bg-[#18202b] cursor-pointer shrink-0"
            >
              Cancel
            </button>
          </div>
          {tempDrawRect && (
            <div
              className="absolute border-2 border-[#e59a24] bg-[#e59a24]/15 pointer-events-none"
              style={{
                left: Math.min(tempDrawRect.x0, tempDrawRect.x1),
                top: Math.min(tempDrawRect.y0, tempDrawRect.y1),
                width: Math.abs(tempDrawRect.x1 - tempDrawRect.x0),
                height: Math.abs(tempDrawRect.y1 - tempDrawRect.y0),
              }}
            />
          )}
        </div>
      )}

      {/* Top-right bar: Go to Place, Layers, tutorial, tool rail */}
      <div
        ref={layersPopoverRef}
        className="absolute top-2.5 right-2.5 z-25 flex flex-col items-end gap-2"
      >
        <div className="flex items-center gap-1.5">
          {/* Desktop Go to Place search */}
          <div ref={placeBoxRef} className="hidden sm:block relative">
            <form
              onSubmit={handlePlaceSubmit}
              className="flex items-center gap-2 bg-[#11161d] border border-[#283240] focus-within:border-[#e59a24] rounded-[2px] px-2.5 h-[36px] shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors"
            >
              <Search className="w-3.5 h-3.5 text-[#8c9aad] shrink-0" />
              <input
                type="text"
                value={placeQuery}
                onChange={(e) => {
                  setPlaceQuery(e.target.value);
                  if (!e.target.value.trim()) {
                    setPlaceResults([]);
                    setPlaceError(null);
                  }
                }}
                placeholder="Go to Place"
                aria-label="Go to Place"
                className="w-36 lg:w-44 focus:w-52 transition-all bg-transparent text-[12px] text-[#eef2f6] placeholder:text-[#667589] focus:outline-none"
              />
              {placeQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setPlaceQuery('');
                    setPlaceResults([]);
                    setPlaceError(null);
                  }}
                  aria-label="Clear Go to Place"
                  className="text-[#667589] hover:text-[#eef2f6] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              {placeSearching && (
                <span className="text-[10.5px] font-mono text-[#e59a24]">…</span>
              )}
            </form>

            {(placeResults.length > 0 || placeError) && (
              <div className="absolute right-0 mt-1 w-64 max-h-56 overflow-y-auto bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-xl divide-y divide-[#1c2430] z-30">
                {placeError && (
                  <div className="px-3 py-2 text-[11.5px] text-[#d9534f]">{placeError}</div>
                )}
                {placeResults.map((hit, idx) => (
                  <button
                    key={`${hit.lat}-${hit.lng}-${idx}`}
                    type="button"
                    onClick={() => {
                      onJumpToLocation(hit);
                      setPlaceQuery(hit.displayName.split(',')[0]);
                      setPlaceResults([]);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-[#1c2430] transition-colors cursor-pointer"
                  >
                    <div className="text-[12px] font-medium text-[#eef2f6] truncate">
                      {hit.displayName}
                    </div>
                    <div className="text-[10px] font-mono text-[#8c9aad]">
                      {hit.lat.toFixed(3)}°, {hit.lng.toFixed(3)}°
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Mobile Go to Place Square Button */}
          <button
            type="button"
            onClick={() => {
              setPlaceOpen((v) => !v);
              setLayersOpen(false);
              setOpenToolGroup(null);
            }}
            aria-label="Go to Place"
            title="Go to Place"
            className={`sm:hidden h-[36px] w-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer shrink-0 ${
              placeOpen
                ? 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12]'
                : 'bg-[#11161d] border-[#283240] text-[#d6dce6] hover:bg-[#1f2937]'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Layers button */}
          <button
            type="button"
            onClick={() => {
              setLayersOpen((v) => !v);
              setPlaceOpen(false);
              setOpenToolGroup(null);
            }}
            aria-label="Layers"
            title="Map Layers, Basemap & WMS/WMTS"
            className={`group relative h-[36px] w-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer shrink-0 ${
              layersOpen
                ? 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12]'
                : 'bg-[#11161d] border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6]'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute top-[calc(100%+6px)] right-0 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
              Map Layers &amp; Basemap
            </span>
          </button>

          {/* Tutorial button */}
          <button
            type="button"
            onClick={onOpenTutorial}
            aria-label="Tutorial & Guide"
            title="Tutorial & Guide"
            className="group relative h-[36px] w-[36px] flex items-center justify-center rounded-[2px] bg-[#11161d] border border-[#283240] hover:bg-[#1f2937] hover:border-[#364457] text-[#d6dce6] hover:text-[#eef2f6] shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer shrink-0"
          >
            <Info className="w-4 h-4" />
            <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute top-[calc(100%+6px)] right-0 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
              Tutorial &amp; Guide
            </span>
          </button>
        </div>

        {/* Mobile Go to Place Expandable Popover */}
        {placeOpen && (
          <div className="sm:hidden w-[min(calc(100vw-1.25rem),20rem)] bg-[#11161d] border border-[#2b3646] rounded-[2px] p-2.5 shadow-xl space-y-2 text-xs">
            <form onSubmit={handlePlaceSubmit} className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-[#8c9aad] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={placeQuery}
                  onChange={(e) => setPlaceQuery(e.target.value)}
                  placeholder="Go to Place or lat, lon…"
                  autoFocus
                  className="w-full bg-[#0a0d12] border border-[#283240] rounded-[2px] pl-7 pr-2 py-1.5 text-[#eef2f6] placeholder:text-[#667589] focus:outline-none focus:border-[#e59a24]"
                />
              </div>
              <button
                type="submit"
                disabled={placeSearching}
                className="px-3 py-1.5 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] disabled:opacity-50 text-xs font-semibold text-[#0a0d12] cursor-pointer shrink-0"
              >
                {placeSearching ? '…' : 'Go'}
              </button>
            </form>
            {placeError && <p className="text-[11px] text-[#d9534f]">{placeError}</p>}
            {placeResults.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-[2px] border border-[#252f3d] bg-[#0c1016] divide-y divide-[#1c2430]">
                {placeResults.map((hit, idx) => (
                  <button
                    key={`${hit.lat}-${hit.lng}-mob-${idx}`}
                    type="button"
                    onClick={() => {
                      onJumpToLocation(hit);
                      setPlaceQuery(hit.displayName.split(',')[0]);
                      setPlaceResults([]);
                      setPlaceOpen(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 hover:bg-[#1c2430] transition-colors cursor-pointer"
                  >
                    <div className="text-[11.5px] font-medium text-[#eef2f6] truncate">
                      {hit.displayName}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Layers popover */}
        {layersOpen && (
          <div className="w-[min(calc(100vw-1.25rem),20rem)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl divide-y divide-[#252f3d] text-xs">
            <div className="px-3.5 py-2.5 bg-[#0c1016] flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#d6dce6]">
                Map Layers &amp; Basemap
              </span>
              <button
                type="button"
                onMouseDown={() => setPeekingBasemap(true)}
                onMouseUp={() => setPeekingBasemap(false)}
                onMouseLeave={() => setPeekingBasemap(false)}
                onTouchStart={() => setPeekingBasemap(true)}
                onTouchEnd={() => setPeekingBasemap(false)}
                onTouchCancel={() => setPeekingBasemap(false)}
                title="Press and hold (or hold Spacebar) to peek at basemap"
                className={`px-2 py-0.5 rounded-[2px] border text-[10.5px] font-mono transition-colors cursor-pointer select-none ${
                  peekingBasemap
                    ? 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12] font-semibold'
                    : 'bg-[#18202b] border-[#283240] text-[#9aa7b8] hover:text-[#eef2f6]'
                }`}
              >
                Hold: Peek
              </button>
            </div>

            {/* Active Overlays (flattened rows) */}
            <div className="p-3.5 space-y-3">
              {/* Nighttime Imagery Layer */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 font-medium text-[#eef2f6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showImageryLayer}
                      onChange={onToggleImageryLayer}
                      className={leftIsS2 ? 'accent-[#2dd4bf] cursor-pointer' : 'accent-[#e59a24] cursor-pointer'}
                    />
                    <span>
                      {leftIsS2 ? 'Sentinel-2A Nighttime Layer' : 'Landsat Nighttime Layer'}
                      {swipeEnabled ? ' (Left)' : ''}
                    </span>
                  </label>
                  <span className="font-mono text-[10.5px] text-[#e59a24]">
                    {showImageryLayer ? `${Math.round(opacity * 100)}%` : 'OFF'}
                  </span>
                </div>
                <div className="flex items-center gap-2 pl-5">
                  <span className="text-[10.5px] text-[#8c9aad]">Opacity</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={opacity}
                    disabled={!showImageryLayer}
                    onChange={(e) => onChangeOpacity(Number(e.target.value))}
                    className="flex-1 accent-[#e59a24] cursor-pointer disabled:opacity-40"
                  />
                </div>
              </div>

              {/* RHS Comparison Imagery Layer (Split / Opacity Compare) */}
              {swipeEnabled && juxtaposeMode !== 'esri-day-satellite' && (
                <div className="pt-2.5 border-t border-[#1c2430] space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 font-medium text-[#eef2f6] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showCompareImageryLayer}
                        onChange={() => setShowCompareImageryLayer((v) => !v)}
                        className={rightIsS2 ? 'accent-[#2dd4bf] cursor-pointer' : 'accent-[#e59a24] cursor-pointer'}
                      />
                      <span>
                        {rightIsS2
                          ? 'Sentinel-2A Layer (Right)'
                          : 'Comparison Layer (Right)'}
                      </span>
                    </label>
                    <span
                      className={`font-mono text-[10.5px] ${
                        rightIsS2 ? 'text-[#2dd4bf]' : 'text-[#e59a24]'
                      }`}
                    >
                      {showCompareImageryLayer
                        ? `${Math.round(compareRasterOpacity * 100)}%`
                        : 'OFF'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 pl-5">
                    <span className="text-[10.5px] text-[#8c9aad]">Opacity</span>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={compareRasterOpacity}
                      disabled={!showCompareImageryLayer}
                      onChange={(e) => setCompareRasterOpacity(Number(e.target.value))}
                      className={`flex-1 cursor-pointer disabled:opacity-40 ${
                        rightIsS2 ? 'accent-[#2dd4bf]' : 'accent-[#e59a24]'
                      }`}
                    />
                  </div>
                </div>
              )}

              {/* Place Labels & Borders */}
              <div className="pt-2.5 border-t border-[#1c2430] space-y-1.5">
                <label className="flex items-center gap-2 font-medium text-[#eef2f6] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showLabelsOverlay}
                    onChange={onToggleLabelsOverlay}
                    className="accent-[#e59a24] cursor-pointer"
                  />
                  <span>Place Labels &amp; Borders</span>
                </label>
                {ESRI_BASEMAPS[basemap].referenceTileUrl || ESRI_BASEMAPS[basemap].vectorStyleUrl ? (
                  <label className="flex items-center justify-between pl-5 text-[11px] text-[#9aa7b8] cursor-pointer">
                    <span>Render labels above imagery</span>
                    <input
                      type="checkbox"
                      checked={labelsAboveImagery}
                      disabled={!showLabelsOverlay}
                      onChange={onToggleLabelsAboveImagery}
                      className="accent-[#e59a24] cursor-pointer disabled:opacity-40"
                    />
                  </label>
                ) : (
                  <p className="pl-5 text-[10.5px] text-[#667589]">
                    Labels built into {ESRI_BASEMAPS[basemap].shortName} base tiles
                  </p>
                )}
              </div>

              {/* Scene Footprints */}
              <div className="pt-2.5 border-t border-[#1c2430] space-y-1.5">
                <div className="text-[11px] font-medium text-[#9aa7b8]">Scene Outlines</div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'active-only', label: 'Active' },
                      { id: 'all', label: `All (${results.length})` },
                      { id: 'none', label: 'Hidden' },
                    ] as { id: FootprintDisplayMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeFootprintMode(opt.id)}
                      className={`py-1 px-1.5 rounded-[2px] text-[11px] font-medium border transition-colors cursor-pointer ${
                        footprintMode === opt.id
                          ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                          : 'bg-[#0c1016] border-[#252f3d] text-[#9aa7b8] hover:text-[#eef2f6]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Basemap 3-Column Selector */}
            <div className="p-3.5 space-y-2">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                Basemap
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {Object.values(ESRI_BASEMAPS).map((bm) => {
                  const selected = bm.id === basemap;
                  return (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() => onSelectBasemap(bm.id)}
                      className={`flex flex-col items-start gap-1.5 p-2 rounded-[2px] border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#18202b] border-[#e59a24] text-[#eef2f6]'
                          : 'bg-[#0c1016] border-[#252f3d] hover:border-[#364457] text-[#9aa7b8]'
                      }`}
                    >
                      <span
                        className={`w-full h-3 rounded-[1px] bg-gradient-to-br border border-white/15 ${
                          BASEMAP_SWATCHES[bm.id]
                        }`}
                      />
                      <span className="text-[10.5px] font-medium leading-tight">{bm.shortName}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* External overlays: WMS / WMTS / XYZ */}
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                  WMS / WMTS Overlays
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setWmsOpen((v) => !v);
                    setWmsError(null);
                  }}
                  className="text-[11px] font-medium text-[#e59a24] hover:text-[#f0a830] cursor-pointer"
                >
                  {wmsOpen ? 'Cancel' : '+ Add Layer'}
                </button>
              </div>

              {wmsOpen && (
                <form
                  onSubmit={handleAddWmsSubmit}
                  className="space-y-2 p-2.5 bg-[#0c1016] border border-[#252f3d] rounded-[2px]"
                >
                  {/* 1-Click Overlay Presets */}
                  <div className="space-y-1">
                    <div className="text-[9.5px] font-semibold uppercase tracking-wider text-[#667589]">
                      Quick Presets
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onAddCustomOverlay?.({
                            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                            name: 'Google Terrain',
                            type: 'wmts',
                            url: 'https://mt0.google.com/vt/lyrs=p&hl=en&x={x}&y={y}&z={z}',
                            visible: true,
                            opacity: 0.75,
                          });
                          setWmsOpen(false);
                          setWmsError(null);
                        }}
                        title="Add Google Maps Terrain XYZ overlay (1-click)"
                        className="px-1.5 py-0.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#283240] hover:border-[#e59a24] text-[10px] text-[#d6dce6] cursor-pointer"
                      >
                        + Google Terrain
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onAddCustomOverlay?.({
                            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                            name: 'Google Hybrid',
                            type: 'wmts',
                            url: 'https://mt0.google.com/vt/lyrs=y&hl=en&x={x}&y={y}&z={z}',
                            visible: true,
                            opacity: 0.75,
                          });
                          setWmsOpen(false);
                          setWmsError(null);
                        }}
                        title="Add Google Maps Hybrid Satellite + Labels XYZ overlay (1-click)"
                        className="px-1.5 py-0.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#283240] hover:border-[#e59a24] text-[10px] text-[#d6dce6] cursor-pointer"
                      >
                        + Google Hybrid
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setWmsType('wms');
                          setWmsName('NASA FIRMS VIIRS 24h');
                          setWmsUrl(
                            'https://firms.modaps.eosdis.nasa.gov/mapserver/wms/fires/<MAP_KEY>/'
                          );
                          setWmsLayers('fires_viirs_snpp_24');
                          setWmsVersion('1.3.0');
                          setWmsError(
                            'Replace <MAP_KEY> with your free NASA FIRMS MAP_KEY, then click Add Overlay.'
                          );
                        }}
                        title="Pre-fill NASA FIRMS VIIRS 24h Active Fire WMS (requires free MAP_KEY)"
                        className="px-1.5 py-0.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#283240] hover:border-[#e59a24] text-[10px] text-[#e59a24] cursor-pointer"
                      >
                        + NASA FIRMS 24h
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 border border-[#252f3d] bg-[#11161d] text-[11px] font-medium">
                    <button
                      type="button"
                      onClick={() => setWmsType('wms')}
                      className={`py-1 transition-colors cursor-pointer ${
                        wmsType === 'wms'
                          ? 'bg-[#e59a24]/15 text-[#e59a24] border-b border-[#e59a24]'
                          : 'text-[#8c9aad] hover:text-[#eef2f6]'
                      }`}
                    >
                      WMS
                    </button>
                    <button
                      type="button"
                      onClick={() => setWmsType('wmts')}
                      className={`py-1 transition-colors cursor-pointer ${
                        wmsType === 'wmts'
                          ? 'bg-[#e59a24]/15 text-[#e59a24] border-b border-[#e59a24]'
                          : 'text-[#8c9aad] hover:text-[#eef2f6]'
                      }`}
                    >
                      WMTS / XYZ
                    </button>
                  </div>

                  <input
                    type="text"
                    value={wmsName}
                    onChange={(e) => setWmsName(e.target.value)}
                    placeholder="Layer label (optional)"
                    className="w-full bg-[#11161d] border border-[#283240] rounded-[2px] px-2 py-1 text-[11px] text-[#eef2f6] placeholder:text-[#667589] focus:outline-none focus:border-[#e59a24]"
                  />

                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={wmsUrl}
                      onChange={(e) => {
                        const next = e.target.value;
                        setWmsUrl(next);
                        if (wmsType === 'wms' && XYZ_PLACEHOLDER_RE.test(next)) {
                          setWmsType('wmts');
                        }
                      }}
                      placeholder={
                        wmsType === 'wms'
                          ? 'https://…/wms'
                          : 'https://…/{z}/{x}/{y}.png'
                      }
                      className="flex-1 min-w-0 bg-[#11161d] border border-[#283240] rounded-[2px] px-2 py-1 text-[11px] font-mono text-[#eef2f6] placeholder:text-[#667589] focus:outline-none focus:border-[#e59a24]"
                    />
                    {wmsType === 'wms' && (
                      <button
                        type="button"
                        onClick={() => void handleFetchWmsCapabilities()}
                        disabled={wmsCapsLoading || !wmsUrl.trim()}
                        title="Query WMS GetCapabilities for layer names"
                        className="px-2 py-1 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#2b3646] text-[10.5px] font-medium text-[#d6dce6] disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        {wmsCapsLoading ? '…' : 'Fetch'}
                      </button>
                    )}
                  </div>

                  {wmsType === 'wms' && (
                    <div className="space-y-1.5">
                      {wmsCapsLayers.length > 0 ? (
                        <select
                          value={wmsLayers}
                          onChange={(e) => setWmsLayers(e.target.value)}
                          className="w-full bg-[#11161d] border border-[#283240] rounded-[2px] px-2 py-1 text-[11px] font-mono text-[#eef2f6] focus:outline-none focus:border-[#e59a24]"
                        >
                          {wmsCapsLayers.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={wmsLayers}
                          onChange={(e) => setWmsLayers(e.target.value)}
                          placeholder="WMS LAYERS name (e.g. MODIS_Terra_Thermal)"
                          className="w-full bg-[#11161d] border border-[#283240] rounded-[2px] px-2 py-1 text-[11px] font-mono text-[#eef2f6] placeholder:text-[#667589] focus:outline-none focus:border-[#e59a24]"
                        />
                      )}
                      <div className="flex items-center justify-between text-[10.5px] text-[#8c9aad]">
                        <span>WMS Version</span>
                        <select
                          value={wmsVersion}
                          onChange={(e) => setWmsVersion(e.target.value as '1.3.0' | '1.1.1')}
                          className="bg-[#11161d] border border-[#283240] rounded-[2px] px-1.5 py-0.5 text-[10.5px] font-mono text-[#eef2f6]"
                        >
                          <option value="1.3.0">1.3.0 (CRS)</option>
                          <option value="1.1.1">1.1.1 (SRS)</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {wmsError && (
                    <p className="text-[10.5px] text-[#d9534f] leading-snug">{wmsError}</p>
                  )}

                  <button
                    type="submit"
                    className="w-full py-1.5 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] text-[11.5px] font-semibold text-[#0a0d12] cursor-pointer"
                  >
                    Add Overlay to Map
                  </button>
                </form>
              )}

              {customOverlays.length === 0 && !wmsOpen ? (
                <p className="text-[11px] text-[#667589]">
                  Add external OGC WMS or WMTS/XYZ tile services.
                </p>
              ) : (
                <div className="space-y-2">
                  {customOverlays.map((ov) => (
                    <div
                      key={ov.id}
                      className="p-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-1.5 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ov.visible}
                            onChange={(e) =>
                              onUpdateCustomOverlay?.(ov.id, { visible: e.target.checked })
                            }
                            className="accent-[#e59a24] cursor-pointer shrink-0"
                          />
                          <span className="text-[11.5px] font-medium text-[#eef2f6] truncate">
                            {ov.name}
                          </span>
                        </label>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {ov.type === 'wms' && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateCustomOverlay?.(ov.id, {
                                  enlargePoints: !ov.enlargePoints,
                                })
                              }
                              title="Enlarge small WMS point markers (2× scale + crisp close-zoom overzoom)"
                              className={`px-1.5 py-0.5 rounded-[2px] border text-[9.5px] font-mono transition-colors cursor-pointer ${
                                ov.enlargePoints
                                  ? 'bg-[#e59a24]/15 border-[#e59a24] text-[#e59a24]'
                                  : 'bg-[#11161d] border-[#283240] text-[#8c9aad] hover:text-[#eef2f6]'
                              }`}
                            >
                              2× Pts
                            </button>
                          )}
                          <span className="text-[9.5px] font-mono uppercase text-[#8c9aad]">
                            {ov.type}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveCustomOverlay?.(ov.id)}
                            aria-label={`Remove ${ov.name}`}
                            className="text-[#667589] hover:text-[#d9534f] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pl-5">
                        <span className="text-[10px] text-[#8c9aad]">Opacity</span>
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.05}
                          value={ov.opacity}
                          disabled={!ov.visible}
                          onChange={(e) =>
                            onUpdateCustomOverlay?.(ov.id, { opacity: Number(e.target.value) })
                          }
                          className="flex-1 accent-[#e59a24] cursor-pointer disabled:opacity-40"
                        />
                        <span className="text-[10px] font-mono text-[#9aa7b8] w-9 shrink-0 whitespace-nowrap tabular-nums text-right">
                          {Math.round(ov.opacity * 100)}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tool rail */}
        <div className="flex items-start gap-2">
          {histogramOpen && (
            <div className="w-[min(calc(100vw-4.5rem),18.5rem)] max-h-[calc(100dvh-9rem)] overflow-y-auto bg-[#11161d] border border-[#2b3646] rounded-[2px] p-3 shadow-2xl space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#d6dce6] border-b border-[#252f3d] pb-2">
                <span className="flex items-center gap-1.5">
                  <BarChart2 className="w-3.5 h-3.5 text-[#e59a24]" />
                  {aoiBbox ? 'AOI Histogram' : 'Scene Histogram'}
                </span>
                <button
                  type="button"
                  onClick={onToggleHistogram}
                  className="text-[#8c9aad] hover:text-[#eef2f6] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {rendered?.stats ? (
                <HistogramChart
                  stats={rendered.stats}
                  minVal={minVal}
                  maxVal={maxVal}
                  thresholdEnabled={thresholdEnabled}
                  thresholdTempC={thresholdTempC}
                />
              ) : (
                <p className="text-[11.5px] text-[#8c9aad] py-3 text-center">
                  Load a scene to inspect pixel distribution.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            {compactRail ? (
              <>
                {/* Compact Group 1: Draw & Measure (AOI, POI Pin, Measure) */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setLayersOpen(false);
                      setPlaceOpen(false);
                      setOpenToolGroup((g) => (g === 'draw' ? null : 'draw'));
                    }}
                    title="Draw & Measure Tools"
                    aria-label="Draw & Measure Tools"
                    aria-expanded={openToolGroup === 'draw'}
                    className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
                      openToolGroup === 'draw' ||
                      drawingAoi ||
                      aoiBbox ||
                      pinMode ||
                      measureMode ||
                      measurePoints.length > 0
                        ? 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12]'
                        : 'bg-[#11161d] border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6]'
                    }`}
                  >
                    {drawingAoi || aoiBbox ? (
                      <Crop className="w-4 h-4" />
                    ) : pinMode ? (
                      <MapPin className="w-4 h-4" />
                    ) : (
                      <Ruler className="w-4 h-4" />
                    )}
                    <span className="absolute bottom-1 right-1 w-1 h-1 rounded-full bg-current opacity-65" />
                    {openToolGroup !== 'draw' && (
                      <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                        Draw &amp; Measure (AOI, POI, Measure)
                      </span>
                    )}
                  </button>

                  {openToolGroup === 'draw' && (
                    <div className="absolute right-[calc(100%+8px)] top-0 z-30 w-52 bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl py-1 text-[12px]">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#667589] border-b border-[#1c2430]">
                        Draw &amp; Measure
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (aoiBbox) onClearAoi();
                          else onToggleDrawAoi();
                          setOpenToolGroup(null);
                        }}
                        aria-label="AOI Tool"
                        className={`w-full px-2.5 py-2 flex items-center gap-2 text-left transition-colors cursor-pointer ${
                          drawingAoi || aoiBbox
                            ? 'bg-[#e59a24]/15 text-[#e59a24] font-medium'
                            : 'text-[#d6dce6] hover:bg-[#1c2430]'
                        }`}
                      >
                        <Crop className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {aoiBbox
                            ? 'Clear Area of Interest'
                            : drawingAoi
                              ? 'Cancel AOI Drawing'
                              : 'Draw Area of Interest (AOI)'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={!activeScene}
                        onClick={() => {
                          setMeasureMode(false);
                          setPinMode((v) => !v);
                          setOpenToolGroup(null);
                        }}
                        aria-label="POI Thermal Pin Tool"
                        className={`w-full px-2.5 py-2 flex items-center gap-2 text-left transition-colors cursor-pointer disabled:opacity-35 ${
                          pinMode
                            ? 'bg-[#e59a24]/15 text-[#e59a24] font-medium'
                            : 'text-[#d6dce6] hover:bg-[#1c2430]'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>{pinMode ? 'Exit POI Pin Mode' : 'Drop POI Pin'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPinMode(false);
                          setMeasureMode((v) => {
                            if (v) setMeasurePoints([]);
                            return !v;
                          });
                          setOpenToolGroup(null);
                        }}
                        aria-label="Measure Tool"
                        className={`w-full px-2.5 py-2 flex items-center gap-2 text-left transition-colors cursor-pointer ${
                          measureMode || measurePoints.length > 0
                            ? 'bg-[#e59a24]/15 text-[#e59a24] font-medium'
                            : 'text-[#d6dce6] hover:bg-[#1c2430]'
                        }`}
                      >
                        <Ruler className="w-3.5 h-3.5 shrink-0" />
                        <span>{measureMode ? 'Exit Measure' : 'Measure Distance / Area'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Compact Group 2: Analysis & Temporal (Histogram, Time Series, Timelapse) */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setLayersOpen(false);
                      setPlaceOpen(false);
                      setOpenToolGroup((g) => (g === 'analysis' ? null : 'analysis'));
                    }}
                    title="Analysis & Temporal Tools"
                    aria-label="Analysis & Temporal Tools"
                    aria-expanded={openToolGroup === 'analysis'}
                    className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
                      openToolGroup === 'analysis' || histogramOpen
                        ? 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12]'
                        : 'bg-[#11161d] border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6]'
                    }`}
                  >
                    <BarChart2 className="w-4 h-4" />
                    <span className="absolute bottom-1 right-1 w-1 h-1 rounded-full bg-current opacity-65" />
                    {openToolGroup !== 'analysis' && (
                      <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                        Analysis &amp; Temporal (Histogram, Time Series, Timelapse, DAR)
                      </span>
                    )}
                  </button>

                  {openToolGroup === 'analysis' && (
                    <div className="absolute right-[calc(100%+8px)] top-0 z-30 w-52 bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl py-1 text-[12px]">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#667589] border-b border-[#1c2430]">
                        Analysis &amp; Temporal
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onToggleHistogram();
                          setOpenToolGroup(null);
                        }}
                        aria-label="Histogram Tool"
                        className={`w-full px-2.5 py-2 flex items-center gap-2 text-left transition-colors cursor-pointer ${
                          histogramOpen
                            ? 'bg-[#e59a24]/15 text-[#e59a24] font-medium'
                            : 'text-[#d6dce6] hover:bg-[#1c2430]'
                        }`}
                      >
                        <BarChart2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Distribution Histogram</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenToolGroup(null);
                          onOpenTimeSeries?.();
                        }}
                        aria-label="Time Series Tool"
                        className="w-full px-2.5 py-2 flex items-center gap-2 text-left text-[#d6dce6] hover:bg-[#1c2430] transition-colors cursor-pointer"
                      >
                        <TrendingUp className="w-3.5 h-3.5 shrink-0 text-[#e59a24]" />
                        <span>Statistical Time Series</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenToolGroup(null);
                          onOpenTimelapse?.();
                        }}
                        aria-label="Timelapse Tool"
                        className="w-full px-2.5 py-2 flex items-center gap-2 text-left text-[#d6dce6] hover:bg-[#1c2430] transition-colors cursor-pointer"
                      >
                        <Film className="w-3.5 h-3.5 shrink-0 text-[#e59a24]" />
                        <span>Animated Timelapse</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenToolGroup(null);
                          onOpenRequestAcquisition?.();
                        }}
                        aria-label="Request Acquisition Tool"
                        className="w-full px-2.5 py-2 flex items-center gap-2 text-left text-[#d6dce6] hover:bg-[#1c2430] transition-colors cursor-pointer border-t border-[#1c2430]"
                      >
                        <CalendarPlus className="w-3.5 h-3.5 shrink-0 text-[#e59a24]" />
                        <span>USGS Acquisition Request</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                {/* Expanded Group 1: Draw & Measure (AOI, POI Pin, Measure) */}
                <button
                  type="button"
                  onClick={() => (aoiBbox ? onClearAoi() : onToggleDrawAoi())}
                  title={
                    aoiBbox
                      ? 'Clear AOI box'
                      : drawingAoi
                        ? 'Cancel AOI drawing'
                        : 'Draw Area of Interest (AOI)'
                  }
                  aria-label="AOI Tool"
                  className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
                    drawingAoi || aoiBbox
                      ? 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12]'
                      : 'bg-[#11161d] border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6]'
                  }`}
                >
                  <Crop className="w-4 h-4" />
                  <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                    {aoiBbox ? 'Clear Area of Interest' : drawingAoi ? 'Cancel AOI Drawing' : 'Draw Area of Interest (AOI)'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!activeScene}
                  onClick={() => {
                    setMeasureMode(false);
                    setPinMode((v) => !v);
                  }}
                  title={pinMode ? 'Exit POI Pin Mode' : 'Drop POI Thermal Pin'}
                  aria-label="POI Thermal Pin Tool"
                  className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer disabled:opacity-35 ${
                    pinMode
                      ? 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12]'
                      : 'bg-[#11161d] border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6]'
                  }`}
                >
                  <MapPin className="w-4 h-4" />
                  <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                    {pinMode ? 'Exit POI Pin Mode' : 'Drop POI Pin'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPinMode(false);
                    setMeasureMode((v) => {
                      if (v) setMeasurePoints([]);
                      return !v;
                    });
                  }}
                  title={measureMode ? 'Exit Measure Tool' : 'Measure Distance / Area'}
                  aria-label="Measure Tool"
                  className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
                    measureMode || measurePoints.length > 0
                      ? 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12]'
                      : 'bg-[#11161d] border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6]'
                  }`}
                >
                  <Ruler className="w-4 h-4" />
                  <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                    {measureMode ? 'Exit Measure' : 'Measure Distance / Area'}
                  </span>
                </button>

                {/* Expanded Group 2: Analysis & Temporal (Histogram, Time Series, Timelapse, Acquisition Request) */}
                <button
                  type="button"
                  onClick={onToggleHistogram}
                  title="Distribution Histogram"
                  aria-label="Histogram Tool"
                  className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
                    histogramOpen
                      ? 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12]'
                      : 'bg-[#11161d] border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6]'
                  }`}
                >
                  <BarChart2 className="w-4 h-4" />
                  <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                    Distribution Histogram
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenTimeSeries?.()}
                  title="Statistical Time Series"
                  aria-label="Time Series Tool"
                  className="group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] bg-[#11161d] border border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6] shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer"
                >
                  <TrendingUp className="w-4 h-4 text-[#e59a24]" />
                  <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                    Statistical Time Series
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenTimelapse?.()}
                  title="Animated Timelapse"
                  aria-label="Timelapse Tool"
                  className="group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] bg-[#11161d] border border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6] shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer"
                >
                  <Film className="w-4 h-4 text-[#e59a24]" />
                  <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                    Animated Timelapse
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenRequestAcquisition?.()}
                  title="USGS Data Acquisition Request (Nighttime)"
                  aria-label="Request Acquisition Tool"
                  className="group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] bg-[#11161d] border border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6] shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4 text-[#e59a24]" />
                  <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                    USGS Acquisition Request
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onToggleImageryLayer}
              title={
                showImageryLayer
                  ? 'Hide Nighttime Imagery Layer (Hold Space to peek)'
                  : 'Show Nighttime Imagery Layer'
              }
              aria-label={showImageryLayer ? 'Hide Imagery Layer' : 'Show Imagery Layer'}
              className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
                showImageryLayer
                  ? 'bg-[#11161d] border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6]'
                  : 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12]'
              }`}
            >
              {showImageryLayer ? (
                <Eye className="w-4 h-4" />
              ) : (
                <EyeOff className="w-4 h-4" />
              )}
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                {showImageryLayer ? 'Hide Imagery Layer (Space: Peek)' : 'Show Imagery Layer'}
              </span>
            </button>

            <button
              type="button"
              onClick={triggerZoomToScene}
              disabled={!activeScene}
              title="Fit active scene to viewport"
              aria-label="Fit Scene"
              className="group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] bg-[#11161d] border border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6] disabled:opacity-35 shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                Fit Active Scene
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenExport}
              disabled={!rendered}
              title="Download / Export Imagery & Script"
              aria-label="Download Imagery"
              className="group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] bg-[#11161d] border border-[#283240] text-[#d6dce6] hover:bg-[#1f2937] hover:text-[#eef2f6] disabled:opacity-35 shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0c1016] border border-[#2b3646] text-[#eef2f6] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                Download / Export
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Peeking Status Bar */}
      {peekingBasemap && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-[2px] bg-[#e59a24] text-[#0a0d12] text-xs font-semibold shadow-lg pointer-events-none">
          Peeking at {ESRI_BASEMAPS[basemap].name}
        </div>
      )}

      {/* "Search this area" button (highlighted when panned away from the active scene) */}
      <div
        className={`absolute top-2.5 z-20 transition-all ${
          isMobile ? 'left-[92px]' : sidebarCollapsed ? 'left-14' : 'left-3'
        }`}
      >
        <button
          type="button"
          onClick={triggerSearchHere}
          disabled={searching}
          title="Search USGS STAC for nighttime Landsat 8 & 9 scenes in the current map view"
          className={`h-[36px] px-2.5 sm:px-3 rounded-[2px] bg-[#11161d] hover:bg-[#18202b] border text-[12px] font-medium text-[#eef2f6] shadow-[0_1px_4px_rgba(0,0,0,0.45)] flex items-center gap-1.5 sm:gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
            mapMovedFromScene
              ? 'border-[#e59a24]'
              : 'border-[#283240] hover:border-[#364457]'
          }`}
        >
          <Search
            className={`w-3.5 h-3.5 shrink-0 ${
              mapMovedFromScene ? 'text-[#e59a24]' : 'text-[#8c9aad]'
            }`}
          />
          <span className="sm:hidden">{searching ? '…' : 'Search'}</span>
          <span className="hidden sm:inline">
            {searching ? 'Searching STAC…' : 'Search this area'}
          </span>
        </button>
      </div>

      {/* Pinned Thermal POIs Summary List */}
      {pinnedMarkers.length > 0 && (
        <div
          className={`absolute top-14 z-20 w-48 sm:w-52 bg-[#11161d] border border-[#283240] rounded-[2px] p-2 shadow-xl space-y-1.5 transition-all ${
            isMobile ? 'left-2.5' : sidebarCollapsed ? 'left-14' : 'left-3'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#8c9aad] font-semibold">
            <span>Pinned Points ({pinnedMarkers.length})</span>
            <button
              type="button"
              onClick={onClearMarkers}
              className="text-[#d9534f] hover:underline flex items-center gap-0.5 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto divide-y divide-[#1c2430] border-t border-[#1c2430]">
            {pinnedMarkers.map((pm, idx) => (
              <div
                key={pm.id}
                className="flex items-center justify-between text-[11px] py-1"
              >
                <span className="font-mono text-[#eef2f6]">
                  <span className="text-[#e59a24] font-semibold">#{idx + 1}</span> {pm.label}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveMarker(pm.id)}
                  className="text-[#667589] hover:text-[#d9534f] cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom-right HUD: colourbar and pixel readout */}
      <div className="absolute bottom-7 right-12 sm:bottom-3 sm:right-14 z-20 flex flex-col items-end gap-1.5 pointer-events-none pb-[env(safe-area-inset-bottom)]">
        {/* Pixel readout inside the scene, cursor coordinates elsewhere */}
        {cursorReadout ? (
          <div className="pointer-events-auto bg-[#11161d]/95 border border-[#283240] rounded-[2px] px-2.5 py-1.5 shadow-[0_1px_4px_rgba(0,0,0,0.45)] w-[180px] sm:w-[252px] font-mono text-[11px]">
            <div className="flex items-center justify-between gap-2">
              {cursorReadout.tempC !== null ? (
                <span className="text-[13px] font-semibold text-[#e59a24]">
                  {cursorReadout.tempC.toFixed(1)} °C{' '}
                  <span className="text-[10.5px] font-normal text-[#9aa7b8]">
                    ({cursorReadout.tempK?.toFixed(1)} K)
                  </span>
                </span>
              ) : cursorReadout.metricValue !== null ? (
                <span className="text-[13px] font-semibold text-[#e59a24]">
                  {cursorReadout.metricValue.toFixed(2)} {cursorReadout.metricUnit}
                </span>
              ) : (
                <span className="text-[#eef2f6]">DN {cursorReadout.rawDn}</span>
              )}
              <button
                type="button"
                onClick={() => setCursorReadout(null)}
                aria-label="Dismiss inspector"
                className="md:hidden p-0.5 text-[#8c9aad] hover:text-[#eef2f6] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="flex items-center justify-between text-[10px] text-[#8c9aad] mt-0.5">
              <span>
                {cursorReadout.lat.toFixed(4)}°, {cursorReadout.lng.toFixed(4)}°
              </span>
              <span>DN {cursorReadout.rawDn}</span>
            </div>
          </div>
        ) : (() => {
          const coordLat = hoverCoords?.lat ?? mapRef.current?.getCenter().lat;
          const coordLng = hoverCoords?.lng ?? mapRef.current?.getCenter().lng;
          const coordZoom = hoverCoords?.zoom ?? mapRef.current?.getZoom();
          if (coordLat === undefined || coordLng === undefined || coordZoom === undefined) {
            return null;
          }
          const wrsLabel =
            activeScene?.properties['landsat:wrs_path'] &&
            activeScene?.properties['landsat:wrs_row']
              ? `${activeScene.properties['landsat:wrs_path']}/${activeScene.properties['landsat:wrs_row']}`
              : null;
          const copyText = wrsLabel
            ? `${coordLat.toFixed(4)}, ${coordLng.toFixed(4)} (WRS-2 ${wrsLabel})`
            : `${coordLat.toFixed(4)}, ${coordLng.toFixed(4)}`;
          return (
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(copyText).then(() => {
                  setHudCopied(true);
                  window.setTimeout(() => setHudCopied(false), 1400);
                });
              }}
              title={`Click to copy: ${copyText}`}
              className="hidden sm:flex pointer-events-auto bg-[#11161d]/90 hover:bg-[#18202b] border border-[#283240] hover:border-[#e59a24] rounded-[2px] px-2.5 py-1 shadow-[0_1px_4px_rgba(0,0,0,0.45)] w-[252px] items-center justify-between gap-1.5 font-mono text-[10.5px] text-[#9aa7b8] transition-colors cursor-pointer"
            >
              {hudCopied ? (
                <span className="text-[#e59a24] font-semibold">Copied coordinates &amp; WRS</span>
              ) : (
                <>
                  <span className="truncate">
                    {coordLat.toFixed(3)}°, {coordLng.toFixed(3)}°
                  </span>
                  <span className="text-[#667589] shrink-0 whitespace-nowrap">
                    {wrsLabel ? `WRS ${wrsLabel} ` : ''}Z{coordZoom.toFixed(1)}
                  </span>
                </>
              )}
            </button>
          );
        })()}

        {rendered &&
          (presetMeta.isSingleBand || preset === 'swir-thermal-fusion' || preset === 'custom-math') && (
            <div className="pointer-events-auto bg-[#11161d]/95 border border-[#283240] rounded-[2px] px-2.5 py-1.5 shadow-[0_1px_4px_rgba(0,0,0,0.45)] w-[180px] sm:w-[252px]">
              <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#d6dce6] mb-1">
                <span className="font-medium truncate">{presetMeta.shortLabel}</span>
                <span
                  title={
                    calibration.loadedFromMtl
                      ? 'MTL: Calibrated using scene-specific MTL.json Planck thermal (K1/K2) & radiance constants'
                      : 'L1: Using standard USGS Landsat Collection 2 Level-1 calibration constants'
                  }
                  className="font-mono text-[9.5px] text-[#8c9aad] shrink-0 cursor-help"
                >
                  {calibration.loadedFromMtl ? 'MTL' : 'L1'}
                </span>
              </div>
              <div
                className="h-2 w-full rounded-[1px] border border-[#252f3d]"
                style={{
                  background:
                    preset === 'swir-thermal-fusion'
                      ? 'linear-gradient(to right, rgb(8,14,28) 0%, rgb(35,66,100) 45%, rgb(63,119,173) 75%, rgb(255,110,15) 90%, rgb(255,245,160) 100%)'
                      : getColormapCssGradient(colormap),
                }}
              />
              <div className="flex justify-between text-[10px] font-mono text-[#9aa7b8] mt-1">
                <span>
                  {minVal.toFixed(0)} {rendered.stats.unit}
                </span>
                <span>
                  {((minVal + maxVal) / 2).toFixed(0)} {rendered.stats.unit}
                </span>
                <span>
                  {maxVal.toFixed(0)} {rendered.stats.unit}
                </span>
              </div>
            </div>
          )}
      </div>
    </div>
  );
};

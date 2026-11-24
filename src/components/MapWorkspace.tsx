import React, { useEffect, useRef, useState, useCallback } from 'react';
import maplibregl, { type ImageSource, type StyleSpecification } from 'maplibre-gl';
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
const Download = UI_ICONS.download;
const Info = UI_ICONS.info;
import type {
  ColormapName,
  CompareMode,
  CompareRenderedTile,
  CursorReadout,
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
  UpsamplingMode,
  VisualizationPresetId,
} from '../types/landsat';
import { ESRI_BASEMAPS, VISUALIZATION_PRESETS } from '../constants/basemaps';
import { getColormapCssGradient } from '../utils/colormaps';
import { getSceneCornerCoordinates, lngLatToRasterPixel } from '../utils/projection';
import { dnToCelsius, dnToKelvin, dnToRadiance } from '../utils/calibration';
import { geocodePlace, normalizeBbox, normalizeLng, type GeocodeResult } from '../services/stacService';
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
  opacity: number;
  onChangeOpacity: (o: number) => void;
  upsampling?: UpsamplingMode;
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
  // Copernicus right-edge Controls.jsx actions
  histogramOpen: boolean;
  onToggleHistogram: () => void;
  onOpenTimeSeries?: () => void;
  thresholdEnabled: boolean;
  thresholdTempC: number;
  hdMode: boolean;
  onToggleHdMode: () => void;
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
  // Markers
  pinnedMarkers: PinnedMarker[];
  onAddMarker: (marker: PinnedMarker) => void;
  onRemoveMarker: (id: string) => void;
  onClearMarkers: () => void;
  // External WMS / WMTS / XYZ Overlays (Copernicus Browser parity)
  customOverlays?: CustomOverlayLayer[];
  onAddCustomOverlay?: (overlay: CustomOverlayLayer) => void;
  onUpdateCustomOverlay?: (id: string, patch: Partial<CustomOverlayLayer>) => void;
  onRemoveCustomOverlay?: (id: string) => void;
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

function buildCustomOverlayTileUrl(overlay: CustomOverlayLayer): string {
  const raw = overlay.url.trim();
  if (overlay.type === 'wmts' || raw.includes('{bbox-epsg-3857}')) {
    return raw;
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
  const nextIds = new Set(overlays.map((o) => `custom-overlay-${o.id}`));
  for (const prevId of prevIdsRef.current) {
    if (!nextIds.has(prevId)) {
      if (map.getLayer(prevId)) map.removeLayer(prevId);
      if (map.getSource(prevId)) map.removeSource(prevId);
    }
  }

  const beforeId = map.getLayer('footprints-fill') ? 'footprints-fill' : undefined;
  const activeIds: string[] = [];

  for (const ov of overlays) {
    const id = `custom-overlay-${ov.id}`;
    activeIds.push(id);
    const tileUrl = buildCustomOverlayTileUrl(ov);

    if (!map.getSource(id)) {
      try {
        map.addSource(id, {
          type: 'raster',
          tiles: [tileUrl],
          tileSize: 256,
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
  const bottomRasterId = ids[0];

  if (map.getLayer('esri-ref-layer')) {
    map.setLayoutProperty(
      'esri-ref-layer',
      'visibility',
      showLabels ? 'visible' : 'none'
    );
    const beforeId =
      !labelsAboveRaster && bottomRasterId
        ? bottomRasterId
        : topBoundaryLayerId && map.getLayer(topBoundaryLayerId)
          ? topBoundaryLayerId
          : undefined;
    map.moveLayer('esri-ref-layer', beforeId);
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
  labelsAboveRaster: boolean,
  rasterLayerIds: string | string[],
  topBoundaryLayerId?: string
): void {
  const cfg = ESRI_BASEMAPS[basemapId];

  if (map.getLayer('esri-base-layer')) map.removeLayer('esri-base-layer');
  if (map.getSource('esri-base')) map.removeSource('esri-base');
  if (map.getLayer('esri-ref-layer')) map.removeLayer('esri-ref-layer');
  if (map.getSource('esri-ref')) map.removeSource('esri-ref');

  const ids = (Array.isArray(rasterLayerIds) ? rasterLayerIds : [rasterLayerIds]).filter(
    (id) => Boolean(map.getLayer(id))
  );
  const bottomRasterId = ids[0];
  const boundaryExists = Boolean(topBoundaryLayerId && map.getLayer(topBoundaryLayerId));
  const baseBeforeId = bottomRasterId
    ? bottomRasterId
    : boundaryExists
      ? topBoundaryLayerId
      : undefined;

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
    const refBeforeId =
      !labelsAboveRaster && bottomRasterId
        ? bottomRasterId
        : boundaryExists
          ? topBoundaryLayerId
          : undefined;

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
      refBeforeId
    );
  }
}

function useDeterminateProgress(active: boolean, targetProgress: number | null) {
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(false);

  useEffect(() => {
    if (active) {
      visibleRef.current = true;
      setVisible(true);
      setProgress((prev) => {
        const floor = targetProgress !== null ? Math.max(10, targetProgress) : 12;
        return prev > floor && prev < 98 ? prev : floor;
      });
      const id = window.setInterval(() => {
        setProgress((prev) => {
          if (prev >= 92) return prev;
          return Math.min(92, prev + Math.max(0.7, (92 - prev) * 0.08));
        });
      }, 160);
      return () => window.clearInterval(id);
    }

    if (visibleRef.current) {
      setProgress(100);
      const hideTimer = window.setTimeout(() => {
        visibleRef.current = false;
        setVisible(false);
      }, 260);
      const resetTimer = window.setTimeout(() => {
        setProgress(0);
      }, 580);
      return () => {
        window.clearTimeout(hideTimer);
        window.clearTimeout(resetTimer);
      };
    }
  }, [active]);

  useEffect(() => {
    if (active && targetProgress !== null) {
      setProgress((prev) => Math.max(prev, Math.min(96, targetProgress)));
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
  opacity,
  onChangeOpacity,
  upsampling = 'bicubic',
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
  thresholdEnabled,
  thresholdTempC,
  hdMode,
  onToggleHdMode,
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

  const compareContainerRef = useRef<HTMLDivElement>(null);
  const compareMapRef = useRef<maplibregl.Map | null>(null);
  const compareLoadedRef = useRef(false);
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
  const [peekingBasemap, setPeekingBasemap] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<[number, number][]>([]);
  const [hoverCoords, setHoverCoords] = useState<{
    lat: number;
    lng: number;
    zoom: number;
  } | null>(null);

  const [compareMapTilesLoading, setCompareMapTilesLoading] = useState(false);

  const isSplitCompare = swipeEnabled && compareMode === 'split';
  const rhsLoading = Boolean(
    compareLoading ||
      findingDaytime ||
      (swipeEnabled && juxtaposeMode === 'esri-day-satellite' && compareMapTilesLoading)
  );
  const lhsBar = useDeterminateProgress(
    isSplitCompare ? isLoading : isLoading || rhsLoading,
    isSplitCompare ? loadingProgress : isLoading ? loadingProgress : compareLoadingProgress
  );
  const rhsBar = useDeterminateProgress(
    isSplitCompare ? rhsLoading : false,
    juxtaposeMode === 'esri-day-satellite' ? null : compareLoadingProgress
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

  const effectiveOpacity = !showImageryLayer || peekingBasemap ? 0 : opacity;

  // Refs for stable event callbacks inside MapLibre listeners
  const latestPropsRef = useRef({
    activeScene,
    hoveredSceneId,
    calibration,
    rendered,
    primaryMosaicTiles,
    preset,
    opacity,
    effectiveOpacity,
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
    effectiveOpacity,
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
        setPlaceOpen(false);
      }
      if (placeBoxRef.current && !placeBoxRef.current.contains(target)) {
        setPlaceResults([]);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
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

      const refLayer = map.getLayer('esri-ref-layer');
      const vectorBefore = lblAbove ? getVectorLabelInsertBeforeId(map) : undefined;
      const beforeId =
        lblAbove && refLayer
          ? 'esri-ref-layer'
          : vectorBefore ?? (map.getLayer('footprints-fill') ? 'footprints-fill' : undefined);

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
        const src = map.getSource(`active-raster-source-${tileIdx}`) as ImageSource | undefined;
        if (src && tile) {
          src.updateImage({
            url: tile.rendered.mapDataUrl ?? tile.rendered.dataUrl,
            coordinates: tile.rendered.mapCoordinates ?? getSceneCornerCoordinates(tile.scene),
          });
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
              '#f2f0eb',
              ['boolean', ['get', 'isActive'], false],
              '#5fe3c0',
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
              '#f2f0eb',
              ['boolean', ['get', 'isActive'], false],
              '#5fe3c0',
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
            'fill-color': '#5fe3c0',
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
            'line-color': '#5fe3c0',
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
            'circle-color': '#0e0e10',
            'circle-stroke-color': '#5fe3c0',
            'circle-stroke-width': 2,
          },
        });
      }
      if (!map.getLayer('aoi-box-fill')) {
        map.addLayer({
          id: 'aoi-box-fill',
          type: 'fill',
          source: 'aoi-box',
          paint: { 'fill-color': '#5fe3c0', 'fill-opacity': 0.08 },
        });
      }
      if (!map.getLayer('aoi-box-line')) {
        map.addLayer({
          id: 'aoi-box-line',
          type: 'line',
          source: 'aoi-box',
          paint: {
            'line-color': '#5fe3c0',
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
        'footprints-fill'
      );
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

    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false, visualizePitch: false }),
      'bottom-right'
    );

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
      latestPropsRef.current.labelsAboveImagery,
      primaryLayerIdsRef.current.length > 0
        ? primaryLayerIdsRef.current
        : ['active-raster-layer'],
      'footprints-fill'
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
        'footprints-fill'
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
    const raw = wmsUrl.trim();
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
    const cleanUrl = wmsUrl.trim();
    if (!cleanUrl) {
      setWmsError('Enter a WMS endpoint or WMTS/XYZ tile URL.');
      return;
    }
    if (wmsType === 'wms' && !wmsLayers.trim() && !cleanUrl.includes('{bbox-epsg-3857}')) {
      setWmsError('Enter a WMS layer name (e.g. from GetCapabilities).');
      return;
    }
    let derivedName = wmsName.trim();
    if (!derivedName) {
      if (wmsLayers.trim()) {
        derivedName = wmsLayers.trim().split(',')[0];
      } else {
        try {
          derivedName = new URL(cleanUrl.replace(/\{[^}]+\}/g, '0')).hostname;
        } catch {
          derivedName = 'Custom Overlay';
        }
      }
    }
    onAddCustomOverlay?.({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: derivedName,
      type: wmsType,
      url: cleanUrl,
      layers: wmsType === 'wms' ? wmsLayers.trim() : undefined,
      version: wmsType === 'wms' ? wmsVersion : undefined,
      visible: true,
      opacity: 0.85,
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

  // Update Primary Rendered Raster Image Layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    applyPrimaryRaster(map);
  }, [activeScene, rendered, primaryMosaicTiles, effectiveOpacity, upsampling, applyPrimaryRaster]);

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
        <div style="background:#0f172a;border:1.5px solid #22d3ee;color:#f8fafc;padding:2px 6px;border-radius:6px;font-size:11px;font-family:'JetBrains Mono',monospace;box-shadow:0 4px 12px rgba(0,0,0,0.6);white-space:nowrap;">
          <span style="color:#22d3ee;font-weight:700;">#${idx + 1}</span> ${pm.label}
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
      opacity: op,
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
        lblAbove && cmap.getLayer('esri-ref-layer')
          ? 'esri-ref-layer'
          : vectorBefore;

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
        const src = cmap.getSource(`compare-raster-source-${tileIdx}`) as ImageSource | undefined;
        if (src && tile) {
          src.updateImage({
            url: tile.rendered.mapDataUrl ?? tile.rendered.dataUrl,
            coordinates: tile.rendered.mapCoordinates ?? getSceneCornerCoordinates(tile.scene),
          });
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
      latestPropsRef.current.labelsAboveImagery,
      compareLayerIdsRef.current.length > 0
        ? compareLayerIdsRef.current
        : ['compare-raster-layer']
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
    opacity,
    upsampling,
    applyCompareRaster,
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

  const rightCurtainLabel = (() => {
    if (juxtaposeMode === 'esri-day-satellite') return 'DAY — Esri World Imagery';
    if (juxtaposeMode === 'dual-night-spectral') {
      return `NIGHT — ${comparePresetMeta.shortLabel}`;
    }
    if (findingDaytime) return 'DAY — Matching Nearest L8/9…';
    if (compareLoading) return 'DAY — Streaming COGs…';
    if (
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
      ? `DAY — ${compareScene.properties.datetime.slice(0, 10)}`
      : 'DAY — Nearest L8/9 Pass';
  })();

  return (
    <div className="relative flex-1 h-full overflow-hidden bg-[#0b0b0c]">
      {/* Borderless Top-of-Map Determinate ETA Progress Bar(s) — individual LHS & RHS in Split Compare */}
      <div
        role="progressbar"
        aria-label={isSplitCompare ? 'Loading left comparison imagery' : 'Loading map imagery'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(lhsBar.progress)}
        aria-busy={isSplitCompare ? isLoading : isLoading || rhsLoading}
        style={{ width: isSplitCompare ? `${swipePct}%` : '100%' }}
        className={`absolute top-0 left-0 h-[3px] z-50 bg-[#0b0b0c]/70 pointer-events-none overflow-hidden transition-opacity duration-300 ${
          lhsBar.visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          className="h-full bg-[#5fe3c0] transition-[width] duration-200 ease-out"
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
          className={`absolute top-0 h-[3px] z-50 bg-[#0b0b0c]/70 pointer-events-none overflow-hidden transition-opacity duration-300 ${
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
          <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 bg-[#141416] border border-[#5fe3c0] rounded-[2px] px-3 h-[36px] shadow-[0_1px_6px_rgba(0,0,0,0.6)] flex items-center gap-2.5 text-[11.5px] max-w-[92vw]">
            <Ruler className="w-3.5 h-3.5 text-[#5fe3c0] shrink-0" />
            {measurePoints.length < 2 ? (
              <span className="text-[#d8d5cf] truncate">
                {measurePoints.length === 0
                  ? 'Click map to start measuring'
                  : 'Click next point'}
              </span>
            ) : (
              <span className="font-mono text-[#f2f0eb] whitespace-nowrap">
                {distStr}
                {areaKm2 !== null && (
                  <span className="text-[#a6a29c] ml-2">
                    Area {areaKm2 >= 1 ? `${areaKm2.toFixed(2)} km²` : `${(areaKm2 * 1e6).toFixed(0)} m²`}
                  </span>
                )}
              </span>
            )}
            {measurePoints.length > 0 && (
              <button
                type="button"
                onClick={() => setMeasurePoints((prev) => prev.slice(0, -1))}
                className="text-[11px] text-[#a6a29c] hover:text-[#f2f0eb] cursor-pointer"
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
              className="text-[#8f8c86] hover:text-[#f2f0eb] cursor-pointer"
              aria-label="Exit measure tool"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })()}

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

          {/* Crisp Architectural Curtain Handle + Flat Labels (Split Mode) */}
          {compareMode === 'split' ? (
            <>
              <div className="md:hidden absolute top-14 left-2.5 right-14 z-20 pointer-events-none flex items-center justify-between gap-1.5">
                <div className="px-2 py-1 rounded-[2px] bg-[#141416] border border-[#36363c] text-[10px] font-medium text-[#f2f0eb] truncate shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
                  ◀ {presetMeta.shortLabel}
                </div>
                <div className="px-2 py-1 rounded-[2px] bg-[#141416] border border-[#36363c] text-[10px] font-medium text-[#dcd9d3] truncate shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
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
                <div className="w-[2px] h-full bg-[#5fe3c0]" />

                <div className="hidden sm:block absolute top-14 right-[calc(50%+10px)] pointer-events-none px-2 py-1 rounded-[2px] bg-[#141416] border border-[#36363c] text-[10.5px] font-medium text-[#f2f0eb] whitespace-nowrap max-w-[235px] truncate shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
                  ◀ {presetMeta.shortLabel}
                </div>

                <div className="hidden sm:block absolute top-14 left-[calc(50%+10px)] pointer-events-none px-2 py-1 rounded-[2px] bg-[#141416] border border-[#36363c] text-[10.5px] font-medium text-[#dcd9d3] whitespace-nowrap max-w-[235px] truncate shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
                  {rightCurtainLabel} ▶
                </div>

                <div className="absolute top-1/2 -translate-y-1/2 w-8 h-10 md:w-7 md:h-9 rounded-[2px] bg-[#141416] border border-[#5fe3c0] flex items-center justify-center shadow-[0_1px_6px_rgba(0,0,0,0.6)] text-[#5fe3c0] group-hover:bg-[#1c1c1f] transition-colors">
                  <GripVertical className="w-4 h-4" />
                </div>
              </div>
            </>
          ) : (
            <div className="absolute top-14 left-1/2 -translate-x-1/2 z-25 pointer-events-none px-3 py-1 rounded-[2px] bg-[#141416] border border-[#36363c] text-[11px] font-medium text-[#f2f0eb] shadow-[0_1px_4px_rgba(0,0,0,0.45)] flex items-center gap-2 max-w-[92vw] truncate">
              <span className="truncate">{presetMeta.shortLabel}</span>
              <span className="text-[#6a6761] shrink-0">↔</span>
              <span className="text-[#d8d5cf] truncate">{rightCurtainLabel}</span>
              <span className="font-mono text-[#5fe3c0] shrink-0">
                {Math.round(compareOpacity * 100)}%
              </span>
            </div>
          )}
        </>
      )}

      {/* AOI Drag Drawing Overlay */}
      {drawingAoi && (
        <div
          className="absolute inset-0 z-30 cursor-crosshair bg-[#5fe3c0]/5 touch-none"
          onPointerDown={handleAoiPointerDown}
          onPointerMove={handleAoiPointerMove}
          onPointerUp={handleAoiPointerUp}
          onPointerCancel={handleAoiPointerUp}
        >
          <div className="absolute top-14 sm:top-4 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-[2px] bg-[#5fe3c0] text-[#0b0b0c] text-xs font-semibold shadow-lg flex items-center gap-2 max-w-[92vw] pointer-events-none">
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
              className="pointer-events-auto px-2 py-0.5 rounded-[2px] bg-[#0b0b0c] text-[#5fe3c0] text-[11px] font-semibold hover:bg-[#1c1c1f] cursor-pointer shrink-0"
            >
              Cancel
            </button>
          </div>
          {tempDrawRect && (
            <div
              className="absolute border-2 border-[#5fe3c0] bg-[#5fe3c0]/15 pointer-events-none"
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

      {/* Top-Right Copernicus-Style Bar: [Go to Place] [Layers] [i] + Discrete Vertical Square Tool Rail */}
      <div
        ref={layersPopoverRef}
        className="absolute top-2.5 right-2.5 z-25 flex flex-col items-end gap-2"
      >
        <div className="flex items-center gap-1.5">
          {/* Desktop Go to Place Search Box (Copernicus Browser style) */}
          <div ref={placeBoxRef} className="hidden sm:block relative">
            <form
              onSubmit={handlePlaceSubmit}
              className="flex items-center gap-2 bg-[#141416] border border-[#2e2e33] focus-within:border-[#5fe3c0] rounded-[2px] px-2.5 h-[36px] shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors"
            >
              <Search className="w-3.5 h-3.5 text-[#8f8c86] shrink-0" />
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
                className="w-36 lg:w-44 focus:w-52 transition-all bg-transparent text-[12px] text-[#f2f0eb] placeholder:text-[#6a6761] focus:outline-none"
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
                  className="text-[#6a6761] hover:text-[#f2f0eb] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              {placeSearching && (
                <span className="text-[10.5px] font-mono text-[#5fe3c0]">…</span>
              )}
            </form>

            {(placeResults.length > 0 || placeError) && (
              <div className="absolute right-0 mt-1 w-64 max-h-56 overflow-y-auto bg-[#141416] border border-[#36363c] rounded-[2px] shadow-xl divide-y divide-[#222226] z-30">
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
                    className="w-full text-left px-3 py-2 hover:bg-[#222226] transition-colors cursor-pointer"
                  >
                    <div className="text-[12px] font-medium text-[#f2f0eb] truncate">
                      {hit.displayName}
                    </div>
                    <div className="text-[10px] font-mono text-[#8f8c86]">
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
            }}
            aria-label="Go to Place"
            title="Go to Place"
            className={`sm:hidden h-[36px] w-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer shrink-0 ${
              placeOpen
                ? 'bg-[#5fe3c0] border-[#5fe3c0] text-[#0b0b0c]'
                : 'bg-[#141416] border-[#2e2e33] text-[#dcd9d3] hover:bg-[#232327]'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Copernicus Square Layers Button */}
          <button
            type="button"
            onClick={() => {
              setLayersOpen((v) => !v);
              setPlaceOpen(false);
            }}
            aria-label="Layers"
            title="Map Layers, Basemap & WMS/WMTS"
            className={`group relative h-[36px] w-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer shrink-0 ${
              layersOpen
                ? 'bg-[#5fe3c0] border-[#5fe3c0] text-[#0b0b0c]'
                : 'bg-[#141416] border-[#2e2e33] text-[#dcd9d3] hover:bg-[#232327] hover:text-[#f2f0eb]'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute top-[calc(100%+6px)] right-0 z-30 whitespace-nowrap bg-[#0e0e10] border border-[#36363c] text-[#f2f0eb] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
              Map Layers &amp; Basemap
            </span>
          </button>

          {/* Top-Right Corner Square i Tutorial Button */}
          <button
            type="button"
            onClick={onOpenTutorial}
            aria-label="Tutorial & Guide"
            title="Tutorial & Guide"
            className="group relative h-[36px] w-[36px] flex items-center justify-center rounded-[2px] bg-[#141416] border border-[#2e2e33] hover:bg-[#232327] hover:border-[#44444b] text-[#dcd9d3] hover:text-[#f2f0eb] shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer shrink-0"
          >
            <Info className="w-4 h-4" />
            <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute top-[calc(100%+6px)] right-0 z-30 whitespace-nowrap bg-[#0e0e10] border border-[#36363c] text-[#f2f0eb] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
              Tutorial &amp; Guide
            </span>
          </button>
        </div>

        {/* Mobile Go to Place Expandable Popover */}
        {placeOpen && (
          <div className="sm:hidden w-[min(calc(100vw-1.25rem),20rem)] bg-[#141416] border border-[#36363c] rounded-[2px] p-2.5 shadow-xl space-y-2 text-xs">
            <form onSubmit={handlePlaceSubmit} className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-[#8f8c86] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={placeQuery}
                  onChange={(e) => setPlaceQuery(e.target.value)}
                  placeholder="Go to Place or lat, lon…"
                  autoFocus
                  className="w-full bg-[#0b0b0c] border border-[#2e2e33] rounded-[2px] pl-7 pr-2 py-1.5 text-[#f2f0eb] placeholder:text-[#6a6761] focus:outline-none focus:border-[#5fe3c0]"
                />
              </div>
              <button
                type="submit"
                disabled={placeSearching}
                className="px-3 py-1.5 rounded-[2px] bg-[#5fe3c0] hover:bg-[#7ff0d4] disabled:opacity-50 text-xs font-semibold text-[#0b0b0c] cursor-pointer shrink-0"
              >
                {placeSearching ? '…' : 'Go'}
              </button>
            </form>
            {placeError && <p className="text-[11px] text-[#d9534f]">{placeError}</p>}
            {placeResults.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-[2px] border border-[#2a2a2e] bg-[#0e0e10] divide-y divide-[#222226]">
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
                    className="w-full text-left px-2.5 py-1.5 hover:bg-[#222226] transition-colors cursor-pointer"
                  >
                    <div className="text-[11.5px] font-medium text-[#f2f0eb] truncate">
                      {hit.displayName}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Copernicus-Style Expandable Layers Popover */}
        {layersOpen && (
          <div className="w-[min(calc(100vw-1.25rem),20rem)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto bg-[#141416] border border-[#36363c] rounded-[2px] shadow-2xl divide-y divide-[#2a2a2e] text-xs">
            <div className="px-3.5 py-2.5 bg-[#0e0e10] flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#dcd9d3]">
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
                    ? 'bg-[#5fe3c0] border-[#5fe3c0] text-[#0b0b0c] font-semibold'
                    : 'bg-[#1c1c1f] border-[#2e2e33] text-[#a6a29c] hover:text-[#f2f0eb]'
                }`}
              >
                Hold: Peek
              </button>
            </div>

            {/* Active Overlays (flattened rows) */}
            <div className="p-3.5 space-y-3">
              {/* Landsat Nighttime Layer */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 font-medium text-[#f2f0eb] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showImageryLayer}
                      onChange={onToggleImageryLayer}
                      className="accent-[#5fe3c0] cursor-pointer"
                    />
                    <span>Landsat Nighttime Layer</span>
                  </label>
                  <span className="font-mono text-[10.5px] text-[#5fe3c0]">
                    {showImageryLayer ? `${Math.round(opacity * 100)}%` : 'OFF'}
                  </span>
                </div>
                <div className="flex items-center gap-2 pl-5">
                  <span className="text-[10.5px] text-[#8f8c86]">Opacity</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={opacity}
                    disabled={!showImageryLayer}
                    onChange={(e) => onChangeOpacity(Number(e.target.value))}
                    className="flex-1 accent-[#5fe3c0] cursor-pointer disabled:opacity-40"
                  />
                </div>
              </div>

              {/* Place Labels & Borders */}
              <div className="pt-2.5 border-t border-[#222226] space-y-1.5">
                <label className="flex items-center gap-2 font-medium text-[#f2f0eb] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showLabelsOverlay}
                    onChange={onToggleLabelsOverlay}
                    className="accent-[#5fe3c0] cursor-pointer"
                  />
                  <span>Place Labels &amp; Borders</span>
                </label>
                {ESRI_BASEMAPS[basemap].referenceTileUrl || ESRI_BASEMAPS[basemap].vectorStyleUrl ? (
                  <label className="flex items-center justify-between pl-5 text-[11px] text-[#a6a29c] cursor-pointer">
                    <span>Render labels above imagery</span>
                    <input
                      type="checkbox"
                      checked={labelsAboveImagery}
                      disabled={!showLabelsOverlay}
                      onChange={onToggleLabelsAboveImagery}
                      className="accent-[#5fe3c0] cursor-pointer disabled:opacity-40"
                    />
                  </label>
                ) : (
                  <p className="pl-5 text-[10.5px] text-[#6a6761]">
                    Labels built into {ESRI_BASEMAPS[basemap].shortName} base tiles
                  </p>
                )}
              </div>

              {/* Scene Footprints */}
              <div className="pt-2.5 border-t border-[#222226] space-y-1.5">
                <div className="text-[11px] font-medium text-[#a6a29c]">Scene Outlines</div>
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
                          ? 'bg-[#5fe3c0]/15 border-[#5fe3c0]/70 text-[#5fe3c0]'
                          : 'bg-[#0e0e10] border-[#2a2a2e] text-[#a6a29c] hover:text-[#f2f0eb]'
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
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#8f8c86]">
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
                          ? 'bg-[#1c1c1f] border-[#5fe3c0] text-[#f2f0eb]'
                          : 'bg-[#0e0e10] border-[#2a2a2e] hover:border-[#44444b] text-[#a6a29c]'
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

            {/* External Overlays: WMS / WMTS / XYZ (Copernicus Browser parity) */}
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#8f8c86]">
                  WMS / WMTS Overlays
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setWmsOpen((v) => !v);
                    setWmsError(null);
                  }}
                  className="text-[11px] font-medium text-[#5fe3c0] hover:text-[#7ff0d4] cursor-pointer"
                >
                  {wmsOpen ? 'Cancel' : '+ Add Layer'}
                </button>
              </div>

              {wmsOpen && (
                <form
                  onSubmit={handleAddWmsSubmit}
                  className="space-y-2 p-2.5 bg-[#0e0e10] border border-[#2a2a2e] rounded-[2px]"
                >
                  <div className="grid grid-cols-2 border border-[#2a2a2e] bg-[#141416] text-[11px] font-medium">
                    <button
                      type="button"
                      onClick={() => setWmsType('wms')}
                      className={`py-1 transition-colors cursor-pointer ${
                        wmsType === 'wms'
                          ? 'bg-[#5fe3c0]/15 text-[#5fe3c0] border-b border-[#5fe3c0]'
                          : 'text-[#8f8c86] hover:text-[#f2f0eb]'
                      }`}
                    >
                      WMS
                    </button>
                    <button
                      type="button"
                      onClick={() => setWmsType('wmts')}
                      className={`py-1 transition-colors cursor-pointer ${
                        wmsType === 'wmts'
                          ? 'bg-[#5fe3c0]/15 text-[#5fe3c0] border-b border-[#5fe3c0]'
                          : 'text-[#8f8c86] hover:text-[#f2f0eb]'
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
                    className="w-full bg-[#141416] border border-[#2e2e33] rounded-[2px] px-2 py-1 text-[11px] text-[#f2f0eb] placeholder:text-[#6a6761] focus:outline-none focus:border-[#5fe3c0]"
                  />

                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={wmsUrl}
                      onChange={(e) => setWmsUrl(e.target.value)}
                      placeholder={
                        wmsType === 'wms'
                          ? 'https://…/wms'
                          : 'https://…/{z}/{x}/{y}.png'
                      }
                      className="flex-1 min-w-0 bg-[#141416] border border-[#2e2e33] rounded-[2px] px-2 py-1 text-[11px] font-mono text-[#f2f0eb] placeholder:text-[#6a6761] focus:outline-none focus:border-[#5fe3c0]"
                    />
                    {wmsType === 'wms' && (
                      <button
                        type="button"
                        onClick={() => void handleFetchWmsCapabilities()}
                        disabled={wmsCapsLoading || !wmsUrl.trim()}
                        title="Query WMS GetCapabilities for layer names"
                        className="px-2 py-1 rounded-[2px] bg-[#1c1c1f] hover:bg-[#26262a] border border-[#36363c] text-[10.5px] font-medium text-[#dcd9d3] disabled:opacity-40 cursor-pointer shrink-0"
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
                          className="w-full bg-[#141416] border border-[#2e2e33] rounded-[2px] px-2 py-1 text-[11px] font-mono text-[#f2f0eb] focus:outline-none focus:border-[#5fe3c0]"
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
                          className="w-full bg-[#141416] border border-[#2e2e33] rounded-[2px] px-2 py-1 text-[11px] font-mono text-[#f2f0eb] placeholder:text-[#6a6761] focus:outline-none focus:border-[#5fe3c0]"
                        />
                      )}
                      <div className="flex items-center justify-between text-[10.5px] text-[#8f8c86]">
                        <span>WMS Version</span>
                        <select
                          value={wmsVersion}
                          onChange={(e) => setWmsVersion(e.target.value as '1.3.0' | '1.1.1')}
                          className="bg-[#141416] border border-[#2e2e33] rounded-[2px] px-1.5 py-0.5 text-[10.5px] font-mono text-[#f2f0eb]"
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
                    className="w-full py-1.5 rounded-[2px] bg-[#5fe3c0] hover:bg-[#7ff0d4] text-[11.5px] font-semibold text-[#0b0b0c] cursor-pointer"
                  >
                    Add Overlay to Map
                  </button>
                </form>
              )}

              {customOverlays.length === 0 && !wmsOpen ? (
                <p className="text-[11px] text-[#6a6761]">
                  Add external OGC WMS or WMTS/XYZ tile services.
                </p>
              ) : (
                <div className="space-y-2">
                  {customOverlays.map((ov) => (
                    <div
                      key={ov.id}
                      className="p-2 bg-[#0e0e10] border border-[#2a2a2e] rounded-[2px] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-1.5 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ov.visible}
                            onChange={(e) =>
                              onUpdateCustomOverlay?.(ov.id, { visible: e.target.checked })
                            }
                            className="accent-[#5fe3c0] cursor-pointer shrink-0"
                          />
                          <span className="text-[11.5px] font-medium text-[#f2f0eb] truncate">
                            {ov.name}
                          </span>
                        </label>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[9.5px] font-mono uppercase text-[#8f8c86]">
                            {ov.type}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveCustomOverlay?.(ov.id)}
                            aria-label={`Remove ${ov.name}`}
                            className="text-[#6a6761] hover:text-[#d9534f] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pl-5">
                        <span className="text-[10px] text-[#8f8c86]">Opacity</span>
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
                          className="flex-1 accent-[#5fe3c0] cursor-pointer disabled:opacity-40"
                        />
                        <span className="text-[10px] font-mono text-[#a6a29c] w-7 text-right">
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

        {/* Copernicus Discrete Vertical Square Tool Rail (AOI, POI, Imagery, Fit, Histogram, Download, HD) */}
        <div className="flex items-start gap-2">
          {histogramOpen && (
            <div className="w-[min(calc(100vw-4.5rem),18.5rem)] max-h-[calc(100dvh-9rem)] overflow-y-auto bg-[#141416] border border-[#36363c] rounded-[2px] p-3 shadow-2xl space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#dcd9d3] border-b border-[#2a2a2e] pb-2">
                <span className="flex items-center gap-1.5">
                  <BarChart2 className="w-3.5 h-3.5 text-[#5fe3c0]" />
                  {aoiBbox ? 'AOI Histogram' : 'Scene Histogram'}
                </span>
                <button
                  type="button"
                  onClick={onToggleHistogram}
                  className="text-[#8f8c86] hover:text-[#f2f0eb] cursor-pointer"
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
                <p className="text-[11.5px] text-[#8f8c86] py-3 text-center">
                  Load a scene to inspect pixel distribution.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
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
                  ? 'bg-[#5fe3c0] border-[#5fe3c0] text-[#0b0b0c]'
                  : 'bg-[#141416] border-[#2e2e33] text-[#dcd9d3] hover:bg-[#232327] hover:text-[#f2f0eb]'
              }`}
            >
              <Crop className="w-4 h-4" />
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0e0e10] border border-[#36363c] text-[#f2f0eb] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                {aoiBbox ? 'Clear Area of Interest' : drawingAoi ? 'Cancel AOI Drawing' : 'Draw Area of Interest (AOI)'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMeasureMode(false);
                setPinMode((v) => !v);
              }}
              disabled={!activeScene}
              title={
                pinMode
                  ? 'Click map to drop thermal pin (click again to exit)'
                  : 'Drop Temperature POI Pin on Map'
              }
              aria-label="POI Thermal Pin Tool"
              className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer disabled:opacity-35 ${
                pinMode
                  ? 'bg-[#5fe3c0] border-[#5fe3c0] text-[#0b0b0c]'
                  : 'bg-[#141416] border-[#2e2e33] text-[#dcd9d3] hover:bg-[#232327] hover:text-[#f2f0eb]'
              }`}
            >
              <MapPin className="w-4 h-4" />
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0e0e10] border border-[#36363c] text-[#f2f0eb] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                {pinMode ? 'Exit Pin Mode' : 'Drop Temperature POI Pin'}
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
              title={
                measureMode
                  ? 'Exit Distance / Area Measure'
                  : 'Measure Distance / Area'
              }
              aria-label="Measure Tool"
              className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
                measureMode || measurePoints.length > 0
                  ? 'bg-[#5fe3c0] border-[#5fe3c0] text-[#0b0b0c]'
                  : 'bg-[#141416] border-[#2e2e33] text-[#dcd9d3] hover:bg-[#232327] hover:text-[#f2f0eb]'
              }`}
            >
              <Ruler className="w-4 h-4" />
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0e0e10] border border-[#36363c] text-[#f2f0eb] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                {measureMode ? 'Exit Measure Tool' : 'Measure Distance & Area'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleImageryLayer}
              title={
                showImageryLayer
                  ? 'Hide Landsat Nighttime Layer (Hold Space to peek)'
                  : 'Show Landsat Nighttime Layer'
              }
              aria-label={showImageryLayer ? 'Hide Imagery Layer' : 'Show Imagery Layer'}
              className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
                showImageryLayer
                  ? 'bg-[#141416] border-[#2e2e33] text-[#dcd9d3] hover:bg-[#232327] hover:text-[#f2f0eb]'
                  : 'bg-[#5fe3c0] border-[#5fe3c0] text-[#0b0b0c]'
              }`}
            >
              {showImageryLayer ? (
                <Eye className="w-4 h-4" />
              ) : (
                <EyeOff className="w-4 h-4" />
              )}
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0e0e10] border border-[#36363c] text-[#f2f0eb] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                {showImageryLayer ? 'Hide Imagery Layer (Space: Peek)' : 'Show Imagery Layer'}
              </span>
            </button>

            <button
              type="button"
              onClick={triggerZoomToScene}
              disabled={!activeScene}
              title="Fit active scene to viewport"
              aria-label="Fit Scene"
              className="group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] bg-[#141416] border border-[#2e2e33] text-[#dcd9d3] hover:bg-[#232327] hover:text-[#f2f0eb] disabled:opacity-35 shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0e0e10] border border-[#36363c] text-[#f2f0eb] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                Fit Active Scene
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleHistogram}
              title="Toggle Distribution Histogram"
              aria-label="Histogram Tool"
              className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
                histogramOpen
                  ? 'bg-[#5fe3c0] border-[#5fe3c0] text-[#0b0b0c]'
                  : 'bg-[#141416] border-[#2e2e33] text-[#dcd9d3] hover:bg-[#232327] hover:text-[#f2f0eb]'
              }`}
            >
              <BarChart2 className="w-4 h-4" />
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0e0e10] border border-[#36363c] text-[#f2f0eb] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                Distribution Histogram
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenTimeSeries}
              title="Statistical Time Series (AOI / POI / Map Centre)"
              aria-label="Time Series Tool"
              className="group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] bg-[#141416] border border-[#2e2e33] text-[#dcd9d3] hover:bg-[#232327] hover:text-[#f2f0eb] shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer"
            >
              <TrendingUp className="w-4 h-4" />
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0e0e10] border border-[#36363c] text-[#f2f0eb] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                Statistical Time Series
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenExport}
              disabled={!rendered}
              title="Download / Export Imagery & Script"
              aria-label="Download Imagery"
              className="group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] bg-[#141416] border border-[#2e2e33] text-[#dcd9d3] hover:bg-[#232327] hover:text-[#f2f0eb] disabled:opacity-35 shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0e0e10] border border-[#36363c] text-[#f2f0eb] text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                Download / Export
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleHdMode}
              title={
                hdMode
                  ? 'HD Mode Active (higher COG overview resolution)'
                  : 'Standard Fast Streaming (click for HD resolution)'
              }
              aria-label="Toggle HD Resolution"
              className={`group relative w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border text-[11px] font-mono font-semibold shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
                hdMode
                  ? 'bg-[#5fe3c0] border-[#5fe3c0] text-[#0b0b0c]'
                  : 'bg-[#141416] border-[#2e2e33] text-[#a6a29c] hover:bg-[#232327] hover:text-[#f2f0eb]'
              }`}
            >
              HD
              <span className="hidden sm:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-[calc(100%+8px)] top-1/2 -translate-y-1/2 z-30 whitespace-nowrap bg-[#0e0e10] border border-[#36363c] text-[#f2f0eb] font-sans text-[11px] font-medium px-2 py-1 rounded-[2px] shadow-lg">
                {hdMode ? 'HD Resolution Active' : 'Switch to HD Resolution'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Peeking Status Bar */}
      {peekingBasemap && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-[2px] bg-[#5fe3c0] text-[#0b0b0c] text-xs font-semibold shadow-lg pointer-events-none">
          Peeking at {ESRI_BASEMAPS[basemap].name}
        </div>
      )}

      {/* Persistent Top-Left "Search this area" Button (highlighted when panned away from active scene) */}
      <div
        className={`absolute top-2.5 z-20 transition-all ${
          isMobile ? 'left-[92px]' : sidebarCollapsed ? 'left-14' : 'left-3'
        }`}
      >
        <button
          type="button"
          onClick={triggerSearchHere}
          disabled={searching}
          className={`h-[36px] px-2.5 sm:px-3 rounded-[2px] bg-[#141416] hover:bg-[#1c1c1f] border text-[12px] font-medium text-[#f2f0eb] shadow-[0_1px_4px_rgba(0,0,0,0.45)] flex items-center gap-1.5 sm:gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
            mapMovedFromScene
              ? 'border-[#5fe3c0]'
              : 'border-[#2e2e33] hover:border-[#44444b]'
          }`}
        >
          <Search
            className={`w-3.5 h-3.5 shrink-0 ${
              mapMovedFromScene ? 'text-[#5fe3c0]' : 'text-[#8f8c86]'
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
          className={`absolute top-14 z-20 w-48 sm:w-52 bg-[#141416] border border-[#2e2e33] rounded-[2px] p-2 shadow-xl space-y-1.5 transition-all ${
            isMobile ? 'left-2.5' : sidebarCollapsed ? 'left-14' : 'left-3'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#8f8c86] font-semibold">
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
          <div className="max-h-40 overflow-y-auto divide-y divide-[#222226] border-t border-[#222226]">
            {pinnedMarkers.map((pm, idx) => (
              <div
                key={pm.id}
                className="flex items-center justify-between text-[11px] py-1"
              >
                <span className="font-mono text-[#f2f0eb]">
                  <span className="text-[#5fe3c0] font-semibold">#{idx + 1}</span> {pm.label}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveMarker(pm.id)}
                  className="text-[#6a6761] hover:text-[#d9534f] cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom-Right Decluttered HUD: Slim Colorbar + On-Demand Pixel Readout (no permanent empty card) */}
      <div className="absolute bottom-7 right-12 sm:bottom-3 sm:right-14 z-20 flex flex-col items-end gap-1.5 pointer-events-none pb-[env(safe-area-inset-bottom)]">
        {/* Compact Pixel Readout (inside scene) or Continuous Map Cursor Coordinates (anywhere on globe) */}
        {cursorReadout ? (
          <div className="pointer-events-auto bg-[#141416]/95 border border-[#2e2e33] rounded-[2px] px-2.5 py-1.5 shadow-[0_1px_4px_rgba(0,0,0,0.45)] w-[180px] sm:w-[252px] font-mono text-[11px]">
            <div className="flex items-center justify-between gap-2">
              {cursorReadout.tempC !== null ? (
                <span className="text-[13px] font-semibold text-[#5fe3c0]">
                  {cursorReadout.tempC.toFixed(1)} °C{' '}
                  <span className="text-[10.5px] font-normal text-[#a6a29c]">
                    ({cursorReadout.tempK?.toFixed(1)} K)
                  </span>
                </span>
              ) : cursorReadout.metricValue !== null ? (
                <span className="text-[13px] font-semibold text-[#5fe3c0]">
                  {cursorReadout.metricValue.toFixed(2)} {cursorReadout.metricUnit}
                </span>
              ) : (
                <span className="text-[#f2f0eb]">DN {cursorReadout.rawDn}</span>
              )}
              <button
                type="button"
                onClick={() => setCursorReadout(null)}
                aria-label="Dismiss inspector"
                className="md:hidden p-0.5 text-[#8f8c86] hover:text-[#f2f0eb] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="flex items-center justify-between text-[10px] text-[#8f8c86] mt-0.5">
              <span>
                {cursorReadout.lat.toFixed(4)}°, {cursorReadout.lng.toFixed(4)}°
              </span>
              <span>DN {cursorReadout.rawDn}</span>
            </div>
          </div>
        ) : hoverCoords ? (
          <div className="hidden sm:flex pointer-events-none bg-[#141416]/90 border border-[#2e2e33] rounded-[2px] px-2.5 py-1 shadow-[0_1px_4px_rgba(0,0,0,0.45)] w-[252px] items-center justify-between font-mono text-[10.5px] text-[#a6a29c]">
            <span>
              {hoverCoords.lat.toFixed(4)}°, {hoverCoords.lng.toFixed(4)}°
            </span>
            <span className="text-[#6a6761]">Z{hoverCoords.zoom.toFixed(1)}</span>
          </div>
        ) : null}

        {rendered &&
          (presetMeta.isSingleBand || preset === 'swir-thermal-fusion' || preset === 'custom-math') && (
            <div className="pointer-events-auto bg-[#141416]/95 border border-[#2e2e33] rounded-[2px] px-2.5 py-1.5 shadow-[0_1px_4px_rgba(0,0,0,0.45)] w-[180px] sm:w-[252px]">
              <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#dcd9d3] mb-1">
                <span className="font-medium truncate">{presetMeta.shortLabel}</span>
                <span className="font-mono text-[9.5px] text-[#8f8c86] shrink-0">
                  {calibration.loadedFromMtl ? 'MTL' : 'L1'}
                </span>
              </div>
              <div
                className="h-2 w-full rounded-[1px] border border-[#2a2a2e]"
                style={{
                  background:
                    preset === 'swir-thermal-fusion'
                      ? 'linear-gradient(to right, rgb(8,14,28) 0%, rgb(35,66,100) 45%, rgb(63,119,173) 75%, rgb(255,110,15) 90%, rgb(255,245,160) 100%)'
                      : getColormapCssGradient(colormap),
                }}
              />
              <div className="flex justify-between text-[10px] font-mono text-[#a6a29c] mt-1">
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

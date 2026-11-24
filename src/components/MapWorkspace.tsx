import React, { useEffect, useRef, useState, useCallback } from 'react';
import maplibregl, { type ImageSource, type StyleSpecification } from 'maplibre-gl';
import {
  Crosshair,
  MapPin,
  Trash2,
  GripVertical,
  Crop,
  Maximize2,
  Search,
  Layers,
  Eye,
  EyeOff,
  X,
  Tag,
  BarChart2,
  Download,
  Zap,
  Info,
} from 'lucide-react';
import type {
  ColormapName,
  CompareMode,
  CompareRenderedTile,
  CursorReadout,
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

export const MapWorkspace: React.FC<MapWorkspaceProps> = ({
  isMobile = false,
  isLoading = false,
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
  const [placeOpen, setPlaceOpen] = useState(false);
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
    results,
    onSelectScene,
    onFinishDrawAoi,
    onAddMarker,
    onMapBoundsChanged,
    onMapCameraChange,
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
    results,
    onSelectScene,
    onFinishDrawAoi,
    onAddMarker,
    onMapBoundsChanged,
    onMapCameraChange,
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
              '#22d3ee',
              ['boolean', ['get', 'isActive'], false],
              '#f97316',
              '#38bdf8',
            ],
            'fill-opacity': [
              'case',
              ['boolean', ['get', 'isHovered'], false],
              0.12,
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
              '#22d3ee',
              ['boolean', ['get', 'isActive'], false],
              '#fb923c',
              '#38bdf8',
            ],
            'line-width': [
              'case',
              ['boolean', ['get', 'isHovered'], false],
              2.5,
              ['boolean', ['get', 'isActive'], false],
              1.75,
              1,
            ],
            'line-opacity': [
              'case',
              ['boolean', ['get', 'isHovered'], false],
              1,
              ['boolean', ['get', 'isActive'], false],
              0.85,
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
      if (!map.getLayer('aoi-box-fill')) {
        map.addLayer({
          id: 'aoi-box-fill',
          type: 'fill',
          source: 'aoi-box',
          paint: { 'fill-color': '#22d3ee', 'fill-opacity': 0.08 },
        });
      }
      if (!map.getLayer('aoi-box-line')) {
        map.addLayer({
          id: 'aoi-box-line',
          type: 'line',
          source: 'aoi-box',
          paint: {
            'line-color': '#22d3ee',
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
      applyPrimaryRaster(map);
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
      const readout = evaluatePixelAt(e.lngLat.lng, e.lngLat.lat);
      setCursorReadout(readout);
    });

    map.on('mouseout', () => {
      setCursorReadout(null);
    });

    map.on('click', (e) => {
      const { pinMode: isPin, drawingAoi: isAoi, results: list, activeScene: cur } =
        latestPropsRef.current;
      if (isAoi) return;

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
    if (juxtaposeMode === 'esri-day-satellite') return 'DAY • Esri World Imagery';
    if (juxtaposeMode === 'dual-night-spectral') {
      return `NIGHT • ${comparePresetMeta.shortLabel}`;
    }
    if (findingDaytime) return 'DAY • Matching Nearest L8/9…';
    if (compareLoading) return 'DAY • Streaming COGs…';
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
      return `DAY • ${compareRenderedTiles.length}-Tile Mosaic (${span})`;
    }
    return compareScene
      ? `DAY • ${compareScene.properties.datetime.slice(0, 10)}`
      : 'DAY • Nearest L8/9 Pass';
  })();

  return (
    <div className="relative flex-1 h-full overflow-hidden bg-[#050811]">
      {/* Borderless Top-of-Map Copernicus Loading Progress Bar */}
      <div
        role="progressbar"
        aria-label="Loading map imagery"
        aria-busy={isLoading}
        className={`absolute top-0 left-0 right-0 h-[3px] z-40 pointer-events-none overflow-hidden transition-opacity duration-300 ${
          isLoading ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="h-full w-1/2 bg-gradient-to-r from-transparent via-emerald-400 to-cyan-300 shadow-[0_0_10px_rgba(52,211,153,0.9)] animate-map-progress" />
      </div>

      {/* Primary Map Container */}
      <div
        ref={containerRef}
        className={`w-full h-full ${pinMode ? 'cursor-crosshair' : ''}`}
      />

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

          {/* Wide Draggable Curtain Handle + Attached On-Curtain Pills (Split Mode) */}
          {compareMode === 'split' ? (
            <>
              <div className="md:hidden absolute top-14 left-2.5 right-14 z-20 pointer-events-none flex items-center justify-between gap-1.5">
                <div className="px-2 py-1 rounded-md bg-[#0b101d]/92 border border-amber-500/40 text-[9.5px] font-semibold text-amber-200 truncate shadow-lg backdrop-blur">
                  ◀ {presetMeta.shortLabel}
                </div>
                <div className="px-2 py-1 rounded-md bg-[#0b101d]/92 border border-sky-400/50 text-[9.5px] font-semibold text-sky-200 truncate shadow-lg backdrop-blur">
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
                <div className="w-0.5 h-full bg-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.85)]" />

                <div className="hidden sm:block absolute top-14 right-[calc(50%+10px)] pointer-events-none px-2 py-1 rounded-md bg-[#0b101d]/92 border border-amber-500/40 text-[10px] font-semibold text-amber-200 whitespace-nowrap max-w-[235px] truncate shadow-lg backdrop-blur">
                  ◀ {presetMeta.shortLabel}
                </div>

                <div className="hidden sm:block absolute top-14 left-[calc(50%+10px)] pointer-events-none px-2 py-1 rounded-md bg-[#0b101d]/92 border border-sky-400/50 text-[10px] font-semibold text-sky-200 whitespace-nowrap max-w-[235px] truncate shadow-lg backdrop-blur">
                  {rightCurtainLabel} ▶
                </div>

                <div className="absolute top-1/2 -translate-y-1/2 w-10 h-12 md:w-8 md:h-10 rounded-full bg-slate-900/95 border-2 border-emerald-400 flex items-center justify-center shadow-xl text-emerald-300 group-hover:scale-105 transition">
                  <GripVertical className="w-4 h-4" />
                </div>
              </div>
            </>
          ) : (
            <div className="absolute top-14 left-1/2 -translate-x-1/2 z-25 pointer-events-none px-3 py-1 rounded-full bg-[#0b101d]/92 border border-emerald-500/40 text-[10.5px] font-semibold text-slate-200 shadow-lg backdrop-blur flex items-center gap-2 max-w-[92vw] truncate">
              <span className="text-amber-300 truncate">{presetMeta.shortLabel}</span>
              <span className="text-slate-500 shrink-0">↔</span>
              <span className="text-sky-300 truncate">{rightCurtainLabel}</span>
              <span className="font-mono text-emerald-300 shrink-0">
                ({Math.round(compareOpacity * 100)}%)
              </span>
            </div>
          )}
        </>
      )}

      {/* AOI Drag Drawing Overlay */}
      {drawingAoi && (
        <div
          className="absolute inset-0 z-30 cursor-crosshair bg-cyan-950/10 touch-none"
          onPointerDown={handleAoiPointerDown}
          onPointerMove={handleAoiPointerMove}
          onPointerUp={handleAoiPointerUp}
          onPointerCancel={handleAoiPointerUp}
        >
          <div className="absolute top-14 sm:top-4 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-amber-500 text-slate-950 text-xs font-semibold shadow-lg flex items-center gap-2 max-w-[92vw] pointer-events-none">
            <span className="sm:hidden truncate">Drag to draw AOI</span>
            <span className="hidden sm:inline">
              Click &amp; drag a rectangle to isolate AOI statistics and GeoTIFF crop
            </span>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setTempDrawRect(null);
                onCancelDrawAoi?.();
              }}
              className="pointer-events-auto px-2 py-0.5 rounded-full bg-slate-950/90 text-amber-300 text-[11px] font-bold hover:bg-slate-900 cursor-pointer shrink-0"
            >
              Cancel
            </button>
          </div>
          {tempDrawRect && (
            <div
              className="absolute border-2 border-cyan-300 bg-cyan-400/15 pointer-events-none"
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

      {/* Top-Right Copernicus-Style Go to Place + Layers + Tutorial Info + Right-Edge Rail */}
      <div
        ref={layersPopoverRef}
        className="absolute top-2.5 right-2.5 z-25 flex flex-col items-end gap-2"
      >
        <div className="flex items-center gap-1.5">
          {/* Desktop Go to Place Search Bar (Copernicus Browser location-search-box) */}
          <div ref={placeBoxRef} className="hidden sm:block relative">
            <form
              onSubmit={handlePlaceSubmit}
              className="flex items-center gap-1.5 bg-[#0b101d]/92 border border-slate-700/90 focus-within:border-emerald-400/80 backdrop-blur-md rounded-lg px-2.5 h-[34px] shadow-xl transition"
            >
              <Search className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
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
                className="w-32 lg:w-40 focus:w-48 transition-all bg-transparent text-[11px] text-slate-100 placeholder:text-slate-400 focus:outline-none"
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
                  className="text-slate-500 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
              {placeSearching && (
                <span className="text-[10px] font-mono text-emerald-300">…</span>
              )}
            </form>

            {(placeResults.length > 0 || placeError) && (
              <div className="absolute right-0 mt-1.5 w-64 max-h-56 overflow-y-auto bg-[#0b101d]/96 border border-slate-700/90 backdrop-blur-xl rounded-lg shadow-2xl divide-y divide-slate-800/80 z-30">
                {placeError && (
                  <div className="px-3 py-2 text-[11px] text-rose-300">{placeError}</div>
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
                    className="w-full text-left px-3 py-2 hover:bg-slate-800/80 transition cursor-pointer"
                  >
                    <div className="text-[11px] font-medium text-slate-100 truncate">
                      {hit.displayName}
                    </div>
                    <div className="text-[9.5px] font-mono text-slate-400">
                      {hit.lat.toFixed(3)}°, {hit.lng.toFixed(3)}°
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 bg-[#0b101d]/92 border border-slate-700/90 backdrop-blur-md rounded-lg p-1 shadow-xl">
            <button
              type="button"
              onClick={() => {
                setPlaceOpen((v) => !v);
                setLayersOpen(false);
              }}
              aria-label="Go to Place"
              title="Go to Place"
              className={`sm:hidden flex items-center justify-center p-1 rounded text-[11px] font-medium transition cursor-pointer ${
                placeOpen
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-emerald-400 hover:bg-slate-800'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
            </button>

            <div className="sm:hidden w-px h-4 bg-slate-700/80" />

            <button
              type="button"
              onClick={onToggleImageryLayer}
              title={
                showImageryLayer
                  ? 'Hide Landsat Nighttime Layer (reveal Esri Basemap)'
                  : 'Show Landsat Nighttime Layer'
              }
              className={`flex items-center gap-1.5 px-1.5 sm:px-2 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
                showImageryLayer
                  ? 'text-cyan-200 hover:bg-slate-800'
                  : 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
              }`}
            >
              {showImageryLayer ? (
                <Eye className="w-3.5 h-3.5 text-cyan-400" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span className="hidden sm:inline">{showImageryLayer ? 'Imagery On' : 'Hidden'}</span>
            </button>

            <div className="hidden sm:block w-px h-4 bg-slate-700/80" />

            <button
              type="button"
              onMouseDown={() => setPeekingBasemap(true)}
              onMouseUp={() => setPeekingBasemap(false)}
              onMouseLeave={() => setPeekingBasemap(false)}
              onTouchStart={() => setPeekingBasemap(true)}
              onTouchEnd={() => setPeekingBasemap(false)}
              onTouchCancel={() => setPeekingBasemap(false)}
              title="Press and hold (or hold Spacebar) to peek at the Esri Basemap underneath"
              className={`hidden sm:inline-flex px-2 py-1 rounded text-[11px] font-medium transition cursor-pointer touch-none select-none ${
                peekingBasemap
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Hold to Peek
            </button>

            <div className="w-px h-4 bg-slate-700/80" />

            <button
              type="button"
              onClick={() => {
                setLayersOpen((v) => !v);
                setPlaceOpen(false);
              }}
              aria-label="Layers"
              title="Open Layers, Labels, Outlines & Basemap Selector"
              className={`flex items-center gap-1.5 px-1.5 sm:px-2.5 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                layersOpen
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  : 'text-slate-100 hover:bg-slate-800'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Layers</span>
            </button>
          </div>

          {/* Top-Right Corner i Tutorial Button */}
          <button
            type="button"
            onClick={onOpenTutorial}
            aria-label="Tutorial & Guide"
            title="How to use NightSight (Tutorial)"
            className="h-[34px] w-[34px] flex items-center justify-center rounded-lg bg-[#0b101d]/92 border border-slate-700/90 hover:border-cyan-400/70 hover:bg-slate-800 text-cyan-300 shadow-xl backdrop-blur-md transition cursor-pointer shrink-0"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>

        {/* Mobile Go to Place Expandable Popover */}
        {placeOpen && (
          <div className="sm:hidden w-[min(calc(100vw-1.25rem),20rem)] bg-[#0b101d]/96 border border-slate-700/90 backdrop-blur-xl rounded-xl p-2.5 shadow-2xl space-y-2 text-xs">
            <form onSubmit={handlePlaceSubmit} className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-emerald-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={placeQuery}
                  onChange={(e) => setPlaceQuery(e.target.value)}
                  placeholder="Go to Place or lat, lon…"
                  autoFocus
                  className="w-full bg-slate-950 border border-slate-700 rounded pl-7 pr-2 py-1.5 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                />
              </div>
              <button
                type="submit"
                disabled={placeSearching}
                className="px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer shrink-0"
              >
                {placeSearching ? '…' : 'Go'}
              </button>
            </form>
            {placeError && <p className="text-[11px] text-rose-300">{placeError}</p>}
            {placeResults.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded border border-slate-800 bg-slate-950 divide-y divide-slate-800/80">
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
                    className="w-full text-left px-2.5 py-1.5 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <div className="text-[11px] font-medium text-slate-100 truncate">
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
          <div className="w-[min(calc(100vw-1.25rem),20rem)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto bg-[#0b101d]/96 border border-slate-700/90 backdrop-blur-xl rounded-xl p-3.5 shadow-2xl space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                Map Layers &amp; Basemap
              </span>
              <span className="text-[10px] font-mono text-slate-400 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
                Space: Peek
              </span>
            </div>

            {/* Active Overlays */}
            <div className="space-y-2.5">
              {/* Landsat Nighttime Layer */}
              <div className="rounded-lg bg-slate-900/75 border border-slate-800 p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 font-semibold text-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showImageryLayer}
                      onChange={onToggleImageryLayer}
                      className="rounded accent-cyan-400 cursor-pointer"
                    />
                    <span>Landsat Nighttime Layer</span>
                  </label>
                  <span className="font-mono text-[10px] text-cyan-300">
                    {showImageryLayer ? `${Math.round(opacity * 100)}%` : 'OFF'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-400">Opacity</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={opacity}
                    disabled={!showImageryLayer}
                    onChange={(e) => onChangeOpacity(Number(e.target.value))}
                    className="flex-1 accent-cyan-400 cursor-pointer disabled:opacity-40"
                  />
                </div>
              </div>

              {/* Place Labels & Borders */}
              <div className="rounded-lg bg-slate-900/75 border border-slate-800 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 font-semibold text-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showLabelsOverlay}
                      onChange={onToggleLabelsOverlay}
                      className="rounded accent-cyan-400 cursor-pointer"
                    />
                    <Tag className="w-3.5 h-3.5 text-sky-400" />
                    <span>Place Labels &amp; Borders</span>
                  </label>
                </div>
                {ESRI_BASEMAPS[basemap].referenceTileUrl || ESRI_BASEMAPS[basemap].vectorStyleUrl ? (
                  <label className="flex items-center justify-between pl-5 text-[11px] text-slate-400 cursor-pointer">
                    <span>Render labels above imagery</span>
                    <input
                      type="checkbox"
                      checked={labelsAboveImagery}
                      disabled={!showLabelsOverlay}
                      onChange={onToggleLabelsAboveImagery}
                      className="rounded accent-cyan-400 cursor-pointer disabled:opacity-40"
                    />
                  </label>
                ) : (
                  <p className="pl-5 text-[10px] text-slate-500">
                    Labels built into {ESRI_BASEMAPS[basemap].shortName} base tiles
                  </p>
                )}
              </div>

              {/* Scene Footprints */}
              <div className="rounded-lg bg-slate-900/75 border border-slate-800 p-2.5 space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-200">Scene Outlines</div>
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
                      className={`py-1 px-1.5 rounded text-[10px] font-medium border transition cursor-pointer ${
                        footprintMode === opt.id
                          ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                          : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Basemap 3-Column Selector */}
            <div className="space-y-1.5 pt-0.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Basemap (Dark OSM &amp; Esri)
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {Object.values(ESRI_BASEMAPS).map((bm) => {
                  const selected = bm.id === basemap;
                  return (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() => onSelectBasemap(bm.id)}
                      className={`flex flex-col items-start gap-1.5 p-2 rounded-lg border text-left transition cursor-pointer ${
                        selected
                          ? 'bg-cyan-500/15 border-cyan-400/70 text-white'
                          : 'bg-slate-900/70 border-slate-800 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <span
                        className={`w-full h-3.5 rounded-sm bg-gradient-to-br border border-white/20 ${
                          BASEMAP_SWATCHES[bm.id]
                        }`}
                      />
                      <span className="text-[10.5px] font-medium leading-tight">{bm.shortName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Copernicus Controls.jsx Vertical Right-Edge Action Rail (AOI, POI, Histogram, Download, HD) */}
        <div className="flex items-start gap-2">
          {histogramOpen && (
            <div className="w-[min(calc(100vw-4.5rem),18rem)] max-h-[calc(100dvh-9rem)] overflow-y-auto bg-[#0b101d]/95 border border-slate-700/90 backdrop-blur-xl rounded-xl p-3 shadow-2xl space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-200 border-b border-slate-800 pb-1.5">
                <span className="flex items-center gap-1.5">
                  <BarChart2 className="w-3.5 h-3.5 text-emerald-400" />
                  {aoiBbox ? 'AOI Histogram' : 'Scene Histogram'}
                </span>
                <button
                  type="button"
                  onClick={onToggleHistogram}
                  className="text-slate-400 hover:text-white cursor-pointer"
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
                <p className="text-[11px] text-slate-400 py-3 text-center">
                  Load a scene to inspect pixel distribution.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1 bg-[#0b101d]/92 border border-slate-700/90 backdrop-blur-md rounded-lg p-1 shadow-xl">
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
              className={`p-2 rounded transition cursor-pointer ${
                drawingAoi || aoiBbox
                  ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white border border-transparent'
              }`}
            >
              <Crop className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setPinMode((v) => !v)}
              disabled={!activeScene}
              title={
                pinMode
                  ? 'Click map to drop thermal pin (click again to exit)'
                  : 'Drop Temperature POI Pin on Map'
              }
              aria-label="POI Thermal Pin Tool"
              className={`p-2 rounded transition cursor-pointer disabled:opacity-35 ${
                pinMode
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <MapPin className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleHistogram}
              title="Toggle Distribution Histogram"
              aria-label="Histogram Tool"
              className={`p-2 rounded transition cursor-pointer ${
                histogramOpen
                  ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white border border-transparent'
              }`}
            >
              <BarChart2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenExport}
              disabled={!rendered}
              title="Download / Export Imagery & Script"
              aria-label="Download Imagery"
              className="p-2 rounded text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>

            <div className="h-px bg-slate-800 my-0.5" />

            <button
              type="button"
              onClick={onToggleHdMode}
              title={
                hdMode
                  ? 'HD Mode Active (higher COG overview resolution)'
                  : 'Standard Fast Streaming (click for HD resolution)'
              }
              aria-label="Toggle HD Resolution"
              className={`px-1.5 py-1.5 rounded text-[10px] font-mono font-bold transition cursor-pointer flex items-center justify-center gap-0.5 ${
                hdMode
                  ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100 border border-transparent'
              }`}
            >
              <Zap className="w-3 h-3" />
              <span>HD</span>
            </button>
          </div>
        </div>
      </div>

      {/* Peeking Status Pill */}
      {peekingBasemap && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-amber-500 text-slate-950 text-xs font-bold shadow-xl pointer-events-none">
          Peeking at {ESRI_BASEMAPS[basemap].name} (release to restore imagery)
        </div>
      )}

      {/* Top-Left Compact Map Action Bar */}
      <div
        className={`absolute top-2.5 z-20 flex items-center gap-1 sm:gap-1.5 bg-[#0b101d]/92 border backdrop-blur-md rounded-full px-1.5 sm:px-2.5 py-1 shadow-xl transition-all ${
          mapMovedFromScene
            ? 'border-emerald-400/80 shadow-[0_0_16px_rgba(16,185,129,0.45)]'
            : 'border-slate-700/80'
        } ${isMobile ? 'left-[72px]' : sidebarCollapsed ? 'left-14' : 'left-3'}`}
      >
        <button
          type="button"
          onClick={triggerSearchHere}
          disabled={searching}
          className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer disabled:opacity-60 ${
            mapMovedFromScene && !searching
              ? 'bg-emerald-600/90 hover:bg-emerald-500 text-white font-semibold'
              : 'text-emerald-200 hover:bg-emerald-500/20'
          }`}
        >
          <Search
            className={`w-3.5 h-3.5 ${
              mapMovedFromScene && !searching ? 'text-white' : 'text-emerald-400'
            }`}
          />
          <span className="sm:hidden">{searching ? '…' : 'Search'}</span>
          <span className="hidden sm:inline">
            {searching
              ? 'Searching STAC…'
              : mapMovedFromScene
                ? 'Search This Area'
                : 'Search Here'}
          </span>
        </button>

        {activeScene && (
          <>
            <div className="w-px h-4 bg-slate-700" />
            <button
              type="button"
              onClick={triggerZoomToScene}
              className="flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-full text-[11px] font-medium text-slate-200 hover:bg-slate-800 transition cursor-pointer"
            >
              <Maximize2 className="w-3 h-3 text-slate-400" />
              <span className="sm:hidden">Fit</span>
              <span className="hidden sm:inline">Fit Scene</span>
            </button>
          </>
        )}
      </div>

      {/* Pinned Thermal POIs Summary List */}
      {pinnedMarkers.length > 0 && (
        <div
          className={`absolute top-14 z-20 w-48 sm:w-52 bg-[#0b101d]/92 border border-slate-700/80 backdrop-blur rounded-lg p-2 shadow-xl space-y-1.5 transition-all ${
            isMobile ? 'left-2.5' : sidebarCollapsed ? 'left-14' : 'left-3'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
            <span>Pinned Points ({pinnedMarkers.length})</span>
            <button
              type="button"
              onClick={onClearMarkers}
              className="text-rose-400 hover:text-rose-300 flex items-center gap-0.5 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1">
            {pinnedMarkers.map((pm, idx) => (
              <div
                key={pm.id}
                className="flex items-center justify-between text-[11px] bg-slate-900/90 rounded px-2 py-1 border border-slate-800"
              >
                <span className="font-mono text-slate-200">
                  <span className="text-cyan-400 font-bold">#{idx + 1}</span> {pm.label}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveMarker(pm.id)}
                  className="text-slate-500 hover:text-rose-400 cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom-Right Floating Colorbar Legend + Live Pixel Inspector (left of bottom-right zoom buttons) */}
      <div className="absolute bottom-7 right-12 sm:bottom-4 sm:right-14 z-20 flex flex-col items-end gap-1.5 sm:gap-2 pointer-events-none pb-[env(safe-area-inset-bottom)]">
        {rendered &&
          (presetMeta.isSingleBand || preset === 'swir-thermal-fusion' || preset === 'custom-math') && (
            <div className="pointer-events-auto bg-[#0b101d]/92 border border-slate-700/80 backdrop-blur-md rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2 shadow-2xl w-[185px] sm:w-72">
              <div className="flex items-center justify-between text-[10px] text-slate-300 mb-1">
                <span className="font-semibold truncate">{presetMeta.shortLabel}</span>
                <span className="hidden sm:inline font-mono text-slate-400">
                  {rendered.width}×{rendered.height} px • {upsampling === 'bicubic' ? 'Bicubic' : 'Nearest'} • {calibration.loadedFromMtl ? 'MTL Calibrated' : 'L1 Planck'}
                </span>
              </div>
              <div
                className="h-2.5 w-full rounded-sm border border-slate-700"
                style={{
                  background:
                    preset === 'swir-thermal-fusion'
                      ? 'linear-gradient(to right, rgb(8,14,28) 0%, rgb(35,66,100) 45%, rgb(63,119,173) 75%, rgb(255,110,15) 90%, rgb(255,245,160) 100%)'
                      : getColormapCssGradient(colormap),
                }}
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-300 mt-1">
                <span>
                  {minVal.toFixed(1)} {rendered.stats.unit}
                  {rendered.stats.unit === '°C' ? ` (${(minVal + 273.15).toFixed(0)}K)` : ''}
                </span>
                <span>
                  {((minVal + maxVal) / 2).toFixed(1)} {rendered.stats.unit}
                </span>
                <span>
                  {maxVal.toFixed(1)} {rendered.stats.unit}
                  {rendered.stats.unit === '°C' ? ` (${(maxVal + 273.15).toFixed(0)}K)` : ''}
                </span>
              </div>
            </div>
          )}

        {/* Live Pixel Inspector HUD */}
        {isMobile && !cursorReadout ? (
          <div className="pointer-events-auto bg-[#0b101d]/92 border border-slate-700/80 backdrop-blur-md rounded-lg px-2.5 py-1.5 shadow-xl text-[10px] text-slate-300 flex items-center gap-1.5">
            <Crosshair className="w-3 h-3 text-cyan-400 shrink-0" />
            <span>Tap scene to inspect °C / DN</span>
          </div>
        ) : (
          <div className="pointer-events-auto bg-[#0b101d]/92 border border-slate-700/80 backdrop-blur-md rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2 shadow-2xl w-[185px] sm:w-72">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              <span className="flex items-center gap-1">
                <Crosshair className="w-3 h-3 text-cyan-400" />
                Live Pixel Inspector
              </span>
              <div className="flex items-center gap-1.5">
                {aoiBbox && (
                  <span className="flex items-center gap-1 text-cyan-300">
                    <Crop className="w-3 h-3" /> AOI Active
                  </span>
                )}
                {cursorReadout && (
                  <button
                    type="button"
                    onClick={() => setCursorReadout(null)}
                    aria-label="Dismiss inspector"
                    className="md:hidden p-0.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {cursorReadout ? (
              <div className="space-y-1 text-[11px] font-mono">
                <div className="flex justify-between text-slate-300">
                  <span>
                    {cursorReadout.lat.toFixed(4)}°, {cursorReadout.lng.toFixed(4)}°
                  </span>
                  <span className="text-slate-400">EPSG:{cursorReadout.epsg}</span>
                </div>

                {cursorReadout.tempC !== null ? (
                  <div className="flex items-baseline justify-between bg-slate-900/90 border border-slate-800 rounded px-2 py-1">
                    <span className="text-lg font-bold text-orange-400">
                      {cursorReadout.tempC.toFixed(2)} °C
                    </span>
                    <span className="text-xs text-slate-300">
                      {cursorReadout.tempK?.toFixed(2)} K
                    </span>
                  </div>
                ) : cursorReadout.metricValue !== null ? (
                  <div className="flex items-baseline justify-between bg-slate-900/90 border border-slate-800 rounded px-2 py-1">
                    <span className="text-sm font-bold text-cyan-300">
                      {cursorReadout.metricValue.toFixed(2)} {cursorReadout.metricUnit}
                    </span>
                    <span className="text-[10px] text-slate-400">DN: {cursorReadout.rawDn}</span>
                  </div>
                ) : null}

                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Raw DN: {cursorReadout.rawDn}</span>
                  {cursorReadout.radiance !== null && (
                    <span>Lλ: {cursorReadout.radiance.toFixed(3)} W/m²·sr·µm</span>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Hover or tap over the Landsat scene to inspect calibrated Brightness Temp (°C / K),
                Radiance, &amp; DN.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

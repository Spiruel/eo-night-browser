import React, { useEffect, useRef, useState, useCallback } from 'react';
import maplibregl, { type ImageSource, type StyleSpecification } from 'maplibre-gl';
import {
  Crosshair,
  MapPin,
  Trash2,
  Sun,
  Moon,
  GripVertical,
  Crop,
  Maximize2,
  Search,
  Layers,
  Eye,
  EyeOff,
  SplitSquareHorizontal,
  Play,
  Pause,
  X,
  Sparkles,
  Tag,
} from 'lucide-react';
import type {
  ColormapName,
  CursorReadout,
  EsriBasemapId,
  FootprintDisplayMode,
  JuxtaposeMode,
  MtlCalibration,
  PinnedMarker,
  RenderedSceneOutput,
  StacItem,
  VisualizationPresetId,
} from '../types/landsat';
import { ESRI_BASEMAPS, VISUALIZATION_PRESETS } from '../constants/basemaps';
import { getColormapCssGradient } from '../utils/colormaps';
import { getSceneCornerCoordinates, lngLatToRasterPixel } from '../utils/projection';
import { dnToCelsius, dnToKelvin, dnToRadiance } from '../utils/calibration';

interface MapWorkspaceProps {
  sidebarCollapsed?: boolean;
  basemap: EsriBasemapId;
  onSelectBasemap: (id: EsriBasemapId) => void;
  viewTarget: { center: [number, number]; zoom: number; seq: number };
  results: StacItem[];
  activeScene: StacItem | null;
  calibration: MtlCalibration;
  rendered: RenderedSceneOutput | null;
  preset: VisualizationPresetId;
  colormap: ColormapName;
  minVal: number;
  maxVal: number;
  opacity: number;
  onChangeOpacity: (o: number) => void;
  showImageryLayer: boolean;
  onToggleImageryLayer: () => void;
  showLabelsOverlay: boolean;
  onToggleLabelsOverlay: () => void;
  labelsAboveImagery: boolean;
  onToggleLabelsAboveImagery: () => void;
  footprintMode: FootprintDisplayMode;
  onChangeFootprintMode: (mode: FootprintDisplayMode) => void;
  onSelectScene: (item: StacItem) => void;
  onMapBoundsChanged: (bbox: [number, number, number, number]) => void;
  onSearchHere: (bbox: [number, number, number, number]) => void;
  // AOI drawing
  drawingAoi: boolean;
  onFinishDrawAoi: (bbox: [number, number, number, number]) => void;
  aoiBbox: [number, number, number, number] | null;
  // Juxtapose / Swipe mode
  swipeEnabled: boolean;
  onToggleSwipe: () => void;
  juxtaposeMode: JuxtaposeMode;
  onChangeJuxtaposeMode: (mode: JuxtaposeMode) => void;
  compareScene: StacItem | null;
  daytimeCandidates: StacItem[];
  onSelectCompareScene: (item: StacItem) => void;
  compareRendered: RenderedSceneOutput | null;
  compareLoading?: boolean;
  comparePreset: VisualizationPresetId;
  onChangeComparePreset: (p: VisualizationPresetId) => void;
  onAutoFindDaytime: () => void;
  findingDaytime: boolean;
  // Markers
  pinnedMarkers: PinnedMarker[];
  onAddMarker: (marker: PinnedMarker) => void;
  onRemoveMarker: (id: string) => void;
  onClearMarkers: () => void;
}

const BASEMAP_SWATCHES: Record<EsriBasemapId, string> = {
  'dark-gray': 'from-slate-800 to-slate-950',
  'world-imagery': 'from-emerald-700 via-sky-800 to-amber-900',
  terrain: 'from-stone-400 via-emerald-600 to-sky-400',
  ocean: 'from-sky-700 to-blue-950',
};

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
  mode: FootprintDisplayMode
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
  rasterLayerId: string,
  topBoundaryLayerId?: string
): void {
  const cfg = ESRI_BASEMAPS[basemapId];

  if (map.getLayer('esri-base-layer')) map.removeLayer('esri-base-layer');
  if (map.getSource('esri-base')) map.removeSource('esri-base');
  if (map.getLayer('esri-ref-layer')) map.removeLayer('esri-ref-layer');
  if (map.getSource('esri-ref')) map.removeSource('esri-ref');

  const rasterExists = Boolean(map.getLayer(rasterLayerId));
  const boundaryExists = Boolean(topBoundaryLayerId && map.getLayer(topBoundaryLayerId));
  const baseBeforeId = rasterExists
    ? rasterLayerId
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
      !labelsAboveRaster && rasterExists
        ? rasterLayerId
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
  sidebarCollapsed = false,
  basemap,
  onSelectBasemap,
  viewTarget,
  results,
  activeScene,
  calibration,
  rendered,
  preset,
  colormap,
  minVal,
  maxVal,
  opacity,
  onChangeOpacity,
  showImageryLayer,
  onToggleImageryLayer,
  showLabelsOverlay,
  onToggleLabelsOverlay,
  labelsAboveImagery,
  onToggleLabelsAboveImagery,
  footprintMode,
  onChangeFootprintMode,
  onSelectScene,
  onMapBoundsChanged,
  onSearchHere,
  drawingAoi,
  onFinishDrawAoi,
  aoiBbox,
  swipeEnabled,
  onToggleSwipe,
  juxtaposeMode,
  onChangeJuxtaposeMode,
  compareScene,
  daytimeCandidates,
  onSelectCompareScene,
  compareRendered,
  compareLoading = false,
  comparePreset,
  onChangeComparePreset,
  onAutoFindDaytime,
  findingDaytime,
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

  const layersPopoverRef = useRef<HTMLDivElement>(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [peekingBasemap, setPeekingBasemap] = useState(false);

  const [swipePct, setSwipePct] = useState(50);
  const [draggingSwipe, setDraggingSwipe] = useState(false);
  const [autoSweep, setAutoSweep] = useState(false);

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
    calibration,
    rendered,
    preset,
    opacity,
    effectiveOpacity,
    showLabelsOverlay,
    labelsAboveImagery,
    footprintMode,
    juxtaposeMode,
    compareScene,
    compareRendered,
    drawingAoi,
    pinMode,
    results,
    onSelectScene,
    onFinishDrawAoi,
    onAddMarker,
    onMapBoundsChanged,
  });
  latestPropsRef.current = {
    activeScene,
    calibration,
    rendered,
    preset,
    opacity,
    effectiveOpacity,
    showLabelsOverlay,
    labelsAboveImagery,
    footprintMode,
    juxtaposeMode,
    compareScene,
    compareRendered,
    drawingAoi,
    pinMode,
    results,
    onSelectScene,
    onFinishDrawAoi,
    onAddMarker,
    onMapBoundsChanged,
  };

  const markerInstancesRef = useRef<maplibregl.Marker[]>([]);

  // Close Layers Popover on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (layersPopoverRef.current && !layersPopoverRef.current.contains(e.target as Node)) {
        setLayersOpen(false);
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

  // Auto-Sweep animation for Juxtapose curtain
  useEffect(() => {
    if (!swipeEnabled || !autoSweep) return;
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      const pct = 50 + 32 * Math.sin(elapsed * 1.35);
      setSwipePct(pct);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [swipeEnabled, autoSweep]);

  useEffect(() => {
    if (!swipeEnabled && autoSweep) {
      setAutoSweep(false);
    }
  }, [swipeEnabled, autoSweep]);

  // Compute pixel readout for any lngLat
  const evaluatePixelAt = useCallback((lng: number, lat: number): CursorReadout | null => {
    const { activeScene: scene, rendered: ren, calibration: cal, preset: pr } =
      latestPropsRef.current;
    if (!scene || !ren) return null;

    const px = lngLatToRasterPixel(lng, lat, scene, ren.width, ren.height);
    if (!px) return null;

    const idx = px.row * ren.width + px.col;
    const rawDn = ren.primaryRawDn ? ren.primaryRawDn[idx] : 0;
    if (rawDn === 0 && !ren.valuesGrid) return null;

    const metricVal = ren.valuesGrid ? ren.valuesGrid[idx] : null;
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

    if (rawDn === 0 && (metricVal === null || !Number.isFinite(metricVal))) {
      return null;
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
      metricUnit: ren.stats.unit,
    };
  }, []);

  // Initialize Primary MapLibre Map
  useEffect(() => {
    if (!containerRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildEsriStyle(basemap),
      center: viewTarget.center,
      zoom: viewTarget.zoom,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');

    map.on('load', () => {
      mapLoadedRef.current = true;

      // Footprint layer
      map.addSource('stac-footprints', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'footprints-fill',
        type: 'fill',
        source: 'stac-footprints',
        paint: {
          'fill-color': [
            'case',
            ['boolean', ['get', 'isActive'], false],
            '#f97316',
            '#38bdf8',
          ],
          'fill-opacity': [
            'case',
            ['boolean', ['get', 'isActive'], false],
            0.03,
            0.02,
          ],
        },
      });
      map.addLayer({
        id: 'footprints-line',
        type: 'line',
        source: 'stac-footprints',
        paint: {
          'line-color': [
            'case',
            ['boolean', ['get', 'isActive'], false],
            '#fb923c',
            '#38bdf8',
          ],
          'line-width': [
            'case',
            ['boolean', ['get', 'isActive'], false],
            1.75,
            1,
          ],
          'line-opacity': [
            'case',
            ['boolean', ['get', 'isActive'], false],
            0.85,
            0.35,
          ],
        },
      });

      // AOI layer
      map.addSource('aoi-box', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'aoi-box-fill',
        type: 'fill',
        source: 'aoi-box',
        paint: { 'fill-color': '#22d3ee', 'fill-opacity': 0.08 },
      });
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

      // Apply initial label visibility
      if (map.getLayer('esri-ref-layer')) {
        map.setLayoutProperty(
          'esri-ref-layer',
          'visibility',
          latestPropsRef.current.showLabelsOverlay ? 'visible' : 'none'
        );
      }

      // Sync footprints that arrived before map 'load'
      const src = map.getSource('stac-footprints') as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData({
          type: 'FeatureCollection',
          features: filterFootprintFeatures(
            latestPropsRef.current.results,
            latestPropsRef.current.activeScene,
            latestPropsRef.current.footprintMode
          ),
        });
      }

      const b = map.getBounds();
      latestPropsRef.current.onMapBoundsChanged([
        b.getWest(),
        b.getSouth(),
        b.getEast(),
        b.getNorth(),
      ]);
    });

    map.on('moveend', () => {
      const b = map.getBounds();
      latestPropsRef.current.onMapBoundsChanged([
        b.getWest(),
        b.getSouth(),
        b.getEast(),
        b.getNorth(),
      ]);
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
          if (found) latestPropsRef.current.onSelectScene(found);
        }
      }
    });

    mapRef.current = map;

    return () => {
      mapLoadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update Primary Basemap & Reference Labels Layering
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;

    applyBasemapLayersToMap(
      map,
      basemap,
      showLabelsOverlay,
      labelsAboveImagery,
      'active-raster-layer',
      'footprints-fill'
    );
  }, [basemap, showLabelsOverlay, labelsAboveImagery]);

  // Fast toggle/reorder for Labels without recreating tile sources when only visibility/order changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    if (map.getLayer('esri-ref-layer')) {
      map.setLayoutProperty(
        'esri-ref-layer',
        'visibility',
        showLabelsOverlay ? 'visible' : 'none'
      );
      const beforeId =
        !labelsAboveImagery && map.getLayer('active-raster-layer')
          ? 'active-raster-layer'
          : map.getLayer('footprints-fill')
            ? 'footprints-fill'
            : undefined;
      map.moveLayer('esri-ref-layer', beforeId);
    }

    const cmap = compareMapRef.current;
    if (cmap && compareLoadedRef.current && cmap.getLayer('esri-ref-layer')) {
      cmap.setLayoutProperty(
        'esri-ref-layer',
        'visibility',
        showLabelsOverlay ? 'visible' : 'none'
      );
      const cBefore =
        !labelsAboveImagery && cmap.getLayer('compare-raster-layer')
          ? 'compare-raster-layer'
          : undefined;
      cmap.moveLayer('esri-ref-layer', cBefore);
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
      features: filterFootprintFeatures(results, activeScene, footprintMode),
    });
  }, [results, activeScene, footprintMode]);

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
    if (!map) return;

    const applyRaster = () => {
      if (!activeScene || !rendered) {
        if (map.getLayer('active-raster-layer')) map.removeLayer('active-raster-layer');
        if (map.getSource('active-raster-source')) map.removeSource('active-raster-source');
        return;
      }

      const coordinates = getSceneCornerCoordinates(activeScene);
      const existing = map.getSource('active-raster-source') as ImageSource | undefined;
      const targetOpacity = latestPropsRef.current.effectiveOpacity;

      if (existing) {
        existing.updateImage({
          url: rendered.dataUrl,
          coordinates,
        });
      } else {
        const refLayer = map.getLayer('esri-ref-layer');
        const beforeId =
          latestPropsRef.current.labelsAboveImagery && refLayer
            ? 'esri-ref-layer'
            : map.getLayer('footprints-fill')
              ? 'footprints-fill'
              : undefined;

        map.addSource('active-raster-source', {
          type: 'image',
          url: rendered.dataUrl,
          coordinates,
        });
        map.addLayer(
          {
            id: 'active-raster-layer',
            type: 'raster',
            source: 'active-raster-source',
            paint: {
              'raster-fade-duration': 0,
              'raster-opacity': targetOpacity,
              'raster-resampling': 'nearest',
            },
          },
          beforeId
        );
      }

      if (map.getLayer('active-raster-layer')) {
        map.setPaintProperty('active-raster-layer', 'raster-opacity', targetOpacity);
      }
    };

    if (mapLoadedRef.current) {
      applyRaster();
    } else {
      map.once('load', applyRaster);
    }
  }, [activeScene, rendered, effectiveOpacity]);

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

  // Synchronized Secondary Comparison Map (Juxtapose Split-Screen)
  useEffect(() => {
    if (!swipeEnabled) {
      if (compareMapRef.current) {
        compareLoadedRef.current = false;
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

    const cmap = new maplibregl.Map({
      container: compareContainerRef.current,
      style: buildEsriStyle(initBasemap),
      center: initCenter,
      zoom: initZoom,
      attributionControl: false,
    });

    cmap.on('load', () => {
      compareLoadedRef.current = true;
      const {
        juxtaposeMode: jMode,
        compareScene: cs,
        compareRendered: cr,
        opacity: op,
        showLabelsOverlay: sLbl,
        labelsAboveImagery: lblTop,
      } = latestPropsRef.current;

      if (cmap.getLayer('esri-ref-layer')) {
        cmap.setLayoutProperty('esri-ref-layer', 'visibility', sLbl ? 'visible' : 'none');
      }

      if (jMode !== 'esri-day-satellite' && cs && cr) {
        const coords = getSceneCornerCoordinates(cs);
        if (!cmap.getSource('compare-raster-source')) {
          const beforeId =
            lblTop && cmap.getLayer('esri-ref-layer') ? 'esri-ref-layer' : undefined;
          cmap.addSource('compare-raster-source', {
            type: 'image',
            url: cr.dataUrl,
            coordinates: coords,
          });
          cmap.addLayer(
            {
              id: 'compare-raster-layer',
              type: 'raster',
              source: 'compare-raster-source',
              paint: {
                'raster-fade-duration': 0,
                'raster-opacity': op,
                'raster-resampling': 'nearest',
              },
            },
            beforeId
          );
        }
      }
    });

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

    compareMapRef.current = cmap;

    return () => {
      compareLoadedRef.current = false;
      cmap.remove();
      compareMapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swipeEnabled]);

  // Update Secondary Map Basemap when juxtaposeMode or basemap changes
  useEffect(() => {
    const cmap = compareMapRef.current;
    if (!swipeEnabled || !cmap || !compareLoadedRef.current) return;

    const targetBasemap: EsriBasemapId =
      juxtaposeMode === 'esri-day-satellite' ? 'world-imagery' : basemap;

    applyBasemapLayersToMap(
      cmap,
      targetBasemap,
      showLabelsOverlay,
      labelsAboveImagery,
      'compare-raster-layer'
    );
  }, [swipeEnabled, juxtaposeMode, basemap, showLabelsOverlay, labelsAboveImagery]);

  // Update Secondary Map's Rendered Scene Image
  useEffect(() => {
    const cmap = compareMapRef.current;
    if (!swipeEnabled || !cmap) return;

    const applyCompare = () => {
      if (juxtaposeMode === 'esri-day-satellite' || !compareScene || !compareRendered) {
        if (cmap.getLayer('compare-raster-layer')) cmap.removeLayer('compare-raster-layer');
        if (cmap.getSource('compare-raster-source')) cmap.removeSource('compare-raster-source');
        return;
      }
      const coords = getSceneCornerCoordinates(compareScene);
      const existing = cmap.getSource('compare-raster-source') as ImageSource | undefined;
      if (existing) {
        existing.updateImage({ url: compareRendered.dataUrl, coordinates: coords });
      } else {
        const beforeId =
          latestPropsRef.current.labelsAboveImagery && cmap.getLayer('esri-ref-layer')
            ? 'esri-ref-layer'
            : undefined;
        cmap.addSource('compare-raster-source', {
          type: 'image',
          url: compareRendered.dataUrl,
          coordinates: coords,
        });
        cmap.addLayer(
          {
            id: 'compare-raster-layer',
            type: 'raster',
            source: 'compare-raster-source',
            paint: {
              'raster-fade-duration': 0,
              'raster-opacity': opacity,
              'raster-resampling': 'nearest',
            },
          },
          beforeId
        );
      }
      if (cmap.getLayer('compare-raster-layer')) {
        cmap.setPaintProperty('compare-raster-layer', 'raster-opacity', opacity);
      }
    };

    if (compareLoadedRef.current) {
      applyCompare();
    } else {
      cmap.once('load', applyCompare);
    }
  }, [swipeEnabled, juxtaposeMode, compareScene, compareRendered, opacity]);

  // Swipe Divider Drag Handling
  useEffect(() => {
    if (!draggingSwipe) return;
    const onMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSwipePct(Math.max(4, Math.min(96, pct)));
    };
    const onUp = () => setDraggingSwipe(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingSwipe]);

  // AOI Rectangle Drag Handler overlay
  const handleAoiMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!drawingAoi) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setTempDrawRect({ x0: x, y0: y, x1: x, y1: y });
  };

  const handleAoiMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!drawingAoi || !tempDrawRect) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTempDrawRect({
      ...tempDrawRect,
      x1: e.clientX - rect.left,
      y1: e.clientY - rect.top,
    });
  };

  const handleAoiMouseUp = () => {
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
    const b = map.getBounds();
    onSearchHere([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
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

  const rightCurtainLabel =
    juxtaposeMode === 'esri-day-satellite'
      ? 'DAY • Esri World Imagery'
      : juxtaposeMode === 'dual-night-spectral'
        ? `NIGHT • ${comparePresetMeta.shortLabel}`
        : compareLoading
          ? 'DAY • Streaming COGs…'
          : compareScene
            ? `DAY • ${compareScene.properties.datetime.slice(0, 10)}`
            : 'DAY • USGS Pass';

  return (
    <div className="relative flex-1 h-full overflow-hidden bg-[#050811]">
      {/* Primary Map Container */}
      <div
        ref={containerRef}
        className={`w-full h-full ${pinMode ? 'cursor-crosshair' : ''}`}
      />

      {/* Secondary Synchronized Map for Juxtapose Split-Screen */}
      {swipeEnabled && (
        <>
          <div
            className="absolute inset-0 z-[5] pointer-events-none"
            style={{ clipPath: `inset(0 0 0 ${swipePct}%)` }}
          >
            <div ref={compareContainerRef} className="w-full h-full pointer-events-auto" />
          </div>

          {/* Wide Draggable Curtain Handle + Attached On-Curtain Labels */}
          <div
            className="absolute top-0 bottom-0 z-25 w-7 -translate-x-1/2 cursor-ew-resize flex items-center justify-center group"
            style={{ left: `${swipePct}%` }}
            onMouseDown={(e) => {
              e.preventDefault();
              setAutoSweep(false);
              setDraggingSwipe(true);
            }}
          >
            <div className="w-0.5 h-full bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.85)]" />

            {/* Left On-Curtain Pill */}
            <div className="absolute top-[18%] right-5 pointer-events-none px-2 py-1 rounded-md bg-[#0b101d]/92 border border-amber-500/40 text-[10px] font-semibold text-amber-200 whitespace-nowrap shadow-lg backdrop-blur">
              ◀ NIGHT • {presetMeta.shortLabel}
            </div>

            {/* Right On-Curtain Pill */}
            <div className="absolute top-[18%] left-5 pointer-events-none px-2 py-1 rounded-md bg-[#0b101d]/92 border border-sky-400/50 text-[10px] font-semibold text-sky-200 whitespace-nowrap shadow-lg backdrop-blur">
              {rightCurtainLabel} ▶
            </div>

            {/* Center Grab Knob */}
            <div className="absolute top-1/2 -translate-y-1/2 w-8 h-10 rounded-full bg-slate-900/95 border-2 border-cyan-400 flex items-center justify-center shadow-xl text-cyan-300 group-hover:scale-105 transition">
              <GripVertical className="w-4 h-4" />
            </div>
          </div>
        </>
      )}

      {/* AOI Drag Drawing Overlay */}
      {drawingAoi && (
        <div
          className="absolute inset-0 z-30 cursor-crosshair bg-cyan-950/10"
          onMouseDown={handleAoiMouseDown}
          onMouseMove={handleAoiMouseMove}
          onMouseUp={handleAoiMouseUp}
        >
          <div className="absolute top-4 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-amber-500 text-slate-950 text-xs font-semibold shadow-lg pointer-events-none">
            Click &amp; drag a rectangle to isolate AOI statistics and GeoTIFF crop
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

      {/* Top-Right Copernicus-Style Floating Layers & Basemap Peek Control */}
      <div
        ref={layersPopoverRef}
        className="absolute top-2.5 right-13 z-25 flex flex-col items-end gap-2"
      >
        <div className="flex items-center gap-1 bg-[#0b101d]/92 border border-slate-700/90 backdrop-blur-md rounded-lg p-1 shadow-xl">
          <button
            type="button"
            onClick={onToggleImageryLayer}
            title={
              showImageryLayer
                ? 'Hide Landsat Nighttime Layer (reveal Esri Basemap)'
                : 'Show Landsat Nighttime Layer'
            }
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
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

          <div className="w-px h-4 bg-slate-700/80" />

          <button
            type="button"
            onMouseDown={() => setPeekingBasemap(true)}
            onMouseUp={() => setPeekingBasemap(false)}
            onMouseLeave={() => setPeekingBasemap(false)}
            onTouchStart={() => setPeekingBasemap(true)}
            onTouchEnd={() => setPeekingBasemap(false)}
            title="Press and hold (or hold Spacebar) to peek at the Esri Basemap underneath"
            className={`px-2 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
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
            onClick={() => setLayersOpen((v) => !v)}
            title="Open Layers, Labels, Outlines & Basemap Selector"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
              layersOpen
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                : 'text-slate-100 hover:bg-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            <span>Layers</span>
          </button>
        </div>

        {/* Copernicus-Style Expandable Layers Popover */}
        {layersOpen && (
          <div className="w-80 bg-[#0b101d]/96 border border-slate-700/90 backdrop-blur-xl rounded-xl p-3.5 shadow-2xl space-y-3.5 text-xs">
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
                {ESRI_BASEMAPS[basemap].referenceTileUrl ? (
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

            {/* Esri Basemap 2x2 Grid */}
            <div className="space-y-1.5 pt-0.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Esri Basemap
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.values(ESRI_BASEMAPS).map((bm) => {
                  const selected = bm.id === basemap;
                  return (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() => onSelectBasemap(bm.id)}
                      className={`flex items-center gap-2 p-2 rounded-lg border text-left transition cursor-pointer ${
                        selected
                          ? 'bg-cyan-500/15 border-cyan-400/70 text-white'
                          : 'bg-slate-900/70 border-slate-800 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded shrink-0 bg-gradient-to-br border border-white/20 ${
                          BASEMAP_SWATCHES[bm.id]
                        }`}
                      />
                      <span className="text-[11px] font-medium truncate">{bm.shortName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Peeking Status Pill */}
      {peekingBasemap && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-amber-500 text-slate-950 text-xs font-bold shadow-xl pointer-events-none">
          Peeking at {ESRI_BASEMAPS[basemap].name} (release to restore imagery)
        </div>
      )}

      {/* Top-Left Floating Map Action Pill Bar (away from Top-Right Layers bar) */}
      <div
        className={`absolute top-2.5 z-20 flex items-center gap-1.5 bg-[#0b101d]/92 border border-slate-700/80 backdrop-blur-md rounded-full px-2.5 py-1 shadow-xl transition-all ${
          sidebarCollapsed ? 'left-16' : 'left-3'
        }`}
      >
        <button
          type="button"
          onClick={triggerSearchHere}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/20 transition cursor-pointer"
        >
          <Search className="w-3.5 h-3.5 text-cyan-400" />
          <span>Search Here</span>
        </button>

        {activeScene && (
          <>
            <div className="w-px h-4 bg-slate-700" />
            <button
              type="button"
              onClick={triggerZoomToScene}
              className="flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium text-slate-200 hover:bg-slate-800 transition cursor-pointer"
            >
              <Maximize2 className="w-3 h-3 text-slate-400" />
              <span>Fit Scene</span>
            </button>
            <div className="w-px h-4 bg-slate-700" />
            <button
              type="button"
              onClick={() => setPinMode((v) => !v)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                pinMode
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'text-slate-200 hover:bg-slate-800'
              }`}
            >
              <MapPin className="w-3 h-3" />
              <span>{pinMode ? 'Click Map to Pin' : 'Pin Temp'}</span>
            </button>
            <div className="w-px h-4 bg-slate-700" />
            <button
              type="button"
              onClick={onToggleSwipe}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                swipeEnabled
                  ? 'bg-violet-500 text-white shadow-sm shadow-violet-500/40'
                  : 'text-violet-200 hover:bg-violet-500/20'
              }`}
            >
              <SplitSquareHorizontal className="w-3 h-3" />
              <span>Juxtapose</span>
            </button>
          </>
        )}
      </div>

      {/* Upgraded Juxtapose Control Dock */}
      {swipeEnabled && (
        <div className="absolute top-13 left-1/2 -translate-x-1/2 z-25 flex flex-col items-center gap-1.5 max-w-[92%]">
          <div className="bg-[#0b101d]/95 border border-slate-700/90 backdrop-blur-xl rounded-xl p-1.5 shadow-2xl flex flex-wrap items-center justify-center gap-1.5">
            {/* 3-Mode Segmented Switcher */}
            <div className="flex items-center bg-slate-950/80 rounded-lg p-0.5 border border-slate-800">
              <button
                type="button"
                onClick={() => onChangeJuxtaposeMode('esri-day-satellite')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                  juxtaposeMode === 'esri-day-satellite'
                    ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Sun className="w-3 h-3 text-sky-400" />
                <span>Esri Day Satellite</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeJuxtaposeMode('landsat-day-pass')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                  juxtaposeMode === 'landsat-day-pass'
                    ? 'bg-violet-500/25 text-violet-200 border border-violet-400/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Moon className="w-3 h-3 text-violet-400" />
                <span>USGS Day Landsat</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeJuxtaposeMode('dual-night-spectral')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                  juxtaposeMode === 'dual-night-spectral'
                    ? 'bg-orange-500/25 text-orange-200 border border-orange-400/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Sparkles className="w-3 h-3 text-orange-400" />
                <span>Dual Night Spectral</span>
              </button>
            </div>

            {/* Context Controls for USGS Day Pass */}
            {juxtaposeMode === 'landsat-day-pass' && (
              <div className="flex items-center gap-1.5 px-1">
                {daytimeCandidates.length > 0 ? (
                  <select
                    value={compareScene?.id ?? ''}
                    onChange={(e) => {
                      const found = daytimeCandidates.find((c) => c.id === e.target.value);
                      if (found) onSelectCompareScene(found);
                    }}
                    className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-[10px] font-mono text-sky-200 max-w-[195px]"
                  >
                    {daytimeCandidates.map((c) => {
                      const cc = c.properties['eo:cloud_cover'];
                      const ccStr = cc !== undefined ? `${cc.toFixed(0)}% cld` : 'Day';
                      const sat = c.properties.platform === 'LANDSAT_9' ? 'L9' : 'L8';
                      return (
                        <option key={c.id} value={c.id}>
                          {c.properties.datetime.slice(0, 10)} • {ccStr} • {sat}
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <button
                    type="button"
                    onClick={onAutoFindDaytime}
                    disabled={findingDaytime}
                    className="px-2 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-semibold cursor-pointer"
                  >
                    {findingDaytime ? 'Searching…' : 'Find Daytime Pass'}
                  </button>
                )}

                <select
                  value={comparePreset}
                  onChange={(e) => onChangeComparePreset(e.target.value as VisualizationPresetId)}
                  className="bg-slate-900 border border-slate-700 rounded-md px-1.5 py-1 text-[10px] text-slate-100"
                >
                  <option value="true-color">True Color (B4-B3-B2)</option>
                  <option value="thermal-b10">Day Thermal B10</option>
                  <option value="swir-fire">SWIR (B7-B6-B5)</option>
                </select>
              </div>
            )}

            {/* Context Controls for Dual Night Spectral */}
            {juxtaposeMode === 'dual-night-spectral' && (
              <div className="flex items-center gap-1.5 px-1 text-[10px]">
                <span className="text-slate-400">Right:</span>
                <select
                  value={comparePreset}
                  onChange={(e) => onChangeComparePreset(e.target.value as VisualizationPresetId)}
                  className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-[10px] text-orange-200"
                >
                  <option value="swir-fire">SWIR Fire/Flare (B7-B6-B5)</option>
                  <option value="split-window">Split-Window (B10 − B11)</option>
                  <option value="swir-thermal-fusion">SWIR + Thermal Fusion</option>
                  <option value="thermal-b11">Thermal B11 (12.0 µm)</option>
                  <option value="thermal-b10">Thermal B10 (10.9 µm)</option>
                </select>
              </div>
            )}

            {/* Quick Actions: 50/50, Auto-Sweep, Close */}
            <div className="flex items-center gap-1 border-l border-slate-800 pl-1.5">
              <button
                type="button"
                onClick={() => {
                  setAutoSweep(false);
                  setSwipePct(50);
                }}
                title="Reset curtain to 50 / 50"
                className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300 cursor-pointer"
              >
                50/50
              </button>
              <button
                type="button"
                onClick={() => setAutoSweep((v) => !v)}
                title="Animate Split-Screen Sweep"
                className={`flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-medium transition cursor-pointer ${
                  autoSweep
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                {autoSweep ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>Sweep</span>
              </button>
              <button
                type="button"
                onClick={onToggleSwipe}
                title="Exit Juxtapose Mode"
                className="p-1 rounded bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/50 text-slate-400 hover:text-rose-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pinned Markers Summary List (Top Right below nav controls if any pins exist) */}
      {pinnedMarkers.length > 0 && (
        <div className="absolute top-32 right-3 z-20 w-52 bg-[#0b101d]/92 border border-slate-700/80 backdrop-blur rounded-lg p-2 shadow-xl space-y-1.5">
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

      {/* Bottom-Right Floating Colorbar Legend + Live Pixel Inspector */}
      <div className="absolute bottom-4 right-3 z-20 flex flex-col items-end gap-2 pointer-events-none">
        {rendered &&
          (presetMeta.isSingleBand || preset === 'swir-thermal-fusion' || preset === 'custom-math') && (
            <div className="pointer-events-auto bg-[#0b101d]/92 border border-slate-700/80 backdrop-blur-md rounded-lg px-3 py-2 shadow-2xl w-72">
              <div className="flex items-center justify-between text-[10px] text-slate-300 mb-1">
                <span className="font-semibold">{presetMeta.shortLabel}</span>
                <span className="font-mono text-slate-400">
                  {rendered.width}×{rendered.height} px • {calibration.loadedFromMtl ? 'MTL Calibrated' : 'L1 Planck'}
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
        <div className="pointer-events-auto bg-[#0b101d]/92 border border-slate-700/80 backdrop-blur-md rounded-lg px-3 py-2 shadow-2xl w-72">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
            <span className="flex items-center gap-1">
              <Crosshair className="w-3 h-3 text-cyan-400" />
              Live Pixel Inspector
            </span>
            {aoiBbox && (
              <span className="flex items-center gap-1 text-cyan-300">
                <Crop className="w-3 h-3" /> AOI Active
              </span>
            )}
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
                    {cursorReadout.tempK?.toFixed(2)} K •{' '}
                    {((cursorReadout.tempC * 9) / 5 + 32).toFixed(1)} °F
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
              Hover over the Landsat scene to inspect calibrated Brightness Temp (°C / K), Radiance,
              &amp; DN.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

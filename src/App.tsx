import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  isDirectHttpCogScene,
  isSentinel2Preset,
  isSentinel2Scene,
  type BandKey,
  type BlendMode,
  type ColormapName,
  type CompareMode,
  type CompareQueueItem,
  type CompareRenderedTile,
  type CustomMathConfig,
  type CustomOverlayLayer,
  type DateMode,
  type DaytimeCompositeInfo,
  type EsriBasemapId,
  type FootprintDisplayMode,
  type JuxtaposeMode,
  type MapCameraState,
  type MtlCalibration,
  type PinnedMarker,
  type RasterOverview,
  type RenderedSceneOutput,
  type SavedPin,
  type SearchFilters,
  type SearchSubTab,
  type SidebarTabId,
  type StacItem,
  type ThresholdMaskConfig,
  type UpsamplingMode,
  type VisualizationPresetId,
} from './types/landsat';
import { VISUALIZATION_PRESETS } from './constants/basemaps';
import {
  HIGHLIGHT_PINS,
  type HighlightPin,
  type ThemeId,
} from './constants/highlights';
import { getDefaultCalibration } from './utils/calibration';
import {
  fetchBandOverview,
  fetchSceneMtl,
  fetchScenesByIds,
  fetchSentinel2NightCatalog,
  findMatchingDaytimeComposite,
  findMosaicScenesInRange,
  normalizeBbox,
  normalizeLng,
  searchLandsatScenes,
  type GeocodeResult,
} from './services/stacService';
import {
  computeMultiTileTrueColorBalance,
  computeStats,
  getRecommendedRangeForPreset,
  renderSceneToCanvas,
} from './services/rasterProcessor';
import { Sidebar } from './components/Sidebar';
import { MapWorkspace } from './components/MapWorkspace';
import { MapNotice } from './components/MapNotice';
import { trackEventOnce } from './services/telemetry';
import {
  isProxyUnreachable,
  preserveDebugParam,
  PROXY_HOST,
} from './services/proxyHealth';
import { ExportModal } from './components/ExportModal';
import { TutorialModal } from './components/TutorialModal';
import { FeedbackModal } from './components/FeedbackModal';
import { TimeSeriesModal } from './components/TimeSeriesModal';
import { TimelapseModal } from './components/TimelapseModal';
import { AcquisitionRequestModal } from './components/AcquisitionRequestModal';
import { ShortcutsModal } from './components/ShortcutsModal';

const DEFAULT_SEARCH_FILTERS: SearchFilters = {
  orbitMode: 'night-only',
  maxSunElevation: 0,
  maxCloudCover: 100,
  startDate: '2013-01-01',
  endDate: '2026-12-31',
  selectedMonths: [],
  platforms: ['LANDSAT_9', 'LANDSAT_8', 'SENTINEL_2A'],
  collectionCategory: 'all',
  wrsPath: '',
  wrsRow: '',
  sortBy: 'nearest',
  limit: 30,
};

function bboxesOverlap(
  a: [number, number, number, number],
  b: [number, number, number, number]
): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

const PINS_STORAGE_KEY = 'nightsight_saved_pins_v1';

function loadInitialPins(): SavedPin[] {
  try {
    const raw = localStorage.getItem(PINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedPin[]) : [];
  } catch {
    return [];
  }
}

function getRequiredBands(
  preset: VisualizationPresetId,
  customMath: CustomMathConfig
): BandKey[] {
  if (preset === 'custom-math') {
    if (customMath.mode === 'rgb') {
      return Array.from(
        new Set([customMath.rBand, customMath.gBand, customMath.bBand])
      );
    }
    return Array.from(new Set([customMath.indexA, customMath.indexB]));
  }
  return VISUALIZATION_PRESETS[preset].bands;
}

function parseIsoDay(raw: string | null): string | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function shiftIsoDay(day: string, deltaDays: number): string {
  const ms = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(ms)) return day;
  return new Date(ms + deltaDays * 86_400_000).toISOString().slice(0, 10);
}

const VALID_THEMES: ThemeId[] = [
  'all-nighttime',
  'wildfires',
  'conflict',
  'volcanic',
  'polar',
  'urban',
  'industrial',
];

const VALID_COLORMAPS: ColormapName[] = [
  'inferno',
  'ember-glow',
  'magma',
  'viridis',
  'plasma',
  'turbo',
  'cyan-hot',
  'grayscale',
  'rdbu',
];

const VALID_BASEMAPS: EsriBasemapId[] = ['dark-osm', 'world-imagery', 'terrain'];
const LAST_BOOT_HIGHLIGHT_KEY = 'nightsight-last-boot-highlight';
const TUTORIAL_COOKIE_NAME = 'nightsight_tutorial_dismissed';
const CUSTOM_OVERLAYS_KEY = 'nightsight-custom-overlays-v1';

function hasTutorialDismissedCookie(): boolean {
  if (typeof document === 'undefined') return true;
  return document.cookie
    .split(';')
    .some((part) => part.trim().startsWith(`${TUTORIAL_COOKIE_NAME}=1`));
}

function setTutorialDismissedCookie(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${TUTORIAL_COOKIE_NAME}=1; max-age=31536000; path=/; SameSite=Lax`;
}

function loadCustomOverlays(): CustomOverlayLayer[] {
  try {
    const raw = localStorage.getItem(CUSTOM_OVERLAYS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomOverlayLayer[]) : [];
  } catch {
    return [];
  }
}

function pickRandomFreshHighlight(): HighlightPin {
  const bootPool = HIGHLIGHT_PINS.filter(
    (h) =>
      (h.sensorFamily !== 'sentinel2' && !h.sceneId.startsWith('S2')) ||
      h.compareSensorFamily === 'sentinel2' ||
      h.id === 's2-ras-laffan-doha'
  );
  const candidates = bootPool.length > 0 ? bootPool : HIGHLIGHT_PINS;
  if (candidates.length <= 1) return candidates[0];
  let lastId: string | null = null;
  try {
    lastId = localStorage.getItem(LAST_BOOT_HIGHLIGHT_KEY);
  } catch {
    // Ignore storage restriction
  }
  const pool = lastId
    ? candidates.filter((h) => h.id !== lastId)
    : candidates;
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? candidates[0];
  try {
    localStorage.setItem(LAST_BOOT_HIGHLIGHT_KEY, chosen.id);
  } catch {
    // Ignore storage restriction
  }
  return chosen;
}

const URL_PARAMS = new URLSearchParams(window.location.search);
const URL_HIGHLIGHT_PARAM = URL_PARAMS.get('highlight');
const URL_SCENE_PARAM = URL_PARAMS.get('sceneId') ?? URL_PARAMS.get('scene');
const URL_THEME_PARAM = (URL_PARAMS.get('themeId') ??
  URL_PARAMS.get('theme')) as ThemeId | null;
const URL_PRESET_PARAM = (URL_PARAMS.get('layerId') ??
  URL_PARAMS.get('preset')) as VisualizationPresetId | null;
const URL_COLORMAP_PARAM = URL_PARAMS.get('colormap') as ColormapName | null;
const URL_BASEMAP_PARAM = URL_PARAMS.get('basemap') as EsriBasemapId | null;
const URL_PANEL_PARAM = URL_PARAMS.get('panel');
const URL_DATASET_PARAM = URL_PARAMS.get('datasetId');
const URL_FROM_DAY = parseIsoDay(URL_PARAMS.get('fromTime'));
const URL_TO_DAY = parseIsoDay(URL_PARAMS.get('toTime'));
const URL_DATE_MODE: DateMode =
  (URL_PARAMS.get('dateMode') ?? '').toUpperCase() === 'MOSAIC'
    ? 'MOSAIC'
    : 'SINGLE';

const RAW_LAT = URL_PARAMS.get('lat');
const RAW_LNG = URL_PARAMS.get('lng');
const RAW_ZOOM = URL_PARAMS.get('zoom');
const PARSED_LAT = RAW_LAT !== null ? Number(RAW_LAT) : NaN;
const PARSED_LNG = RAW_LNG !== null ? Number(RAW_LNG) : NaN;
const PARSED_ZOOM = RAW_ZOOM !== null ? Number(RAW_ZOOM) : NaN;
const URL_HAS_COORDS =
  RAW_LAT !== null &&
  RAW_LNG !== null &&
  Number.isFinite(PARSED_LAT) &&
  Number.isFinite(PARSED_LNG) &&
  PARSED_LAT >= -85 &&
  PARSED_LAT <= 85 &&
  PARSED_LNG >= -180 &&
  PARSED_LNG <= 180;

const RAW_CLOUD = URL_PARAMS.get('cloudCoverage');
const PARSED_CLOUD = RAW_CLOUD !== null ? Number(RAW_CLOUD) : NaN;
const URL_HAS_CLOUD =
  RAW_CLOUD !== null &&
  Number.isFinite(PARSED_CLOUD) &&
  PARSED_CLOUD >= 0 &&
  PARSED_CLOUD <= 100;

const IS_FRESH_LOAD = !URL_HIGHLIGHT_PARAM && !URL_SCENE_PARAM && !URL_HAS_COORDS;

const INITIAL_HIGHLIGHT: HighlightPin =
  (URL_HIGHLIGHT_PARAM &&
    HIGHLIGHT_PINS.find((h) => h.id === URL_HIGHLIGHT_PARAM)) ||
  (IS_FRESH_LOAD ? pickRandomFreshHighlight() : HIGHLIGHT_PINS[0]);

const INITIAL_PRESET: VisualizationPresetId =
  URL_PRESET_PARAM && URL_PRESET_PARAM in VISUALIZATION_PRESETS
    ? URL_PRESET_PARAM
    : INITIAL_HIGHLIGHT.preset;

const INITIAL_THEME: ThemeId =
  URL_THEME_PARAM && VALID_THEMES.includes(URL_THEME_PARAM)
    ? URL_THEME_PARAM
    : URL_HIGHLIGHT_PARAM
      ? INITIAL_HIGHLIGHT.themeId
      : 'all-nighttime';

const INITIAL_COLORMAP: ColormapName =
  URL_COLORMAP_PARAM && VALID_COLORMAPS.includes(URL_COLORMAP_PARAM)
    ? URL_COLORMAP_PARAM
    : INITIAL_HIGHLIGHT.colormap ??
      VISUALIZATION_PRESETS[INITIAL_PRESET].defaultColormap;

const INITIAL_BASEMAP: EsriBasemapId =
  URL_BASEMAP_PARAM && VALID_BASEMAPS.includes(URL_BASEMAP_PARAM)
    ? URL_BASEMAP_PARAM
    : INITIAL_HIGHLIGHT.basemap ?? 'world-imagery';

const INITIAL_PANEL_TAB: SidebarTabId =
  URL_PANEL_PARAM === 'layers' || URL_PANEL_PARAM === 'effects'
    ? 'visualize'
    : URL_PANEL_PARAM === 'search' || URL_PANEL_PARAM === 'highlights'
      ? 'search'
      : URL_PANEL_PARAM === 'compare'
        ? 'compare'
        : URL_PANEL_PARAM === 'pins'
          ? 'pins'
          : URL_HIGHLIGHT_PARAM || URL_SCENE_PARAM
            ? 'visualize'
            : 'search';

const INITIAL_SEARCH_SUBTAB: SearchSubTab =
  URL_PANEL_PARAM === 'search' ? 'search' : 'highlights';

const INITIAL_SHOW_EFFECTS = URL_PANEL_PARAM === 'effects';

const INITIAL_VIEW_CENTER: [number, number] = URL_HAS_COORDS
  ? [normalizeLng(PARSED_LNG), Math.max(-85, Math.min(85, PARSED_LAT))]
  : INITIAL_HIGHLIGHT.center;

const INITIAL_VIEW_ZOOM: number =
  RAW_ZOOM !== null && Number.isFinite(PARSED_ZOOM)
    ? Math.max(1, Math.min(18, PARSED_ZOOM))
    : URL_HAS_COORDS
      ? 9.2
      : INITIAL_HIGHLIGHT.zoom;

const INITIAL_BBOX: [number, number, number, number] = URL_HAS_COORDS
  ? normalizeBbox([
      INITIAL_VIEW_CENTER[0] - 0.75,
      INITIAL_VIEW_CENTER[1] - 0.55,
      INITIAL_VIEW_CENTER[0] + 0.75,
      INITIAL_VIEW_CENTER[1] + 0.55,
    ])
  : INITIAL_HIGHLIGHT.bbox;

export const App: React.FC = () => {
  // Sidebar navigation and view state (collapsed onto map on mobile < 768px)
  const [isMobile, setIsMobile] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => {
      setIsMobile(e.matches);
      if (e.matches) {
        setSidebarCollapsed(true);
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const [activeTab, setActiveTab] = useState<SidebarTabId>(INITIAL_PANEL_TAB);
  const [searchSubTab, setSearchSubTab] = useState<SearchSubTab>(
    INITIAL_SEARCH_SUBTAB
  );
  const [displayingResults, setDisplayingResults] = useState(false);
  const [selectedThemeId, setSelectedThemeId] = useState<ThemeId>(INITIAL_THEME);
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(
    (URL_SCENE_PARAM || URL_HAS_COORDS) && !URL_HIGHLIGHT_PARAM
      ? null
      : INITIAL_HIGHLIGHT.id
  );
  const [showEffects, setShowEffects] = useState(INITIAL_SHOW_EFFECTS);
  const [basemap, setBasemap] = useState<EsriBasemapId>(INITIAL_BASEMAP);
  const [tutorialOpen, setTutorialOpen] = useState<boolean>(
    () => !hasTutorialDismissedCookie()
  );
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [timeSeriesOpen, setTimeSeriesOpen] = useState(false);
  const [timelapseOpen, setTimelapseOpen] = useState(false);
  const [requestAcqOpen, setRequestAcqOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [timeSeriesPinId, setTimeSeriesPinId] = useState<string | null>(null);
  const [findingLatestDate, setFindingLatestDate] = useState(false);
  const [gpuPrimaryActive, setGpuPrimaryActive] = useState(false);
  const [urlSyncUnlocked, setUrlSyncUnlocked] = useState<boolean>(
    () => !IS_FRESH_LOAD
  );
  const unlockUrlSync = useCallback(() => setUrlSyncUnlocked(true), []);
  const [customOverlays, setCustomOverlays] = useState<CustomOverlayLayer[]>(
    loadCustomOverlays
  );

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_OVERLAYS_KEY, JSON.stringify(customOverlays));
    } catch {
      // Ignore storage quota errors
    }
  }, [customOverlays]);

  const [viewTarget, setViewTarget] = useState<{
    center: [number, number];
    zoom: number;
    seq: number;
  }>({
    center: INITIAL_VIEW_CENTER,
    zoom: INITIAL_VIEW_ZOOM,
    seq: 0,
  });
  const [mapCamera, setMapCamera] = useState<MapCameraState>({
    lat: INITIAL_VIEW_CENTER[1],
    lng: INITIAL_VIEW_CENTER[0],
    zoom: INITIAL_VIEW_ZOOM,
  });

  const currentMapBboxRef =
    useRef<[number, number, number, number]>(INITIAL_BBOX);
  const preserveUrlCameraOnBootRef = useRef<boolean>(URL_HAS_COORDS);
  const urlDatesLockedOnBootRef = useRef<boolean>(
    Boolean(URL_FROM_DAY && URL_TO_DAY && URL_DATE_MODE === 'MOSAIC')
  );

  const [filters, setFilters] = useState<SearchFilters>(() => ({
    ...DEFAULT_SEARCH_FILTERS,
    maxCloudCover: URL_HAS_CLOUD
      ? Math.round(PARSED_CLOUD)
      : DEFAULT_SEARCH_FILTERS.maxCloudCover,
    platforms:
      URL_DATASET_PARAM === 'LANDSAT_8'
        ? ['LANDSAT_8']
        : URL_DATASET_PARAM === 'LANDSAT_9'
          ? ['LANDSAT_9']
          : URL_DATASET_PARAM === 'SENTINEL_2A'
            ? ['SENTINEL_2A']
            : DEFAULT_SEARCH_FILTERS.platforms,
  }));

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [totalMatched, setTotalMatched] = useState<number | null>(null);
  const [results, setResults] = useState<StacItem[]>([]);
  const [s2Catalog, setS2Catalog] = useState<StacItem[]>([]);
  const [hoveredSceneId, setHoveredSceneId] = useState<string | null>(null);

  useEffect(() => {
    void fetchSentinel2NightCatalog().then((items) => {
      if (items.length > 0) setS2Catalog(items);
    });
  }, []);
  const [mapMovedFromScene, setMapMovedFromScene] = useState(false);

  // Active scene & loaded raster buffers
  const [activeScene, setActiveScene] = useState<StacItem | null>(null);
  const [calibration, setCalibration] = useState<MtlCalibration>(() =>
    getDefaultCalibration('default')
  );
  const [loadedBands, setLoadedBands] = useState<
    Partial<Record<BandKey, RasterOverview>>
  >({});
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null);
  const [loadingProgress, setLoadingProgress] = useState<number | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  // Aggregate error telemetry (deduped per message, no personal data).
  useEffect(() => {
    if (renderError) {
      trackEventOnce(`imagery_error:${renderError}`, 'imagery_error', {
        message: renderError.slice(0, 200),
      });
    }
  }, [renderError]);
  useEffect(() => {
    if (searchError) {
      trackEventOnce(`search_error:${searchError}`, 'search_error', {
        message: searchError.slice(0, 200),
      });
    }
  }, [searchError]);

  // Visualization parameters
  const [preset, setPreset] = useState<VisualizationPresetId>(INITIAL_PRESET);
  const [colormap, setColormap] = useState<ColormapName>(INITIAL_COLORMAP);
  const [dateMode, setDateMode] = useState<DateMode>(URL_DATE_MODE);
  const [mosaicFromDate, setMosaicFromDate] = useState<string>(
    URL_FROM_DAY ?? shiftIsoDay(INITIAL_HIGHLIGHT.dateStr, -16)
  );
  const [mosaicToDate, setMosaicToDate] = useState<string>(
    URL_TO_DAY ?? shiftIsoDay(INITIAL_HIGHLIGHT.dateStr, 16)
  );
  const [primaryMosaicTiles, setPrimaryMosaicTiles] = useState<
    CompareRenderedTile[]
  >([]);
  const [primaryMosaicLoading, setPrimaryMosaicLoading] = useState(false);
  const mosaicScenesCacheRef = useRef<Map<string, StacItem[]>>(new Map());
  const primaryMosaicSeqRef = useRef(0);
  const [minVal, setMinVal] = useState<number>(5);
  const [maxVal, setMaxVal] = useState<number>(35);
  const [gamma, setGamma] = useState<number>(1.0);
  const [opacity, setOpacity] = useState<number>(INITIAL_HIGHLIGHT.opacity ?? 0.9);
  const [blendMode, setBlendMode] = useState<BlendMode>(
    INITIAL_HIGHLIGHT.blendMode ?? 'normal'
  );
  const [upsampling, setUpsampling] = useState<UpsamplingMode>('bicubic');
  const [thresholdMask, setThresholdMask] = useState<ThresholdMaskConfig>({
    enabled: false,
    minTempC: 35,
    highlightColor: '#22d3ee',
  });
  const [customMath, setCustomMath] = useState<CustomMathConfig>({
    mode: 'rgb',
    rBand: 'swir22',
    gBand: 'swir16',
    bBand: 'lwir11',
    indexA: 'swir22',
    indexB: 'lwir11',
  });

  // AOI, POI markers, Histogram popover
  const [drawingAoi, setDrawingAoi] = useState(false);
  const [aoiBbox, setAoiBbox] = useState<
    [number, number, number, number] | null
  >(null);
  const [pinnedMarkers, setPinnedMarkers] = useState<PinnedMarker[]>([]);
  const [histogramOpen, setHistogramOpen] = useState(false);

  // Rendered output & thumbnail cache
  const [rendered, setRendered] = useState<RenderedSceneOutput | null>(null);
  const [renderedThumbs, setRenderedThumbs] = useState<Record<string, string>>(
    {}
  );
  const autoStretchNextRenderRef = useRef<boolean>(true);
  const activeHighlightIdRef = useRef(activeHighlightId);
  activeHighlightIdRef.current = activeHighlightId;

  // Map layer visibility & ordering
  const [showImageryLayer, setShowImageryLayer] = useState(true);
  const [showLabelsOverlay, setShowLabelsOverlay] = useState(
    INITIAL_HIGHLIGHT.showLabelsOverlay ?? true
  );
  const [labelsAboveImagery, setLabelsAboveImagery] = useState(true);
  const [footprintMode, setFootprintMode] = useState<FootprintDisplayMode>(
    INITIAL_HIGHLIGHT.footprintMode ?? 'active-only'
  );

  // Compare state (split / opacity and compared-layer queue)
  const [swipeEnabled, setSwipeEnabled] = useState(
    Boolean(IS_FRESH_LOAD || URL_HIGHLIGHT_PARAM ? INITIAL_HIGHLIGHT.compareEnabled : false)
  );
  const [compareMode, setCompareMode] = useState<CompareMode>(
    INITIAL_HIGHLIGHT.compareMode ?? 'split'
  );
  const [compareOpacity, setCompareOpacity] = useState<number>(0.75);
  const [swipePct, setSwipePct] = useState<number>(
    INITIAL_HIGHLIGHT.swipePct ?? 50
  );
  const [autoSweep, setAutoSweep] = useState(false);
  const [juxtaposeMode, setJuxtaposeMode] = useState<JuxtaposeMode>(
    INITIAL_HIGHLIGHT.juxtaposeMode ?? 'landsat-day-pass'
  );
  const [compareScene, setCompareScene] = useState<StacItem | null>(null);
  const [daytimeCandidates, setDaytimeCandidates] = useState<StacItem[]>([]);
  const [comparePreset, setComparePreset] = useState<VisualizationPresetId>(
    INITIAL_HIGHLIGHT.comparePartnerPreset ?? INITIAL_HIGHLIGHT.comparePreset ?? 'true-color'
  );
  const [compareCalibration, setCompareCalibration] = useState<MtlCalibration>(
    () => getDefaultCalibration('compare')
  );
  const [compareBands, setCompareBands] = useState<
    Partial<Record<BandKey, RasterOverview>>
  >({});
  const [compareRendered, setCompareRendered] =
    useState<RenderedSceneOutput | null>(null);
  const [compareRenderedTiles, setCompareRenderedTiles] = useState<
    CompareRenderedTile[]
  >([]);
  const [compareCompositeInfo, setCompareCompositeInfo] =
    useState<DaytimeCompositeInfo | null>(null);
  const [autoCompositeDaytime, setAutoCompositeDaytime] = useState(true);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareLoadingProgress, setCompareLoadingProgress] = useState<number | null>(null);
  const [findingDaytime, setFindingDaytime] = useState(false);
  const findingDaytimeRef = useRef(false);
  findingDaytimeRef.current = findingDaytime;
  const [compareQueue, setCompareQueue] = useState<CompareQueueItem[]>([]);

  // Persistent Saved Pins (EO Browser PinPanel)
  const [savedPins, setSavedPins] = useState<SavedPin[]>(loadInitialPins);

  useEffect(() => {
    try {
      localStorage.setItem(PINS_STORAGE_KEY, JSON.stringify(savedPins));
    } catch {
      // Ignore quota errors cleanly
    }
  }, [savedPins]);

  // Modals
  const [exportOpen, setExportOpen] = useState(false);

  const loadSeqRef = useRef(0);
  const compareLoadSeqRef = useRef(0);
  const lastAutoMatchedNightIdRef = useRef<string | null>(null);
  const sceneCacheRef = useRef<Record<string, StacItem>>({});

  const cacheScenes = useCallback((items: StacItem[]) => {
    for (const it of items) {
      sceneCacheRef.current[it.id] = it;
    }
  }, []);

  // Load bands + MTL.json for activeScene + preset
  const loadSceneData = useCallback(
    async (
      item: StacItem,
      targetPreset: VisualizationPresetId,
      targetCustomMath: CustomMathConfig,
      isHd: boolean,
      shouldAutoStretch: boolean
    ) => {
      const seq = ++loadSeqRef.current;
      const needed = getRequiredBands(targetPreset, targetCustomMath);

      setRenderError(null);
      setLoadingStatus(`Streaming ${needed.join(', ')} COG…`);
      setLoadingProgress(12);
      if (shouldAutoStretch) {
        autoStretchNextRenderRef.current = true;
      }

      try {
        const totalSteps = needed.length + 1;
        let completedSteps = 0;
        const bumpProgress = () => {
          if (loadSeqRef.current !== seq) return;
          completedSteps += 1;
          setLoadingProgress(
            Math.min(92, Math.round(12 + (completedSteps / totalSteps) * 78))
          );
        };

        const mtlPromise = fetchSceneMtl(item).then((res) => {
          bumpProgress();
          return res;
        });
        const bandPromises = needed.map(async (bk) => {
          const ov = await fetchBandOverview(item, bk, isHd);
          bumpProgress();
          return [bk, ov] as const;
        });

        const [mtl, bandEntries] = await Promise.all([
          mtlPromise,
          Promise.all(bandPromises),
        ]);
        if (loadSeqRef.current !== seq) return;

        setCalibration(mtl);
        setLoadedBands((prev) => {
          const base: Partial<Record<BandKey, RasterOverview>> =
            prev.lwir11 && activeScene?.id === item.id ? { ...prev } : {};
          for (const [bk, ov] of bandEntries) {
            base[bk] = ov;
          }
          return base;
        });
        setLoadingProgress(100);
        setLoadingStatus(null);
      } catch (err) {
        if (loadSeqRef.current !== seq) return;
        setLoadingProgress(null);
        setLoadingStatus(null);
        setRenderError(
          err instanceof Error ? err.message : 'Failed loading COG overview'
        );
      }
    },
    [activeScene?.id]
  );

  // Select a scene and load its active preset bands
  const handleSelectScene = useCallback(
    (
      item: StacItem,
      overridePreset?: VisualizationPresetId,
      preserveAoi = false
    ) => {
      const rawP = overridePreset ?? preset;
      const isDirectCog = isDirectHttpCogScene(item);
      const p: VisualizationPresetId = isDirectCog
        ? isSentinel2Preset(rawP)
          ? rawP
          : 's2-true-color-rgb'
        : isSentinel2Preset(rawP)
          ? 'thermal-b10'
          : rawP;
      if (p !== preset) {
        setPreset(p);
        setColormap(VISUALIZATION_PRESETS[p].defaultColormap);
      }
      cacheScenes([item]);
      setActiveScene(item);
      setLoadedBands({});
      if (!preserveAoi) {
        setAoiBbox(null);
      }
      setPinnedMarkers([]);
      setDaytimeCandidates([]);
      setCompareScene(null);
      setCompareCompositeInfo(null);
      setCompareRenderedTiles([]);
      setPrimaryMosaicTiles([]);
      lastAutoMatchedNightIdRef.current = null;
      setShowImageryLayer(true);
      const sceneDay = item.properties.datetime.slice(0, 10);
      if (urlDatesLockedOnBootRef.current) {
        urlDatesLockedOnBootRef.current = false;
      } else if (dateMode === 'SINGLE') {
        setMosaicFromDate(shiftIsoDay(sceneDay, -16));
        setMosaicToDate(shiftIsoDay(sceneDay, 16));
      }
      void loadSceneData(item, p, customMath, false, true);
    },
    [preset, customMath, dateMode, loadSceneData, cacheScenes]
  );

  // Run STAC search over bbox
  const runSearch = useCallback(
    async (
      bbox: [number, number, number, number],
      overrideFilters?: SearchFilters,
      autoSelectFirst = true,
      overridePreset?: VisualizationPresetId,
      targetSceneId?: string
    ) => {
      const f = overrideFilters ?? filters;
      setSearching(true);
      setSearchError(null);
      try {
        const data = await searchLandsatScenes(bbox, f);
        const fetched = data.features ?? [];
        cacheScenes(fetched);
        setResults(fetched);
        setTotalMatched(data.numberMatched ?? fetched.length ?? 0);
        if (autoSelectFirst && fetched.length > 0) {
          const preferred = targetSceneId
            ? fetched.find((item) => item.id === targetSceneId) ?? fetched[0]
            : fetched[0];

          if (!targetSceneId) {
            setActiveHighlightId(null);
            setFootprintMode('all');
            setMapMovedFromScene(false);

            const [w, s, e, n] = preferred.bbox;
            const normCenterLng = normalizeLng((bbox[0] + bbox[2]) / 2);
            const centerLat = (bbox[1] + bbox[3]) / 2;
            const hasUnwrappedLng = bbox[0] < -180 || bbox[2] > 180;
            const outsidePreferred =
              normCenterLng < w ||
              normCenterLng > e ||
              centerLat < s ||
              centerLat > n;
            if (
              !preserveUrlCameraOnBootRef.current &&
              (hasUnwrappedLng || outsidePreferred)
            ) {
              const span = Math.max(bbox[2] - bbox[0], 0.1);
              const approxZoom = Math.min(Math.max(Math.log2(180 / span), 8.2), 10);
              setViewTarget((prev) => ({
                center: [(w + e) / 2, (s + n) / 2],
                zoom: approxZoom,
                seq: prev.seq + 1,
              }));
            }
            preserveUrlCameraOnBootRef.current = false;

            const sunElev = preferred.properties['view:sun_elevation'] ?? 0;
            const effectivePreset =
              overridePreset ??
              (sunElev < 0 && preset === 'true-color' ? 'thermal-b10' : preset);
            if (effectivePreset !== preset) {
              setPreset(effectivePreset);
              setColormap(VISUALIZATION_PRESETS[effectivePreset].defaultColormap);
            }
            handleSelectScene(preferred, effectivePreset);
          } else {
            handleSelectScene(preferred, overridePreset);
          }
        }
      } catch (err) {
        setSearchError(
          err instanceof Error ? err.message : 'STAC search failed'
        );
      } finally {
        setSearching(false);
      }
    },
    [filters, preset, handleSelectScene, cacheScenes]
  );

  // Initial load on mount: respect URL deep links (?highlight= / ?sceneId= / ?lat=&lng=) or load random fresh highlight by exact sceneId
  useEffect(() => {
    const targetSceneId = URL_SCENE_PARAM || INITIAL_HIGHLIGHT.sceneId;
    if (URL_HIGHLIGHT_PARAM || URL_SCENE_PARAM || IS_FRESH_LOAD) {
      void (async () => {
        setLoadingStatus('Loading scene…');
        try {
          const fetched = await fetchScenesByIds([targetSceneId]);
          if (fetched.length > 0) {
            const sc = fetched[0];
            cacheScenes([sc]);
            setResults([sc]);
            const [w, s, e, n] = sc.bbox;
            if (!URL_HIGHLIGHT_PARAM && !IS_FRESH_LOAD && !URL_HAS_COORDS) {
              setViewTarget((prev) => ({
                center: [(w + e) / 2, (s + n) / 2],
                zoom: 9.2,
                seq: prev.seq + 1,
              }));
            }
            handleSelectScene(
              sc,
              INITIAL_PRESET,
              Boolean((URL_HIGHLIGHT_PARAM || IS_FRESH_LOAD) && INITIAL_HIGHLIGHT.aoiBbox)
            );
            if ((URL_HIGHLIGHT_PARAM || IS_FRESH_LOAD) && INITIAL_HIGHLIGHT.aoiBbox) {
              setAoiBbox(INITIAL_HIGHLIGHT.aoiBbox);
            }
            if (
              (URL_HIGHLIGHT_PARAM || IS_FRESH_LOAD) &&
              INITIAL_HIGHLIGHT.compareEnabled &&
              INITIAL_HIGHLIGHT.comparePartnerSceneId
            ) {
              setAutoCompositeDaytime(false);
              setCompareCompositeInfo(null);
              const partnerList = await fetchScenesByIds([
                INITIAL_HIGHLIGHT.comparePartnerSceneId,
              ]);
              if (partnerList.length > 0) {
                cacheScenes([partnerList[0]]);
                setCompareScene(partnerList[0]);
              }
            }
            return;
          }
        } catch {
          // Fall back to bbox search below
        } finally {
          setLoadingStatus(null);
        }
        void runSearch(
          INITIAL_HIGHLIGHT.bbox,
          undefined,
          true,
          INITIAL_PRESET,
          INITIAL_HIGHLIGHT.sceneId
        );
      })();
      return;
    }

    if (URL_HAS_COORDS) {
      void runSearch(INITIAL_BBOX, undefined, true, INITIAL_PRESET);
      return;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-fetch bands if preset / custom math changes on active scene
  useEffect(() => {
    if (!activeScene) return;
    const needed = getRequiredBands(preset, customMath);
    const missing = needed.filter((bk) => !loadedBands[bk]);
    if (missing.length > 0) {
      void loadSceneData(activeScene, preset, customMath, false, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, customMath]);

  // Synchronous Canvas Rendering whenever bands or visual sliders change
  useEffect(() => {
    if (!activeScene) {
      setRendered(null);
      return;
    }

    const needed = getRequiredBands(preset, customMath);
    const allReady = needed.every((bk) => Boolean(loadedBands[bk]));
    if (!allReady) return;

    let effectiveMin = minVal;
    let effectiveMax = maxVal;

    if (autoStretchNextRenderRef.current) {
      autoStretchNextRenderRef.current = false;
      const probe = renderSceneToCanvas({
        item: activeScene,
        bands: loadedBands,
        calibration,
        preset,
        colormap,
        minVal,
        maxVal,
        gamma,
        thresholdMask,
        customMath,
        aoiBbox,
        upsampling,
        skipMapWarp: true,
      });
      if (probe) {
        const hl = HIGHLIGHT_PINS.find((h) => h.id === activeHighlightIdRef.current);
        const [recMin, recMax] =
          hl?.displayRange && hl.sceneId === activeScene.id && hl.preset === preset
            ? hl.displayRange
            : getRecommendedRangeForPreset(probe.stats, preset);
        effectiveMin = recMin;
        effectiveMax = recMax;
        setMinVal(recMin);
        setMaxVal(recMax);
      }
    }

    const output = renderSceneToCanvas({
      item: activeScene,
      bands: loadedBands,
      calibration,
      preset,
      colormap,
      minVal: effectiveMin,
      maxVal: effectiveMax,
      gamma,
      thresholdMask,
      customMath,
      aoiBbox,
      upsampling,
      skipMapWarp: gpuPrimaryActive,
    });
    if (output) {
      setRendered(output);
      setRenderedThumbs((prev) =>
        prev[activeScene.id] === output.dataUrl
          ? prev
          : { ...prev, [activeScene.id]: output.dataUrl }
      );
    }
  }, [
    activeScene,
    loadedBands,
    calibration,
    preset,
    colormap,
    minVal,
    maxVal,
    gamma,
    thresholdMask,
    customMath,
    aoiBbox,
    upsampling,
  ]);

  // Multi-pass compositing for date-mosaic mode
  useEffect(() => {
    if (dateMode !== 'MOSAIC' || !activeScene) {
      setPrimaryMosaicTiles([]);
      setPrimaryMosaicLoading(false);
      return;
    }

    const seq = ++primaryMosaicSeqRef.current;
    const needed = getRequiredBands(preset, customMath);
    const cacheKey = `${activeScene.id}:${mosaicFromDate}:${mosaicToDate}`;

    void (async () => {
      setPrimaryMosaicLoading(true);
      try {
        let mosaicScenes = mosaicScenesCacheRef.current.get(cacheKey);
        if (!mosaicScenes) {
          mosaicScenes = await findMosaicScenesInRange(
            activeScene,
            currentMapBboxRef.current,
            mosaicFromDate,
            mosaicToDate,
            4
          );
          mosaicScenesCacheRef.current.set(cacheKey, mosaicScenes);
        }
        if (primaryMosaicSeqRef.current !== seq) return;

        const fetched = await Promise.all(
          mosaicScenes.map(async (tileScene) => {
            const [mtl, bandEntries] = await Promise.all([
              fetchSceneMtl(tileScene),
              Promise.all(
                needed.map(
                  async (bk) =>
                    [bk, await fetchBandOverview(tileScene, bk, false)] as const
                )
              ),
            ]);
            const bandsMap: Partial<Record<BandKey, RasterOverview>> = {};
            for (const [bk, ov] of bandEntries) bandsMap[bk] = ov;
            return { scene: tileScene, mtl, bandsMap };
          })
        );
        if (primaryMosaicSeqRef.current !== seq) return;

        const rgbTiles =
          preset === 'true-color' && fetched.length > 1
            ? fetched
                .filter((t) => t.bandsMap.red && t.bandsMap.green && t.bandsMap.blue)
                .map((t) => ({
                  rBand: t.bandsMap.red!.data,
                  gBand: t.bandsMap.green!.data,
                  bBand: t.bandsMap.blue!.data,
                  sunElevationDeg: t.scene.properties['view:sun_elevation'] ?? 35,
                }))
            : [];
        const sharedTrueColorBalance =
          rgbTiles.length > 1
            ? computeMultiTileTrueColorBalance(rgbTiles, minVal, maxVal)
            : undefined;

        const renderedTiles: CompareRenderedTile[] = [];
        for (const t of fetched) {
          const out = renderSceneToCanvas({
            item: t.scene,
            bands: t.bandsMap,
            calibration: t.mtl,
            preset,
            colormap,
            minVal,
            maxVal,
            gamma,
            thresholdMask,
            customMath,
            aoiBbox: null,
            upsampling,
            trueColorBalance:
              fetched.length > 1 ? sharedTrueColorBalance : undefined,
          });
          if (out) renderedTiles.push({ scene: t.scene, rendered: out });
        }

        if (primaryMosaicSeqRef.current === seq) {
          setPrimaryMosaicTiles(renderedTiles);
        }
      } catch {
        // Keep primary single scene raster active if mosaic query fails
      } finally {
        if (primaryMosaicSeqRef.current === seq) {
          setPrimaryMosaicLoading(false);
        }
      }
    })();
  }, [
    dateMode,
    activeScene,
    mosaicFromDate,
    mosaicToDate,
    preset,
    colormap,
    minVal,
    maxVal,
    gamma,
    thresholdMask,
    customMath,
    upsampling,
  ]);

  // Permalink builder and debounced URL sync
  const buildShareUrlParams = useCallback(() => {
    const params = new URLSearchParams();
    params.set('zoom', mapCamera.zoom.toFixed(2));
    params.set('lat', mapCamera.lat.toFixed(5));
    params.set('lng', mapCamera.lng.toFixed(5));
    params.set('themeId', selectedThemeId);
    params.set(
      'datasetId',
      filters.platforms.length === 1 ? filters.platforms[0] : 'EO_NIGHT_ALL'
    );

    const activeDay = activeScene?.properties.datetime.slice(0, 10);
    const fromDay =
      dateMode === 'SINGLE' && activeDay ? activeDay : mosaicFromDate;
    const toDay = dateMode === 'SINGLE' && activeDay ? activeDay : mosaicToDate;
    if (fromDay) params.set('fromTime', `${fromDay}T00:00:00.000Z`);
    if (toDay) params.set('toTime', `${toDay}T23:59:59.999Z`);

    params.set('layerId', preset);
    params.set('colormap', colormap);
    params.set('cloudCoverage', String(Math.round(filters.maxCloudCover)));
    params.set('dateMode', dateMode);

    const panelName =
      activeTab === 'visualize'
        ? showEffects
          ? 'effects'
          : 'layers'
        : activeTab === 'search'
          ? searchSubTab === 'highlights'
            ? 'highlights'
            : 'search'
          : activeTab;
    params.set('panel', panelName);
    params.set('basemap', basemap);

    const effectiveSceneId = activeScene?.id ?? URL_SCENE_PARAM;
    if (effectiveSceneId) params.set('sceneId', effectiveSceneId);
    if (activeHighlightId) params.set('highlight', activeHighlightId);
    return params;
  }, [
    mapCamera,
    selectedThemeId,
    filters.platforms,
    filters.maxCloudCover,
    activeScene,
    dateMode,
    mosaicFromDate,
    mosaicToDate,
    preset,
    colormap,
    activeTab,
    showEffects,
    searchSubTab,
    basemap,
    activeHighlightId,
  ]);

  useEffect(() => {
    if (!urlSyncUnlocked) return;
    const timer = window.setTimeout(() => {
      const params = preserveDebugParam(buildShareUrlParams());
      const nextUrl = `${window.location.pathname}?${params.toString()}`;
      if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
        window.history.replaceState(null, '', nextUrl);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [buildShareUrlParams, urlSyncUnlocked]);

  // Load & Render Secondary Comparison Scene / Multi-Tile Daytime Mosaic
  useEffect(() => {
    const activeTiles =
      juxtaposeMode === 'landsat-day-pass' &&
      autoCompositeDaytime &&
      compareCompositeInfo &&
      compareCompositeInfo.tiles.length > 0
        ? compareCompositeInfo.tiles
        : compareScene
          ? [compareScene]
          : [];

    if (!swipeEnabled || juxtaposeMode === 'esri-day-satellite' || activeTiles.length === 0) {
      setCompareRendered(null);
      setCompareRenderedTiles([]);
      setCompareLoading(false);
      setCompareLoadingProgress(null);
      return;
    }

    const seq = ++compareLoadSeqRef.current;
    const needed = VISUALIZATION_PRESETS[comparePreset].bands;
    const eligibleTiles = activeTiles.filter((t) =>
      needed.every((bk) => Boolean(t.assets?.[bk]))
    );

    if (eligibleTiles.length === 0) {
      setCompareRendered(null);
      setCompareRenderedTiles([]);
      if (!findingDaytimeRef.current) {
        setCompareLoadingProgress(null);
        if (juxtaposeMode === 'landsat-day-pass' && activeScene) {
          void handleAutoFindDaytimeRef.current?.(activeScene, comparePreset);
        }
      }
      return;
    }

    setCompareLoading(true);
    setCompareLoadingProgress((prev) => (prev !== null && prev > 12 && prev < 95 ? prev : 18));

    (async () => {
      try {
        const totalSteps = eligibleTiles.length * (needed.length + 1);
        let completedSteps = 0;
        const bumpCompareProgress = () => {
          if (compareLoadSeqRef.current !== seq) return;
          completedSteps += 1;
          setCompareLoadingProgress(
            Math.min(92, Math.round(12 + (completedSteps / totalSteps) * 78))
          );
        };

        const fetchedTiles = await Promise.all(
          eligibleTiles.map(async (tileScene) => {
            const [mtl, entries] = await Promise.all([
              fetchSceneMtl(tileScene).then((res) => {
                bumpCompareProgress();
                return res;
              }),
              Promise.all(
                needed.map(async (bk) => {
                  const ov = await fetchBandOverview(tileScene, bk, false);
                  bumpCompareProgress();
                  return [bk, ov] as const;
                })
              ),
            ]);
            const bandsMap: Partial<Record<BandKey, RasterOverview>> = {};
            for (const [bk, ov] of entries) bandsMap[bk] = ov;
            return { scene: tileScene, mtl, bandsMap };
          })
        );
        if (compareLoadSeqRef.current !== seq) return;

        const lead = fetchedTiles[0];
        setCompareCalibration(lead.mtl);
        setCompareBands(lead.bandsMap);

        const defaultRange = VISUALIZATION_PRESETS[comparePreset].defaultRange;
        const probe = renderSceneToCanvas({
          item: lead.scene,
          bands: lead.bandsMap,
          calibration: lead.mtl,
          preset: comparePreset,
          colormap: VISUALIZATION_PRESETS[comparePreset].defaultColormap,
          minVal: defaultRange[0],
          maxVal: defaultRange[1],
          gamma: 1.0,
          thresholdMask: {
            enabled: false,
            minTempC: 35,
            highlightColor: '#22d3ee',
          },
          customMath,
          aoiBbox: null,
          upsampling,
          skipMapWarp: true,
        });
        if (!probe || compareLoadSeqRef.current !== seq) return;
        const [cMin, cMax] = getRecommendedRangeForPreset(
          probe.stats,
          comparePreset
        );

        const rgbTiles =
          comparePreset === 'true-color' && fetchedTiles.length > 1
            ? fetchedTiles
                .filter((t) => t.bandsMap.red && t.bandsMap.green && t.bandsMap.blue)
                .map((t) => ({
                  rBand: t.bandsMap.red!.data,
                  gBand: t.bandsMap.green!.data,
                  bBand: t.bandsMap.blue!.data,
                  sunElevationDeg: t.scene.properties['view:sun_elevation'] ?? 35,
                }))
            : [];
        const sharedTrueColorBalance =
          rgbTiles.length > 1
            ? computeMultiTileTrueColorBalance(rgbTiles, cMin, cMax)
            : undefined;

        const renderedTiles: CompareRenderedTile[] = [];
        for (const t of fetchedTiles) {
          const out = renderSceneToCanvas({
            item: t.scene,
            bands: t.bandsMap,
            calibration: t.mtl,
            preset: comparePreset,
            colormap: VISUALIZATION_PRESETS[comparePreset].defaultColormap,
            minVal: cMin,
            maxVal: cMax,
            gamma: comparePreset === 'true-color' ? 1.25 : 1.0,
            thresholdMask: {
              enabled: false,
              minTempC: 35,
              highlightColor: '#22d3ee',
            },
            customMath,
            aoiBbox: null,
            upsampling,
            trueColorBalance:
              fetchedTiles.length > 1 ? sharedTrueColorBalance : undefined,
          });
          if (out) {
            renderedTiles.push({ scene: t.scene, rendered: out });
          }
        }

        if (renderedTiles.length > 0 && compareLoadSeqRef.current === seq) {
          setCompareRenderedTiles(renderedTiles);
          setCompareRendered(renderedTiles[0].rendered);
          setCompareLoadingProgress(100);
          setRenderedThumbs((prev) =>
            prev[renderedTiles[0].scene.id]
              ? prev
              : { ...prev, [renderedTiles[0].scene.id]: renderedTiles[0].rendered.dataUrl }
          );
        }
      } catch {
        // Silently keep primary map responsive if secondary scene fails
      } finally {
        if (compareLoadSeqRef.current === seq) {
          setCompareLoading(false);
        }
      }
    })();
  }, [
    swipeEnabled,
    juxtaposeMode,
    autoCompositeDaytime,
    compareCompositeInfo,
    compareScene,
    comparePreset,
    customMath,
    upsampling,
    activeScene,
  ]);

  void compareCalibration;
  void compareBands;

  // Resolve a STAC item from cache, results, or live USGS STAC lookup by ID
  const resolveSceneById = useCallback(
    async (sceneId: string): Promise<StacItem | null> => {
      if (sceneCacheRef.current[sceneId]) return sceneCacheRef.current[sceneId];
      const inResults = results.find((r) => r.id === sceneId);
      if (inResults) {
        sceneCacheRef.current[sceneId] = inResults;
        return inResults;
      }
      const fetched = await fetchScenesByIds([sceneId]);
      cacheScenes(fetched);
      if (fetched.length > 0) {
        setResults((prev) => {
          const existing = new Set(prev.map((p) => p.id));
          const add = fetched.filter((f) => !existing.has(f.id));
          return add.length > 0 ? [...add, ...prev] : prev;
        });
      }
      return fetched.find((f) => f.id === sceneId) ?? fetched[0] ?? null;
    },
    [results, cacheScenes]
  );

  const handleAutoFindDaytimeRef = useRef<
    ((targetScene?: StacItem, targetPreset?: VisualizationPresetId) => Promise<void>) | null
  >(null);

  const handleAutoFindDaytime = useCallback(
    async (targetScene?: StacItem, targetPreset?: VisualizationPresetId) => {
      const baseScene = targetScene ?? activeScene;
      if (!baseScene) return;
      const effectiveComparePreset = targetPreset ?? comparePreset;
      const neededBands = VISUALIZATION_PRESETS[effectiveComparePreset].bands;

      lastAutoMatchedNightIdRef.current = baseScene.id;
      setJuxtaposeMode('landsat-day-pass');
      setAutoCompositeDaytime(true);
      setSwipeEnabled(true);
      setFindingDaytime(true);
      setCompareLoadingProgress(10);
      let foundTile = false;
      try {
        const res = await findMatchingDaytimeComposite(
          baseScene,
          currentMapBboxRef.current,
          neededBands
        );
        setDaytimeCandidates(res.allCandidates);
        setCompareCompositeInfo(res.composite);
        const leadTile = res.composite.tiles[0] ?? res.allCandidates[0] ?? null;
        if (leadTile) {
          foundTile = true;
          setCompareLoading(true);
          setCompareLoadingProgress(28);
          const tiles = res.composite.tiles.length > 0 ? res.composite.tiles : [leadTile];
          const baseMs = Date.parse(baseScene.properties.datetime);
          const dates = tiles.map((t) => t.properties.datetime.slice(0, 10)).sort();
          const deltas = tiles.map((t) =>
            Math.round((Date.parse(t.properties.datetime) - baseMs) / 86_400_000)
          );
          const minDelta = Math.min(...deltas);
          const maxDelta = Math.max(...deltas);
          const fmtDelta = (d: number) => `${d >= 0 ? '+' : ''}${d}d`;
          const deltaSpan =
            minDelta === maxDelta
              ? fmtDelta(minDelta)
              : `${fmtDelta(minDelta)}..${fmtDelta(maxDelta)}`;
          const wrsList = tiles
            .map(
              (t) =>
                `${t.properties['landsat:wrs_path']}/${t.properties['landsat:wrs_row']}`
            )
            .join('+');

          setCompareScene(leadTile);
          if (!targetPreset) {
            setComparePreset('true-color');
          }

          setCompareQueue((prev) => {
            const base =
              prev.length > 0 && prev[0].scene?.id === baseScene.id
                ? prev[0]
                : {
                    id: `cmp-${baseScene.id}-${preset}`,
                    title: `${baseScene.properties.datetime.slice(0, 10)} (${VISUALIZATION_PRESETS[preset].shortLabel})`,
                    subtitle: baseScene.id,
                    kind: 'scene' as const,
                    scene: baseScene,
                    preset,
                    colormap,
                    thumbnailUrl: renderedThumbs[baseScene.id],
                  };

            const cc = leadTile.properties['eo:cloud_cover'];
            const ccStr = cc !== undefined ? `${cc.toFixed(0)}% cld` : 'Day';
            const dateRange =
              dates[0] === dates[dates.length - 1]
                ? dates[0]
                : `${dates[0]}..${dates[dates.length - 1].slice(5)}`;
            const rightItem: CompareQueueItem =
              tiles.length > 1
                ? {
                    id: `cmp-day-mosaic-${tiles.map((t) => t.id).join('-')}`,
                    title: `Daytime Mosaic (${tiles.length} tiles, ${res.composite.compositeCoveragePct}%)`,
                    subtitle: `${dateRange} (${deltaSpan}), WRS ${wrsList}`,
                    kind: 'scene',
                    scene: leadTile,
                    preset: effectiveComparePreset,
                  }
                : {
                    id: `cmp-day-${leadTile.id}`,
                    title: `Daytime ${leadTile.properties.datetime.slice(0, 10)}`,
                    subtitle: `${leadTile.properties.datetime.slice(0, 10)} (${deltaSpan}), ${ccStr}, ${VISUALIZATION_PRESETS[effectiveComparePreset].shortLabel}`,
                    kind: 'scene',
                    scene: leadTile,
                    preset: effectiveComparePreset,
                  };

            return [base, rightItem];
          });
        } else {
          setSearchError('No matching daytime optical scene found over this swath.');
        }
      } finally {
        if (!foundTile) {
          setCompareLoadingProgress(null);
        }
        setFindingDaytime(false);
      }
    },
    [activeScene, preset, comparePreset, colormap, renderedThumbs]
  );

  handleAutoFindDaytimeRef.current = handleAutoFindDaytime;

  // Sync the active split/opacity comparator whenever compareQueue is modified
  const syncComparatorWithQueue = useCallback(
    (queue: CompareQueueItem[]) => {
      if (queue.length === 0) {
        setSwipeEnabled(false);
        return;
      }

      const first = queue[0];
      const second = queue[1];

      if (first?.kind === 'scene' && first.scene) {
        if (activeScene?.id !== first.scene.id || preset !== first.preset) {
          setPreset(first.preset);
          setColormap(
            first.colormap ?? VISUALIZATION_PRESETS[first.preset].defaultColormap
          );
          handleSelectScene(first.scene, first.preset);
        }
      }

      if (second?.kind === 'esri-day') {
        setJuxtaposeMode('esri-day-satellite');
        setSwipeEnabled(true);
        return;
      }

      if (!second) {
        lastAutoMatchedNightIdRef.current = null;
        setCompareScene(null);
        setJuxtaposeMode('landsat-day-pass');
        setSwipeEnabled(true);
        return;
      }

      if (second.kind === 'scene' && second.scene) {
        const rightScene = second.scene;
        const isDayMosaic = second.id.startsWith('cmp-day-mosaic-');
        if (!isDayMosaic) {
          setAutoCompositeDaytime(false);
          setCompareCompositeInfo(null);
        }
        setCompareScene(rightScene);
        setComparePreset(second.preset);
        setJuxtaposeMode(
          rightScene.id === first.scene?.id
            ? 'dual-night-spectral'
            : isSentinel2Scene(rightScene) !== isSentinel2Scene(first.scene)
              ? 'cross-sensor-night'
              : 'landsat-day-pass'
        );
        setDaytimeCandidates((prev) =>
          prev.some((p) => p.id === rightScene.id) ? prev : [rightScene, ...prev]
        );
        setSwipeEnabled(true);
      }
    },
    [activeScene, preset, handleSelectScene, handleAutoFindDaytime]
  );

  const enqueueToCompare = useCallback(
    (newItem: CompareQueueItem, switchTab = false) => {
      setCompareQueue((prev) => {
        // Avoid duplicates of identical scene + preset
        const filtered = prev.filter(
          (q) =>
            !(
              q.kind === newItem.kind &&
              q.scene?.id === newItem.scene?.id &&
              q.preset === newItem.preset
            )
        );

        let next: CompareQueueItem[];
        if (filtered.length === 0 && activeScene && activeScene.id !== newItem.scene?.id) {
          const baseItem: CompareQueueItem = {
            id: `cmp-${activeScene.id}-${preset}`,
            title: `${activeScene.properties.datetime.slice(0, 10)} (${VISUALIZATION_PRESETS[preset].shortLabel})`,
            subtitle: activeScene.id,
            kind: 'scene',
            scene: activeScene,
            preset,
            colormap,
            thumbnailUrl: renderedThumbs[activeScene.id],
          };
          next = [baseItem, newItem];
        } else {
          next = [...filtered, newItem];
        }

        syncComparatorWithQueue(next);
        return next;
      });
      if (switchTab) {
        setActiveTab('compare');
      }
    },
    [activeScene, preset, colormap, renderedThumbs, syncComparatorWithQueue]
  );

  // Unified Highlight selection (identical behavior for Bordeaux & all global themes)
  const handleSelectHighlight = useCallback(
    async (hl: HighlightPin, switchToVisualize = true) => {
      setActiveHighlightId(hl.id);
      setViewTarget((prev) => ({
        center: hl.center,
        zoom: hl.zoom,
        seq: prev.seq + 1,
      }));
      currentMapBboxRef.current = hl.bbox;
      setSearchError(null);
      setLoadingStatus(`Loading ${hl.title}…`);

      try {
        // If part of multi-stage theme (e.g. Bordeaux wildfire progression), prefetch sibling scenes for instant < Date > stepping
        const siblings = HIGHLIGHT_PINS.filter(
          (p) => p.themeId === hl.themeId
        ).map((p) => p.sceneId);
        const missingIds = siblings.filter((id) => !sceneCacheRef.current[id]);
        if (missingIds.length > 0) {
          void fetchScenesByIds(missingIds).then((fetched) => {
            cacheScenes(fetched);
            setResults((prev) => {
              const existing = new Set(prev.map((x) => x.id));
              const add = fetched.filter((f) => !existing.has(f.id));
              return add.length > 0 ? [...add, ...prev] : prev;
            });
          });
        }

        const primary = await resolveSceneById(hl.sceneId);
        if (!primary) {
          const msg = isProxyUnreachable()
            ? `Couldn't load "${hl.title}": the NightSight data proxy (${PROXY_HOST}) is unreachable from your browser and this scene isn't in the offline cache.`
            : `Couldn't load "${hl.title}": scene ${hl.sceneId} wasn't returned by USGS STAC. Please try again shortly.`;
          setSearchError(msg);
          setRenderError(msg);
          setLoadingStatus(null);
          return;
        }

        setPreset(hl.preset);
        setColormap(
          hl.colormap ?? VISUALIZATION_PRESETS[hl.preset].defaultColormap
        );
        setBasemap(hl.basemap ?? 'world-imagery');
        setOpacity(hl.opacity ?? 0.9);
        setGamma(hl.gamma ?? 1.0);
        setBlendMode(hl.blendMode ?? 'normal');
        setFootprintMode(hl.footprintMode ?? 'active-only');
        setShowLabelsOverlay(hl.showLabelsOverlay ?? true);
        setAutoSweep(false);

        autoStretchNextRenderRef.current = true;
        handleSelectScene(primary, hl.preset, Boolean(hl.aoiBbox));
        if (hl.aoiBbox) {
          setAoiBbox(hl.aoiBbox);
        }

        if (hl.compareEnabled) {
          setCompareMode(hl.compareMode ?? 'split');
          const nextJMode = hl.juxtaposeMode ?? 'esri-day-satellite';
          setJuxtaposeMode(nextJMode);
          const nextComparePreset =
            hl.comparePartnerPreset ?? hl.comparePreset ?? 'true-color';
          setComparePreset(nextComparePreset);
          setSwipePct(hl.swipePct ?? 55);
          if (hl.comparePartnerSceneId) {
            setAutoCompositeDaytime(false);
            setCompareCompositeInfo(null);
            const partner = await resolveSceneById(hl.comparePartnerSceneId);
            if (partner) {
              cacheScenes([partner]);
              setCompareScene(partner);
            }
          }
          setSwipeEnabled(true);
        } else {
          setSwipeEnabled(false);
        }
        setShowEffects(false);
        if (switchToVisualize) {
          setActiveTab('visualize');
        }
      } catch (err) {
        setLoadingStatus(null);
        setSearchError(
          err instanceof Error ? err.message : 'Failed loading highlight scene'
        );
      }
    },
    [resolveSceneById, cacheScenes, handleSelectScene]
  );

  const handleZoomToHighlight = (hl: HighlightPin) => {
    setViewTarget((prev) => ({
      center: hl.center,
      zoom: hl.zoom,
      seq: prev.seq + 1,
    }));
    currentMapBboxRef.current = hl.bbox;
  };

  const handleAddHighlightToCompare = async (hl: HighlightPin) => {
    setLoadingStatus(`Fetching ${hl.dateStr} for Compare…`);
    try {
      const scene = await resolveSceneById(hl.sceneId);
      setLoadingStatus(null);
      if (!scene) return;
      enqueueToCompare({
        id: `cmp-hl-${hl.id}-${hl.preset}`,
        title: hl.title,
        subtitle: `${hl.dateStr}, ${VISUALIZATION_PRESETS[hl.preset].shortLabel}`,
        kind: 'scene',
        scene,
        preset: hl.preset,
        colormap: hl.colormap ?? VISUALIZATION_PRESETS[hl.preset].defaultColormap,
        center: hl.center,
        zoom: hl.zoom,
        thumbnailUrl: hl.thumbnailUrl ?? renderedThumbs[hl.sceneId],
      });
    } catch {
      setLoadingStatus(null);
    }
  };

  // Chronological timeline for the date stepper
  const timelineScenes = useMemo(() => {
    if (!activeScene) return [] as StacItem[];
    const [aw, as, ae, an] = activeScene.bbox;
    const cx = (aw + ae) / 2;
    const cy = (as + an) / 2;

    const map = new Map<string, StacItem>();
    for (const r of [...results, ...Object.values(sceneCacheRef.current)]) {
      const [rw, rs, re, rn] = r.bbox;
      const rcx = (rw + re) / 2;
      const rcy = (rs + rn) / 2;
      if (Math.abs(rcx - cx) < 2.2 && Math.abs(rcy - cy) < 2.2) {
        const cc = r.properties['eo:cloud_cover'];
        const passesCloud =
          filters.maxCloudCover >= 100 ||
          cc === undefined ||
          cc === null ||
          cc < 0 ||
          cc <= filters.maxCloudCover;
        if (passesCloud) {
          map.set(r.id, r);
        }
      }
    }
    map.set(activeScene.id, activeScene);

    return Array.from(map.values()).sort((a, b) =>
      a.properties.datetime.localeCompare(b.properties.datetime)
    );
  }, [activeScene, results, filters.maxCloudCover]);

  const currentTimelineIdx = activeScene
    ? timelineScenes.findIndex((s) => s.id === activeScene.id)
    : -1;
  const canStepPrev = currentTimelineIdx > 0;
  const canStepNext =
    currentTimelineIdx >= 0 && currentTimelineIdx < timelineScenes.length - 1;

  const handleShowLatestDate = useCallback(async () => {
    if (findingLatestDate) return;
    setFindingLatestDate(true);
    setSearchError(null);
    try {
      const targetBbox: [number, number, number, number] =
        aoiBbox ??
        normalizeBbox([
          mapCamera.lng - 0.25,
          mapCamera.lat - 0.2,
          mapCamera.lng + 0.25,
          mapCamera.lat + 0.2,
        ]);
      const isCurrentDay =
        activeScene && (activeScene.properties['view:sun_elevation'] ?? -10) > 10;
      const latestFilters: SearchFilters = {
        ...DEFAULT_SEARCH_FILTERS,
        orbitMode: isCurrentDay ? 'day-only' : 'night-only',
        sortBy: 'newest',
        limit: 20,
      };
      const data = await searchLandsatScenes(targetBbox, latestFilters);
      const fetched = data.features ?? [];
      if (fetched.length === 0) {
        setSearchError('No recent Landsat 8/9 acquisitions found over this area.');
        return;
      }
      cacheScenes(fetched);
      setResults((prev) => {
        const existing = new Set(prev.map((x) => x.id));
        const add = fetched.filter((f) => !existing.has(f.id));
        return add.length > 0 ? [...add, ...prev] : prev;
      });
      const newest = fetched[0];
      setDateMode('SINGLE');
      if (newest.id !== activeScene?.id) {
        setActiveHighlightId(null);
        handleSelectScene(newest, preset, Boolean(aoiBbox));
      }
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Failed finding latest acquisition date'
      );
    } finally {
      setFindingLatestDate(false);
    }
  }, [
    findingLatestDate,
    aoiBbox,
    mapCamera.lng,
    mapCamera.lat,
    activeScene,
    preset,
    cacheScenes,
    handleSelectScene,
  ]);

  const handleStepSceneDate = (delta: -1 | 1) => {
    if (currentTimelineIdx < 0) return;
    const target = timelineScenes[currentTimelineIdx + delta];
    if (!target) return;
    const matchingHl = HIGHLIGHT_PINS.find((h) => h.sceneId === target.id);
    if (matchingHl) {
      setActiveHighlightId(matchingHl.id);
      setPreset(matchingHl.preset);
      setColormap(
        matchingHl.colormap ?? VISUALIZATION_PRESETS[matchingHl.preset].defaultColormap
      );
      handleSelectScene(target, matchingHl.preset);
    } else {
      const isDay = (target.properties['view:sun_elevation'] ?? 0) > 10;
      const nextPreset: VisualizationPresetId = isDay
        ? 'true-color'
        : preset === 'true-color'
          ? 'thermal-b10'
          : preset;
      setPreset(nextPreset);
      setColormap(VISUALIZATION_PRESETS[nextPreset].defaultColormap);
      handleSelectScene(target, nextPreset);
    }
  };

  // Global keyboard shortcuts (?, Left/Right pass stepping, C compare toggle, Esc cancel AOI)
  const stepSceneRef = useRef(handleStepSceneDate);
  stepSceneRef.current = handleStepSceneDate;
  useEffect(() => {
    const isEditable = (el: Element | null) =>
      Boolean(
        el &&
          (el.tagName === 'INPUT' ||
            el.tagName === 'TEXTAREA' ||
            el.tagName === 'SELECT' ||
            (el as HTMLElement).isContentEditable)
      );
    const anyModalOpen =
      tutorialOpen ||
      exportOpen ||
      feedbackOpen ||
      timeSeriesOpen ||
      timelapseOpen ||
      requestAcqOpen;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(document.activeElement)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?' && !anyModalOpen) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (anyModalOpen || shortcutsOpen) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        unlockUrlSync();
        stepSceneRef.current(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        unlockUrlSync();
        stepSceneRef.current(1);
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        unlockUrlSync();
        setSwipeEnabled((v) => !v);
      } else if (e.key === 'Escape' && drawingAoi) {
        setDrawingAoi(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    tutorialOpen,
    exportOpen,
    feedbackOpen,
    timeSeriesOpen,
    timelapseOpen,
    requestAcqOpen,
    shortcutsOpen,
    drawingAoi,
    unlockUrlSync,
  ]);

  const handleChangePreset = (nextPreset: VisualizationPresetId) => {
    setPreset(nextPreset);
    setColormap(VISUALIZATION_PRESETS[nextPreset].defaultColormap);
    autoStretchNextRenderRef.current = true;
    if (activeScene) {
      void loadSceneData(activeScene, nextPreset, customMath, false, true);
    }
  };

  const handleAutoStretch = () => {
    if (!rendered || !activeScene) return;
    const st = rendered.valuesGrid
      ? computeStats(
          rendered.valuesGrid,
          rendered.width,
          rendered.height,
          activeScene,
          rendered.stats.unit,
          aoiBbox,
          null
        )
      : rendered.stats;
    const [lo, hi] = getRecommendedRangeForPreset(st, preset);
    setMinVal(lo);
    setMaxVal(hi);
  };

  useEffect(() => {
    if (
      swipeEnabled &&
      juxtaposeMode === 'landsat-day-pass' &&
      activeScene &&
      !findingDaytime &&
      lastAutoMatchedNightIdRef.current !== activeScene.id
    ) {
      if (!compareScene || !bboxesOverlap(compareScene.bbox, activeScene.bbox)) {
        setCompareScene(null);
        void handleAutoFindDaytime(activeScene);
      }
    }
  }, [
    swipeEnabled,
    juxtaposeMode,
    activeScene,
    compareScene,
    findingDaytime,
    handleAutoFindDaytime,
  ]);

  const handleToggleSwipe = () => {
    if (swipeEnabled) {
      setSwipeEnabled(false);
      setAutoSweep(false);
      return;
    }
    if (juxtaposeMode === 'landsat-day-pass' && !compareScene && activeScene) {
      void handleAutoFindDaytime(activeScene);
    } else {
      setSwipeEnabled(true);
    }
  };

  const upsertCompareRightSlot = (rightItem: CompareQueueItem) => {
    setCompareQueue((prev) => {
      const base =
        prev[0] ??
        (activeScene
          ? {
              id: `cmp-${activeScene.id}-${preset}`,
              title: `${activeScene.properties.datetime.slice(0, 10)} (${VISUALIZATION_PRESETS[preset].shortLabel})`,
              subtitle: activeScene.id,
              kind: 'scene' as const,
              scene: activeScene,
              preset,
              colormap,
              thumbnailUrl: renderedThumbs[activeScene.id],
            }
          : null);
      if (!base) return [rightItem];
      const rest = prev.slice(2).filter((q) => q.id !== rightItem.id);
      return [base, rightItem, ...rest];
    });
  };

  const handleAddEsriDayToCompare = () => {
    setJuxtaposeMode('esri-day-satellite');
    setSwipeEnabled(true);
    upsertCompareRightSlot({
      id: 'cmp-esri-day-satellite',
      title: 'Esri World Imagery (Day)',
      subtitle: 'Daytime optical basemap overlay',
      kind: 'esri-day',
      preset: 'true-color',
    });
  };

  const handleChangeJuxtaposeMode = (nextMode: JuxtaposeMode) => {
    if (nextMode === 'esri-day-satellite') {
      handleAddEsriDayToCompare();
      return;
    }
    setJuxtaposeMode(nextMode);
    if (nextMode === 'dual-night-spectral' && activeScene) {
      const rightPreset: VisualizationPresetId = isSentinel2Scene(activeScene)
        ? preset === 's2-true-color-rgb'
          ? 's2-swir-rgb'
          : 's2-true-color-rgb'
        : preset === 'swir-fire'
          ? 'split-window'
          : 'swir-fire';
      setCompareScene(activeScene);
      setComparePreset(rightPreset);
      setSwipeEnabled(true);
      upsertCompareRightSlot({
        id: `cmp-${activeScene.id}-${rightPreset}`,
        title: `${activeScene.properties.datetime.slice(0, 10)} (${VISUALIZATION_PRESETS[rightPreset].shortLabel})`,
        subtitle: activeScene.id,
        kind: 'scene',
        scene: activeScene,
        preset: rightPreset,
        colormap: VISUALIZATION_PRESETS[rightPreset].defaultColormap,
        thumbnailUrl: renderedThumbs[activeScene.id],
      });
    } else if (nextMode === 'cross-sensor-night') {
      setAutoCompositeDaytime(false);
      setCompareCompositeInfo(null);
      setSwipeEnabled(true);
    } else if (nextMode === 'landsat-day-pass' && activeScene) {
      if (daytimeCandidates.length > 0) {
        const leadTile = daytimeCandidates[0];
        const lhsWrs = `${String(activeScene.properties['landsat:wrs_path'] ?? '').padStart(3, '0')}/${String(activeScene.properties['landsat:wrs_row'] ?? '').padStart(3, '0')}`;
        const compTiles =
          compareCompositeInfo && compareCompositeInfo.lhsWrs === lhsWrs
            ? compareCompositeInfo.tiles
            : [leadTile];
        const tilesForQueue = compTiles.length > 0 ? compTiles : [leadTile];
        const dates = tilesForQueue
          .map((t) => t.properties.datetime.slice(0, 10))
          .sort();
        const dateRange =
          dates[0] === dates[dates.length - 1]
            ? dates[0]
            : `${dates[0]}..${dates[dates.length - 1].slice(5)}`;
        setCompareScene(leadTile);
        setComparePreset('true-color');
        setSwipeEnabled(true);
        upsertCompareRightSlot(
          tilesForQueue.length > 1 && compareCompositeInfo
            ? {
                id: `cmp-day-mosaic-${tilesForQueue.map((t) => t.id).join('-')}`,
                title: `Daytime Mosaic (${tilesForQueue.length} tiles, ${compareCompositeInfo.compositeCoveragePct}%)`,
                subtitle: `${dateRange}, True Colour`,
                kind: 'scene',
                scene: leadTile,
                preset: 'true-color',
              }
            : {
                id: `cmp-day-${leadTile.id}`,
                title: `Daytime ${leadTile.properties.datetime.slice(0, 10)}`,
                subtitle: `${leadTile.properties.datetime.slice(0, 10)}, True Colour`,
                kind: 'scene',
                scene: leadTile,
                preset: 'true-color',
              }
        );
      } else {
        void handleAutoFindDaytime();
      }
    }
  };

  const handleAddSceneToCompare = (item: StacItem, switchTab = true) => {
    const isNight = (item.properties['view:sun_elevation'] ?? 0) < 0;
    const itemPreset: VisualizationPresetId = isNight
      ? preset === 'true-color'
        ? 'thermal-b10'
        : preset
      : 'true-color';
    enqueueToCompare(
      {
        id: `cmp-${item.id}-${itemPreset}`,
        title: `${item.properties.datetime.slice(0, 10)} (${VISUALIZATION_PRESETS[itemPreset].shortLabel})`,
        subtitle: item.id,
        kind: 'scene',
        scene: item,
        preset: itemPreset,
        thumbnailUrl: renderedThumbs[item.id],
      },
      switchTab
    );
  };

  const handleMoveCompareItem = (id: string, delta: -1 | 1) => {
    setCompareQueue((prev) => {
      const idx = prev.findIndex((x) => x.id === id);
      const targetIdx = idx + delta;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      syncComparatorWithQueue(next);
      return next;
    });
  };

  const handleRemoveCompareItem = (id: string) => {
    setCompareQueue((prev) => {
      const next = prev.filter((x) => x.id !== id);
      syncComparatorWithQueue(next);
      return next;
    });
  };

  const handleSelectSingleCompareScene = (item: StacItem) => {
    setAutoCompositeDaytime(false);
    setCompareScene(item);
    setCompareQueue((prev) => {
      if (prev.length < 2) return prev;
      const cc = item.properties['eo:cloud_cover'];
      const ccStr = cc !== undefined ? `${cc.toFixed(0)}% cld` : 'Day';
      const deltaStr = activeScene
        ? (() => {
            const d = Math.round(
              (Date.parse(item.properties.datetime) -
                Date.parse(activeScene.properties.datetime)) /
                86_400_000
            );
            return `${d >= 0 ? '+' : ''}${d}d`;
          })()
        : '';
      return [
        prev[0],
        {
          id: `cmp-day-${item.id}`,
          title: `Daytime ${item.properties.datetime.slice(0, 10)}`,
          subtitle: `${item.properties.datetime.slice(0, 10)}${deltaStr ? ` (${deltaStr})` : ''}, ${ccStr}, ${VISUALIZATION_PRESETS[comparePreset].shortLabel}`,
          kind: 'scene',
          scene: item,
          preset: comparePreset,
        },
        ...prev.slice(2),
      ];
    });
  };

  const handleClearCompareQueue = () => {
    setCompareQueue([]);
    setCompareRenderedTiles([]);
    setSwipeEnabled(false);
    setAutoSweep(false);
  };

  // Pin handlers (EO Browser PinPanel.jsx)
  const isActiveScenePinned = Boolean(
    activeScene &&
      savedPins.some(
        (p) => p.scene.id === activeScene.id && p.preset === preset
      )
  );

  const handleSaveCurrentPin = () => {
    if (!activeScene) return;
    const dateStr = activeScene.properties.datetime.slice(0, 10);
    const matchedHl = HIGHLIGHT_PINS.find((h) => h.sceneId === activeScene.id);
    const [w, s, e, n] = activeScene.bbox;
    const center: [number, number] = matchedHl
      ? matchedHl.center
      : [(w + e) / 2, (s + n) / 2];
    const zoom = matchedHl ? matchedHl.zoom : 9.2;
    const pinId = `pin-${activeScene.id}-${preset}-${Date.now().toString(36)}`;
    const newPin: SavedPin = {
      id: pinId,
      title:
        matchedHl?.title ??
        `Landsat ${activeScene.properties.platform === 'LANDSAT_9' ? '9' : '8'} — ${VISUALIZATION_PRESETS[preset].shortLabel}`,
      dateStr,
      scene: activeScene,
      preset,
      colormap,
      minVal,
      maxVal,
      gamma,
      center,
      zoom,
      telemetry: matchedHl?.telemetry,
      description:
        matchedHl?.description ??
        `${VISUALIZATION_PRESETS[preset].label} (${minVal}..${maxVal} ${VISUALIZATION_PRESETS[preset].unit}) on WRS ${activeScene.properties['landsat:wrs_path']}/${activeScene.properties['landsat:wrs_row']}.`,
      thumbnailUrl: matchedHl?.thumbnailUrl ?? renderedThumbs[activeScene.id],
    };
    setSavedPins((prev) => [newPin, ...prev]);
  };

  const handleSelectPin = (pin: SavedPin) => {
    setPreset(pin.preset);
    setColormap(pin.colormap);
    setMinVal(pin.minVal);
    setMaxVal(pin.maxVal);
    setGamma(pin.gamma);
    setViewTarget((prev) => ({
      center: pin.center,
      zoom: pin.zoom,
      seq: prev.seq + 1,
    }));
    handleSelectScene(pin.scene, pin.preset);
    setActiveTab('visualize');
  };

  const handleZoomToPin = (pin: SavedPin) => {
    setViewTarget((prev) => ({
      center: pin.center,
      zoom: pin.zoom,
      seq: prev.seq + 1,
    }));
  };

  const handleAddPinToCompare = (pin: SavedPin) => {
    enqueueToCompare({
      id: `cmp-pin-${pin.id}`,
      title: pin.title,
      subtitle: `${pin.dateStr}, ${VISUALIZATION_PRESETS[pin.preset].shortLabel}`,
      kind: 'scene',
      scene: pin.scene,
      preset: pin.preset,
      colormap: pin.colormap,
      thumbnailUrl: pin.thumbnailUrl ?? renderedThumbs[pin.scene.id],
    });
  };

  const handleAddAllPinsToCompare = () => {
    if (savedPins.length === 0) return;
    const next: CompareQueueItem[] = savedPins.map((pin) => ({
      id: `cmp-pin-${pin.id}`,
      title: pin.title,
      subtitle: `${pin.dateStr}, ${VISUALIZATION_PRESETS[pin.preset].shortLabel}`,
      kind: 'scene',
      scene: pin.scene,
      preset: pin.preset,
      colormap: pin.colormap,
      thumbnailUrl: pin.thumbnailUrl ?? renderedThumbs[pin.scene.id],
    }));
    setCompareQueue(next);
    syncComparatorWithQueue(next);
    setActiveTab('compare');
  };

  const handleZoomToScene = (item: StacItem) => {
    const [w, s, e, n] = item.bbox;
    setViewTarget((prev) => ({
      center: [(w + e) / 2, (s + n) / 2],
      zoom: 8.6,
      seq: prev.seq + 1,
    }));
  };

  const handleCopyShareLink = async (): Promise<boolean> => {
    const params = buildShareUrlParams();
    // Shared links never carry the debug flag; the address bar keeps it.
    const shareUrl = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    const addressParams = preserveDebugParam(new URLSearchParams(params));
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}?${addressParams.toString()}`
    );
    try {
      await navigator.clipboard.writeText(shareUrl);
      return true;
    } catch {
      return false;
    }
  };

  const handleJumpToLocation = (loc: GeocodeResult) => {
    let zoom = 10.2;
    if (loc.bbox) {
      const span = Math.max(
        Math.abs(loc.bbox[2] - loc.bbox[0]),
        Math.abs(loc.bbox[3] - loc.bbox[1])
      );
      if (span > 0.01) {
        zoom = Math.max(5.5, Math.min(12.5, Math.log2(160 / span)));
      }
      currentMapBboxRef.current = normalizeBbox(loc.bbox);
    } else {
      currentMapBboxRef.current = normalizeBbox([
        loc.lng - 0.5,
        loc.lat - 0.4,
        loc.lng + 0.5,
        loc.lat + 0.4,
      ]);
    }
    setViewTarget((prev) => ({
      center: [loc.lng, loc.lat],
      zoom,
      seq: prev.seq + 1,
    }));
    setMapMovedFromScene(true);
  };

  return (
    <div className="w-full h-dvh flex relative bg-[#070b14] text-slate-100 overflow-hidden">
      <Sidebar
        isMobile={isMobile}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        activeTab={activeTab}
        onChangeTab={(nextTab) => {
          setActiveTab(nextTab);
          if (nextTab === 'search' && mapMovedFromScene && !searching) {
            setSearchSubTab('search');
            setDisplayingResults(true);
            void runSearch(currentMapBboxRef.current, filters, true);
          }
        }}
        searchSubTab={searchSubTab}
        onChangeSearchSubTab={(nextSubTab) => {
          setSearchSubTab(nextSubTab);
          if (nextSubTab === 'search' && mapMovedFromScene && !searching) {
            setDisplayingResults(true);
            void runSearch(currentMapBboxRef.current, filters, true);
          }
        }}
        displayingResults={displayingResults}
        onChangeDisplayingResults={setDisplayingResults}
        selectedThemeId={selectedThemeId}
        onChangeThemeId={setSelectedThemeId}
        filters={filters}
        onChangeFilters={setFilters}
        onSearchMapView={() => {
          setSearchSubTab('search');
          setDisplayingResults(true);
          void runSearch(aoiBbox ?? currentMapBboxRef.current, filters, true);
        }}
        onSearchAllPassesMapView={() => {
          const nextFilters: SearchFilters = { ...filters, orbitMode: 'all' };
          setFilters(nextFilters);
          setSearchSubTab('search');
          setDisplayingResults(true);
          void runSearch(aoiBbox ?? currentMapBboxRef.current, nextFilters, true);
        }}
        onLoadMoreResults={() => {
          const nextFilters: SearchFilters = {
            ...filters,
            limit: Math.min(filters.limit + 30, 120),
          };
          setFilters(nextFilters);
          void runSearch(aoiBbox ?? currentMapBboxRef.current, nextFilters, false);
        }}
        onResetFilters={() => setFilters(DEFAULT_SEARCH_FILTERS)}
        onJumpToLocation={(loc) => {
          handleJumpToLocation(loc);
          if (isMobile) setSidebarCollapsed(true);
        }}
        onSelectHighlight={(hl) => {
          unlockUrlSync();
          void handleSelectHighlight(hl);
          if (isMobile) setSidebarCollapsed(true);
        }}
        s2Catalog={s2Catalog}
        onSelectS2CatalogScene={(scene) => {
          unlockUrlSync();
          setActiveHighlightId(null);
          setSwipeEnabled(false);
          const [w, s, e, n] = scene.bbox;
          setViewTarget((prev) => ({
            center: [(w + e) / 2, (s + n) / 2],
            zoom: 9.6,
            seq: prev.seq + 1,
          }));
          const swirStats = (
            scene.assets?.swir22 as
              | { 'raster:bands'?: Array<{ statistics?: { max?: number } }> }
              | undefined
          )?.['raster:bands']?.[0]?.statistics;
          const hasStrongFlares = (swirStats?.max ?? 0) >= 0.8;
          const nextPreset: VisualizationPresetId = hasStrongFlares
            ? 's2-swir-rgb'
            : 's2-true-color-rgb';
          setPreset(nextPreset);
          setColormap(VISUALIZATION_PRESETS[nextPreset].defaultColormap);
          setGamma(nextPreset === 's2-true-color-rgb' ? 0.5 : 1.0);
          setBlendMode(nextPreset === 's2-true-color-rgb' ? 'screen' : 'normal');
          setResults((prev) =>
            prev.some((x) => x.id === scene.id) ? prev : [scene, ...prev]
          );
          handleSelectScene(scene, nextPreset, false);
          setActiveTab('visualize');
          if (isMobile) setSidebarCollapsed(true);
        }}
        onLoadCustomCogScene={(scene, suggestedPreset, suggestedRange) => {
          unlockUrlSync();
          setActiveHighlightId(null);
          setSwipeEnabled(false);
          const [w, s, e, n] = scene.bbox;
          const span = Math.max(Math.abs(e - w), Math.abs(n - s), 0.05);
          const autoZoom = Math.max(2.5, Math.min(13.5, Math.round((8.2 - Math.log2(span)) * 10) / 10));
          setViewTarget((prev) => ({
            center: [(w + e) / 2, (s + n) / 2],
            zoom: autoZoom,
            seq: prev.seq + 1,
          }));
          setPreset(suggestedPreset);
          setColormap(
            suggestedPreset === 's2-night-lights'
              ? 'inferno'
              : VISUALIZATION_PRESETS[suggestedPreset].defaultColormap
          );
          setMinVal(suggestedRange[0]);
          setMaxVal(suggestedRange[1]);
          setGamma(1.0);
          setBlendMode('normal');
          autoStretchNextRenderRef.current = false;
          setResults((prev) => [scene, ...prev.filter((x) => x.id !== scene.id)]);
          handleSelectScene(scene, suggestedPreset, false);
          setActiveTab('visualize');
          if (isMobile) setSidebarCollapsed(true);
        }}
        onZoomToHighlight={(hl) => {
          unlockUrlSync();
          handleZoomToHighlight(hl);
          if (isMobile) setSidebarCollapsed(true);
        }}
        onAddHighlightToCompare={(hl) => {
          unlockUrlSync();
          void handleAddHighlightToCompare(hl);
        }}
        activeHighlightId={activeHighlightId}
        loadingStatus={loadingStatus}
        renderError={renderError}
        searching={searching}
        searchError={searchError}
        totalMatched={totalMatched}
        results={results}
        onHoverScene={setHoveredSceneId}
        renderedThumbs={renderedThumbs}
        activeScene={activeScene}
        compareScene={compareScene}
        onSelectScene={(item) => {
          unlockUrlSync();
          setActiveHighlightId(null);
          handleSelectScene(item);
          setShowEffects(false);
          setActiveTab('visualize');
          if (isMobile) setSidebarCollapsed(true);
        }}
        onAddSceneToCompare={(item) => {
          unlockUrlSync();
          handleAddSceneToCompare(item, false);
        }}
        onZoomToScene={(item) => {
          unlockUrlSync();
          handleZoomToScene(item);
          if (isMobile) setSidebarCollapsed(true);
        }}
        onStepSceneDate={(d) => {
          unlockUrlSync();
          handleStepSceneDate(d);
        }}
        onShowLatestDate={() => {
          unlockUrlSync();
          void handleShowLatestDate();
        }}
        findingLatestDate={findingLatestDate}
        canStepPrev={canStepPrev}
        canStepNext={canStepNext}
        timelinePosition={{
          current: currentTimelineIdx + 1,
          total: timelineScenes.length,
        }}
        timelineScenes={timelineScenes}
        dateMode={dateMode}
        onChangeDateMode={setDateMode}
        mosaicFromDate={mosaicFromDate}
        mosaicToDate={mosaicToDate}
        onChangeMosaicDates={(from, to) => {
          setMosaicFromDate(from);
          setMosaicToDate(to);
        }}
        primaryMosaicTiles={primaryMosaicTiles}
        primaryMosaicLoading={primaryMosaicLoading}
        showEffects={showEffects}
        onToggleShowEffects={(show) =>
          setShowEffects((prev) => (show !== undefined ? show : !prev))
        }
        showImageryLayer={showImageryLayer}
        onToggleImageryLayer={() => setShowImageryLayer((v) => !v)}
        preset={preset}
        onChangePreset={(p) => {
          unlockUrlSync();
          handleChangePreset(p);
        }}
        colormap={colormap}
        onChangeColormap={(c) => {
          unlockUrlSync();
          setColormap(c);
        }}
        minVal={minVal}
        maxVal={maxVal}
        onChangeRange={(lo, hi) => {
          setMinVal(lo);
          setMaxVal(hi);
        }}
        onAutoStretch={handleAutoStretch}
        gamma={gamma}
        onChangeGamma={setGamma}
        blendMode={blendMode}
        onChangeBlendMode={setBlendMode}
        opacity={opacity}
        onChangeOpacity={setOpacity}
        upsampling={upsampling}
        onChangeUpsampling={setUpsampling}
        thresholdMask={thresholdMask}
        onChangeThresholdMask={setThresholdMask}
        customMath={customMath}
        onChangeCustomMath={setCustomMath}
        stats={rendered?.stats ?? null}
        drawingAoi={drawingAoi}
        onToggleDrawAoi={() =>
          setDrawingAoi((v) => {
            if (!v && isMobile) setSidebarCollapsed(true);
            return !v;
          })
        }
        aoiBbox={aoiBbox}
        onClearAoi={() => setAoiBbox(null)}
        swipeEnabled={swipeEnabled}
        onToggleSwipe={handleToggleSwipe}
        compareMode={compareMode}
        onChangeCompareMode={setCompareMode}
        compareOpacity={compareOpacity}
        onChangeCompareOpacity={setCompareOpacity}
        swipePct={swipePct}
        onChangeSwipePct={setSwipePct}
        autoSweep={autoSweep}
        onToggleAutoSweep={() => setAutoSweep((v) => !v)}
        juxtaposeMode={juxtaposeMode}
        onChangeJuxtaposeMode={handleChangeJuxtaposeMode}
        daytimeCandidates={daytimeCandidates}
        onSelectCompareScene={handleSelectSingleCompareScene}
        autoCompositeDaytime={autoCompositeDaytime}
        onToggleAutoComposite={(enabled) => {
          setAutoCompositeDaytime(enabled);
          if (enabled && (!compareCompositeInfo || compareCompositeInfo.tiles.length === 0) && activeScene) {
            void handleAutoFindDaytime(activeScene, comparePreset);
          }
        }}
        compareCompositeInfo={compareCompositeInfo}
        comparePreset={comparePreset}
        onChangeComparePreset={setComparePreset}
        onAutoFindDaytime={() => void handleAutoFindDaytime()}
        findingDaytime={findingDaytime}
        compareLoading={compareLoading}
        compareQueue={compareQueue}
        onMoveCompareItem={handleMoveCompareItem}
        onRemoveCompareItem={handleRemoveCompareItem}
        onClearCompareQueue={handleClearCompareQueue}
        onAddActiveSceneToCompare={() => {
          setActiveTab('compare');
          if (!activeScene) return;
          if (
            compareQueue.length === 0 ||
            compareQueue[0]?.scene?.id !== activeScene.id
          ) {
            void handleAutoFindDaytime(activeScene);
          } else {
            handleAddSceneToCompare(activeScene, true);
          }
        }}
        onAddEsriDayToCompare={handleAddEsriDayToCompare}
        onAddAllPinsToCompare={handleAddAllPinsToCompare}
        savedPins={savedPins}
        isActiveScenePinned={isActiveScenePinned}
        onSaveCurrentPin={handleSaveCurrentPin}
        onSelectPin={(pin) => {
          handleSelectPin(pin);
          if (isMobile) setSidebarCollapsed(true);
        }}
        onZoomToPin={(pin) => {
          handleZoomToPin(pin);
          if (isMobile) setSidebarCollapsed(true);
        }}
        onAddPinToCompare={handleAddPinToCompare}
        onOpenPinTimeSeries={(pin) => {
          setTimeSeriesPinId(pin.id);
          setTimeSeriesOpen(true);
        }}
        onRemovePin={(id) =>
          setSavedPins((prev) => prev.filter((p) => p.id !== id))
        }
        onRenamePin={(id, title) =>
          setSavedPins((prev) =>
            prev.map((p) => (p.id === id ? { ...p, title } : p))
          )
        }
        onClearPins={() => setSavedPins([])}
        onImportPins={(incoming) => {
          const existingIds = new Set(savedPins.map((p) => p.id));
          const unique = incoming.filter((p) => !existingIds.has(p.id));
          if (unique.length > 0) {
            setSavedPins((prev) => {
              const prevIds = new Set(prev.map((p) => p.id));
              return [...unique.filter((p) => !prevIds.has(p.id)), ...prev];
            });
          }
          return unique.length;
        }}
        onCopyShareLink={handleCopyShareLink}
        onOpenAbout={() => setTutorialOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenFeedback={() => setFeedbackOpen(true)}
        onGoHome={() => {
          setUrlSyncUnlocked(false);
          if (window.location.search) {
            const debugQs = preserveDebugParam(new URLSearchParams()).toString();
            window.history.replaceState(
              null,
              '',
              debugQs ? `${window.location.pathname}?${debugQs}` : window.location.pathname
            );
          }
          setActiveTab('search');
          setSearchSubTab('highlights');
          setDisplayingResults(false);
          setSelectedThemeId('all-nighttime');
          setShowEffects(false);
          setDrawingAoi(false);
          setHistogramOpen(false);
          const fresh = pickRandomFreshHighlight();
          void handleSelectHighlight(fresh, false);
        }}
      />

      <div className="relative flex-1 h-full overflow-hidden">
        <MapWorkspace
          isMobile={isMobile}
          isLoading={
            Boolean(loadingStatus) ||
            searching ||
            findingLatestDate ||
            primaryMosaicLoading
          }
          loadingProgress={loadingProgress}
          compareLoadingProgress={compareLoadingProgress}
          sidebarCollapsed={sidebarCollapsed}
          basemap={basemap}
          onSelectBasemap={(bm) => {
            unlockUrlSync();
            setBasemap(bm);
          }}
          viewTarget={viewTarget}
          results={results}
          activeScene={activeScene}
          hoveredSceneId={hoveredSceneId}
          calibration={calibration}
          rendered={rendered}
          primaryMosaicTiles={dateMode === 'MOSAIC' ? primaryMosaicTiles : []}
          preset={preset}
          colormap={colormap}
          minVal={minVal}
          maxVal={maxVal}
          gamma={gamma}
          thresholdMask={thresholdMask}
          customMath={customMath}
          opacity={opacity}
          onChangeOpacity={setOpacity}
          upsampling={upsampling}
          blendMode={blendMode}
          showImageryLayer={showImageryLayer}
          onToggleImageryLayer={() => setShowImageryLayer((v) => !v)}
          showLabelsOverlay={showLabelsOverlay}
          onToggleLabelsOverlay={() => setShowLabelsOverlay((v) => !v)}
          labelsAboveImagery={labelsAboveImagery}
          onToggleLabelsAboveImagery={() => setLabelsAboveImagery((v) => !v)}
          footprintMode={footprintMode}
          onChangeFootprintMode={setFootprintMode}
          onSelectScene={(item) => {
            setActiveHighlightId(null);
            handleSelectScene(item);
            setActiveTab('visualize');
          }}
          onJumpToLocation={(loc) => {
            unlockUrlSync();
            handleJumpToLocation(loc);
          }}
          onMapCameraChange={setMapCamera}
          onUserMapInteract={unlockUrlSync}
          onGpuPrimaryActiveChange={setGpuPrimaryActive}
          onOpenTutorial={() => setTutorialOpen(true)}
          onMapBoundsChanged={(bbox) => {
            currentMapBboxRef.current = bbox;
            if (activeScene) {
              const centerLng = normalizeLng((bbox[0] + bbox[2]) / 2);
              const centerLat = (bbox[1] + bbox[3]) / 2;
              const [sw, ss, se, sn] = activeScene.bbox;
              const outside =
                centerLng < sw || centerLng > se || centerLat < ss || centerLat > sn;
              setMapMovedFromScene(outside);
            } else {
              setMapMovedFromScene(false);
            }
          }}
          onSearchHere={(bbox) => {
            currentMapBboxRef.current = bbox;
            setActiveTab('search');
            setSearchSubTab('search');
            setDisplayingResults(true);
            void runSearch(bbox, filters, true);
          }}
          searching={searching}
          mapMovedFromScene={mapMovedFromScene}
          drawingAoi={drawingAoi}
          onToggleDrawAoi={() => setDrawingAoi((v) => !v)}
          onCancelDrawAoi={() => setDrawingAoi(false)}
          onFinishDrawAoi={(bbox) => {
            setDrawingAoi(false);
            setAoiBbox(bbox);
          }}
          aoiBbox={aoiBbox}
          onClearAoi={() => setAoiBbox(null)}
          histogramOpen={histogramOpen}
          onToggleHistogram={() => setHistogramOpen((v) => !v)}
          onOpenTimeSeries={() => {
            setTimeSeriesPinId(null);
            setTimeSeriesOpen(true);
          }}
          onOpenTimelapse={() => setTimelapseOpen(true)}
          onOpenRequestAcquisition={() => setRequestAcqOpen(true)}
          thresholdEnabled={thresholdMask.enabled}
          thresholdTempC={thresholdMask.minTempC}
          onOpenExport={() => setExportOpen(true)}
          swipeEnabled={swipeEnabled}
          compareMode={compareMode}
          compareOpacity={compareOpacity}
          swipePct={swipePct}
          onChangeSwipePct={setSwipePct}
          autoSweep={autoSweep}
          onToggleAutoSweep={() => setAutoSweep((v) => !v)}
          juxtaposeMode={juxtaposeMode}
          compareScene={compareScene}
          compareRendered={compareRendered}
          compareRenderedTiles={compareRenderedTiles}
          compareCompositeInfo={autoCompositeDaytime ? compareCompositeInfo : null}
          compareLoading={compareLoading}
          findingDaytime={findingDaytime}
          comparePreset={comparePreset}
          compareCalibration={compareCalibration}
          pinnedMarkers={pinnedMarkers}
          onAddMarker={(m) => setPinnedMarkers((prev) => [...prev, m])}
          onRemoveMarker={(id) =>
            setPinnedMarkers((prev) => prev.filter((item) => item.id !== id))
          }
          onClearMarkers={() => setPinnedMarkers([])}
          customOverlays={customOverlays}
          onAddCustomOverlay={(ov) =>
            setCustomOverlays((prev) => [...prev, ov])
          }
          onUpdateCustomOverlay={(id, patch) =>
            setCustomOverlays((prev) =>
              prev.map((o) => (o.id === id ? { ...o, ...patch } : o))
            )
          }
          onRemoveCustomOverlay={(id) =>
            setCustomOverlays((prev) => prev.filter((o) => o.id !== id))
          }
        />
        <MapNotice
          renderError={renderError}
          onDismissRenderError={() => setRenderError(null)}
        />
      </div>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        item={activeScene}
        rendered={rendered}
        preset={preset}
        colormap={colormap}
        minVal={minVal}
        maxVal={maxVal}
        calibration={calibration}
        aoiBbox={aoiBbox}
      />

      <TutorialModal
        open={tutorialOpen}
        onClose={() => setTutorialOpen(false)}
        onDontShowAgain={() => {
          setTutorialDismissedCookie();
          setTutorialOpen(false);
        }}
        onRemindLater={() => setTutorialOpen(false)}
        onOpenFeedback={() => setFeedbackOpen(true)}
      />

      <FeedbackModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        activeSceneId={activeScene?.id}
        activePreset={preset}
      />

      <TimeSeriesModal
        open={timeSeriesOpen}
        onClose={() => setTimeSeriesOpen(false)}
        aoiBbox={aoiBbox}
        pinnedMarkers={pinnedMarkers}
        savedPins={savedPins}
        initialPinId={timeSeriesPinId}
        mapCamera={mapCamera}
        activeScene={activeScene}
        activePreset={preset}
        onSelectScene={(item) => {
          unlockUrlSync();
          setActiveHighlightId(null);
          handleSelectScene(item);
          setActiveTab('visualize');
        }}
      />

      <TimelapseModal
        open={timelapseOpen}
        onClose={() => setTimelapseOpen(false)}
        aoiBbox={aoiBbox}
        pinnedMarkers={pinnedMarkers}
        savedPins={savedPins}
        mapCamera={mapCamera}
        activeScene={activeScene}
        activePreset={preset}
        activeColormap={colormap}
        onSelectScene={(item) => {
          unlockUrlSync();
          setActiveHighlightId(null);
          handleSelectScene(item);
          setActiveTab('visualize');
        }}
      />

      <AcquisitionRequestModal
        open={requestAcqOpen}
        onClose={() => setRequestAcqOpen(false)}
        aoiBbox={aoiBbox}
        mapCamera={mapCamera}
        activeScene={activeScene}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
};

export default App;

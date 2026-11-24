import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowDown,
  ArrowUp,
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cloud,
  Compass,
  Crop,
  Crosshair,
  Eye,
  EyeOff,
  Flame,
  Globe2,
  Layers,
  MapPin,
  Maximize2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  RotateCcw,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Thermometer,
  Trash2,
  Wand2,
  AlertTriangle,
  X,
} from 'lucide-react';
import type {
  BandKey,
  CollectionTierFilter,
  ColormapName,
  CompareMode,
  CompareQueueItem,
  CompareRenderedTile,
  CustomMathConfig,
  DateMode,
  DaytimeCompositeInfo,
  JuxtaposeMode,
  OrbitMode,
  RasterStats,
  SavedPin,
  SearchFilters,
  SearchSortBy,
  SearchSubTab,
  SidebarTabId,
  StacItem,
  ThresholdMaskConfig,
  UpsamplingMode,
  VisualizationPresetId,
} from '../types/landsat';
import { BAND_METADATA, VISUALIZATION_PRESETS } from '../constants/basemaps';
import {
  HIGHLIGHT_PINS,
  NIGHTTIME_THEMES,
  type HighlightPin,
  type ThemeId,
} from '../constants/highlights';
import { COLORMAP_LABELS, getColormapCssGradient } from '../utils/colormaps';
import {
  geocodePlace,
  getBrowseThumbnailProxyUrl,
  type GeocodeResult,
} from '../services/stacService';
import { HighlightPinCard } from './HighlightPinCard';
import { HistogramChart } from './HistogramChart';

interface SidebarProps {
  isMobile?: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: SidebarTabId;
  onChangeTab: (tab: SidebarTabId) => void;
  searchSubTab: SearchSubTab;
  onChangeSearchSubTab: (sub: SearchSubTab) => void;
  displayingResults: boolean;
  onChangeDisplayingResults: (show: boolean) => void;
  selectedThemeId: ThemeId;
  onChangeThemeId: (id: ThemeId) => void;
  filters: SearchFilters;
  onChangeFilters: (f: SearchFilters) => void;
  onSearchMapView: () => void;
  onSearchAllPassesMapView: () => void;
  onLoadMoreResults: () => void;
  onResetFilters: () => void;
  onJumpToLocation: (loc: GeocodeResult) => void;
  onSelectHighlight: (h: HighlightPin) => void;
  onZoomToHighlight: (h: HighlightPin) => void;
  onAddHighlightToCompare: (h: HighlightPin) => void;
  activeHighlightId: string | null;
  loadingStatus: string | null;
  renderError: string | null;
  searching: boolean;
  searchError: string | null;
  totalMatched: number | null;
  results: StacItem[];
  onHoverScene: (id: string | null) => void;
  renderedThumbs: Record<string, string>;
  activeScene: StacItem | null;
  compareScene: StacItem | null;
  onSelectScene: (item: StacItem) => void;
  onAddSceneToCompare: (item: StacItem) => void;
  onZoomToScene: (item: StacItem) => void;
  onStepSceneDate: (direction: -1 | 1) => void;
  canStepPrev: boolean;
  canStepNext: boolean;
  timelinePosition?: { current: number; total: number };
  dateMode: DateMode;
  onChangeDateMode: (mode: DateMode) => void;
  mosaicFromDate: string;
  mosaicToDate: string;
  onChangeMosaicDates: (from: string, to: string) => void;
  primaryMosaicTiles?: CompareRenderedTile[];
  primaryMosaicLoading?: boolean;
  showEffects: boolean;
  onToggleShowEffects: (show?: boolean) => void;
  showImageryLayer: boolean;
  onToggleImageryLayer: () => void;
  preset: VisualizationPresetId;
  onChangePreset: (p: VisualizationPresetId) => void;
  colormap: ColormapName;
  onChangeColormap: (c: ColormapName) => void;
  minVal: number;
  maxVal: number;
  onChangeRange: (min: number, max: number) => void;
  onAutoStretch: () => void;
  gamma: number;
  onChangeGamma: (g: number) => void;
  opacity: number;
  onChangeOpacity: (o: number) => void;
  upsampling: UpsamplingMode;
  onChangeUpsampling: (u: UpsamplingMode) => void;
  thresholdMask: ThresholdMaskConfig;
  onChangeThresholdMask: (t: ThresholdMaskConfig) => void;
  customMath: CustomMathConfig;
  onChangeCustomMath: (c: CustomMathConfig) => void;
  stats: RasterStats | null;
  drawingAoi: boolean;
  onToggleDrawAoi: () => void;
  aoiBbox: [number, number, number, number] | null;
  onClearAoi: () => void;
  // Compare tab (EO Browser ComparePanel.jsx alignment)
  swipeEnabled: boolean;
  onToggleSwipe: () => void;
  compareMode: CompareMode;
  onChangeCompareMode: (mode: CompareMode) => void;
  compareOpacity: number;
  onChangeCompareOpacity: (op: number) => void;
  swipePct: number;
  onChangeSwipePct: (pct: number) => void;
  autoSweep: boolean;
  onToggleAutoSweep: () => void;
  juxtaposeMode: JuxtaposeMode;
  onChangeJuxtaposeMode: (mode: JuxtaposeMode) => void;
  daytimeCandidates: StacItem[];
  onSelectCompareScene: (item: StacItem) => void;
  autoCompositeDaytime: boolean;
  onToggleAutoComposite: (enabled: boolean) => void;
  compareCompositeInfo: DaytimeCompositeInfo | null;
  comparePreset: VisualizationPresetId;
  onChangeComparePreset: (p: VisualizationPresetId) => void;
  onAutoFindDaytime: () => void;
  findingDaytime: boolean;
  compareLoading: boolean;
  compareQueue: CompareQueueItem[];
  onMoveCompareItem: (id: string, delta: -1 | 1) => void;
  onRemoveCompareItem: (id: string) => void;
  onClearCompareQueue: () => void;
  onAddActiveSceneToCompare: () => void;
  onAddEsriDayToCompare: () => void;
  onAddAllPinsToCompare: () => void;
  // Pins tab (EO Browser PinPanel.jsx alignment)
  savedPins: SavedPin[];
  isActiveScenePinned: boolean;
  onSaveCurrentPin: () => void;
  onSelectPin: (pin: SavedPin) => void;
  onZoomToPin: (pin: SavedPin) => void;
  onAddPinToCompare: (pin: SavedPin) => void;
  onRemovePin: (id: string) => void;
  onRenamePin: (id: string, title: string) => void;
  onClearPins: () => void;
  onCopyShareLink: () => Promise<boolean> | void;
}

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const BAND_OPTIONS: BandKey[] = [
  'lwir11',
  'lwir12',
  'swir22',
  'swir16',
  'nir08',
  'red',
  'green',
  'blue',
];

const PRESET_ORDER: VisualizationPresetId[] = [
  'thermal-b10',
  'thermal-b11',
  'split-window',
  'swir-b7-osint',
  'swir-fire',
  'swir-thermal-fusion',
  'true-color',
  'custom-math',
];

export const Sidebar: React.FC<SidebarProps> = ({
  isMobile = false,
  collapsed,
  onToggleCollapse,
  activeTab,
  onChangeTab,
  searchSubTab,
  onChangeSearchSubTab,
  displayingResults,
  onChangeDisplayingResults,
  selectedThemeId,
  onChangeThemeId,
  filters,
  onChangeFilters,
  onSearchMapView,
  onSearchAllPassesMapView,
  onLoadMoreResults,
  onResetFilters,
  onJumpToLocation,
  onSelectHighlight,
  onZoomToHighlight,
  onAddHighlightToCompare,
  activeHighlightId,
  loadingStatus,
  renderError,
  searching,
  searchError,
  totalMatched,
  results,
  onHoverScene,
  renderedThumbs,
  activeScene,
  compareScene,
  onSelectScene,
  onAddSceneToCompare,
  onZoomToScene,
  onStepSceneDate,
  canStepPrev,
  canStepNext,
  timelinePosition,
  dateMode,
  onChangeDateMode,
  mosaicFromDate,
  mosaicToDate,
  onChangeMosaicDates,
  primaryMosaicTiles = [],
  primaryMosaicLoading = false,
  showEffects,
  onToggleShowEffects,
  showImageryLayer,
  onToggleImageryLayer,
  preset,
  onChangePreset,
  colormap,
  onChangeColormap,
  minVal,
  maxVal,
  onChangeRange,
  onAutoStretch,
  gamma,
  onChangeGamma,
  opacity,
  onChangeOpacity,
  upsampling,
  onChangeUpsampling,
  thresholdMask,
  onChangeThresholdMask,
  customMath,
  onChangeCustomMath,
  stats,
  drawingAoi,
  onToggleDrawAoi,
  aoiBbox,
  onClearAoi,
  swipeEnabled,
  onToggleSwipe,
  compareMode,
  onChangeCompareMode,
  compareOpacity,
  onChangeCompareOpacity,
  swipePct,
  onChangeSwipePct,
  autoSweep,
  onToggleAutoSweep,
  juxtaposeMode,
  onChangeJuxtaposeMode,
  daytimeCandidates,
  onSelectCompareScene,
  autoCompositeDaytime,
  onToggleAutoComposite,
  compareCompositeInfo,
  comparePreset,
  onChangeComparePreset,
  onAutoFindDaytime,
  findingDaytime,
  compareLoading,
  compareQueue,
  onMoveCompareItem,
  onRemoveCompareItem,
  onClearCompareQueue,
  onAddActiveSceneToCompare,
  onAddEsriDayToCompare,
  onAddAllPinsToCompare,
  savedPins,
  isActiveScenePinned,
  onSaveCurrentPin,
  onSelectPin,
  onZoomToPin,
  onAddPinToCompare,
  onRemovePin,
  onRenamePin,
  onClearPins,
  onCopyShareLink,
}) => {
  const [pinSavedFlash, setPinSavedFlash] = useState(false);
  const [shareCopiedFlash, setShareCopiedFlash] = useState(false);
  const [locationQuery, setLocationQuery] = useState('');
  const [locationResults, setLocationResults] = useState<GeocodeResult[]>([]);
  const [locationSearching, setLocationSearching] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [showMonthFilter, setShowMonthFilter] = useState(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [expandedSceneIds, setExpandedSceneIds] = useState<Record<string, boolean>>({});

  const runLocationSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = locationQuery.trim();
    if (!q) {
      setLocationResults([]);
      setLocationError(null);
      return;
    }
    setLocationSearching(true);
    setLocationError(null);
    try {
      const hits = await geocodePlace(q);
      setLocationResults(hits);
      if (hits.length === 0) {
        setLocationError('No matching place or coordinates found.');
      } else if (hits.length === 1 && q.match(/^\s*-?\d+(?:\.\d+)?\s*[,\s]\s*-?\d+(?:\.\d+)?\s*$/)) {
        onJumpToLocation(hits[0]);
        setLocationResults([]);
      }
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : 'Location lookup failed');
    } finally {
      setLocationSearching(false);
    }
  };

  const applyQuickDatePreset = (id: '30d' | '90d' | '1y' | '2022-23' | 'all') => {
    const today = new Date();
    const endIso = today.toISOString().slice(0, 10);
    if (id === 'all') {
      onChangeFilters({
        ...filters,
        startDate: '2013-01-01',
        endDate: '2026-12-31',
      });
      return;
    }
    if (id === '2022-23') {
      onChangeFilters({
        ...filters,
        startDate: '2022-01-01',
        endDate: '2023-12-31',
      });
      return;
    }
    const days = id === '30d' ? 30 : id === '90d' ? 90 : 365;
    const start = new Date(today.getTime() - days * 86_400_000)
      .toISOString()
      .slice(0, 10);
    onChangeFilters({
      ...filters,
      startDate: start,
      endDate: endIso,
    });
  };

  const sortedResults = useMemo(() => {
    if (filters.sortBy === 'nearest') return results;
    return [...results].sort((a, b) => {
      if (filters.sortBy === 'newest') {
        return b.properties.datetime.localeCompare(a.properties.datetime);
      }
      if (filters.sortBy === 'oldest') {
        return a.properties.datetime.localeCompare(b.properties.datetime);
      }
      if (filters.sortBy === 'darkest') {
        const sa = a.properties['view:sun_elevation'] ?? 90;
        const sb = b.properties['view:sun_elevation'] ?? 90;
        if (Math.abs(sa - sb) > 1e-4) return sa - sb;
        return b.properties.datetime.localeCompare(a.properties.datetime);
      }
      const ca = a.properties['eo:cloud_cover'] ?? 101;
      const cb = b.properties['eo:cloud_cover'] ?? 101;
      if (Math.abs(ca - cb) > 1e-4) return ca - cb;
      return b.properties.datetime.localeCompare(a.properties.datetime);
    });
  }, [results, filters.sortBy]);

  const selectedTheme =
    NIGHTTIME_THEMES.find((t) => t.id === selectedThemeId) ?? NIGHTTIME_THEMES[0];

  const visibleHighlights =
    selectedThemeId === 'all-nighttime'
      ? HIGHLIGHT_PINS
      : HIGHLIGHT_PINS.filter((h) => h.themeId === selectedThemeId);

  const presetMeta = VISUALIZATION_PRESETS[preset];
  const sliderBounds: [number, number] =
    preset === 'thermal-b10' || preset === 'thermal-b11'
      ? [-40, 110]
      : preset === 'split-window'
        ? [-10, 15]
        : preset === 'custom-math' && customMath.mode === 'index'
          ? [-1, 1]
          : [0, 65535];
  const sliderStep =
    preset === 'thermal-b10' || preset === 'thermal-b11'
      ? 1
      : preset === 'split-window'
        ? 0.2
        : preset === 'custom-math' && customMath.mode === 'index'
          ? 0.05
          : 250;

  if (collapsed) {
    if (isMobile) {
      return (
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Open Sidebar"
          title="Open Sidebar"
          className="fixed top-2.5 left-2.5 z-30 h-10 px-2.5 rounded-lg bg-[#0b101d]/95 border border-slate-700/90 text-emerald-400 shadow-xl backdrop-blur flex items-center gap-1.5 cursor-pointer"
        >
          <span className="relative flex items-center">
            <Flame className="w-4 h-4 text-amber-400" />
            {loadingStatus ? (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400 animate-ping" />
            ) : swipeEnabled ? (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-400" />
            ) : null}
          </span>
          <PanelLeftOpen className="w-4 h-4" />
        </button>
      );
    }

    return (
      <div className="absolute top-2.5 left-2.5 z-25 flex flex-col gap-1 bg-[#0b101d]/95 border border-slate-700/80 rounded-lg p-1 shadow-xl backdrop-blur">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Open Sidebar"
          className="p-2 rounded-md hover:bg-slate-800 text-emerald-400 transition cursor-pointer"
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>
        {(
          [
            { id: 'search', label: 'Search', icon: Search },
            { id: 'visualize', label: 'Visualise', icon: Layers },
            { id: 'compare', label: 'Compare', icon: ArrowLeftRight },
            { id: 'pins', label: 'Pins', icon: Bookmark },
          ] as { id: SidebarTabId; label: string; icon: React.ElementType }[]
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              onToggleCollapse();
              onChangeTab(id);
            }}
            title={label}
            className={`p-2 rounded-md transition cursor-pointer ${
              activeTab === id
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
            }`}
          >
            <Icon className="w-4 h-4" />
          </button>
        ))}
      </div>
    );
  }

  const sidebarBody = (
    <aside
      className={
        isMobile
          ? 'fixed inset-y-0 left-0 z-40 w-[min(92vw,380px)] h-dvh bg-[#0e141f] border-r border-slate-800 flex flex-col select-none shadow-2xl'
          : 'w-[380px] shrink-0 h-full bg-[#0e141f] border-r border-slate-800 flex flex-col z-20 select-none'
      }
    >
      {/* Compact Copernicus EO Browser Left-Sidebar Brand Header */}
      <div className="px-3 py-2.5 bg-[#0a0f18] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-emerald-500/20 via-amber-500/20 to-orange-600/25 border border-emerald-500/40 flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4 text-amber-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold tracking-tight text-white">
                NIGHTSIGHT
              </span>
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              Landsat Nighttime Scene Browser
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {loadingStatus && (
            <div
              title={loadingStatus}
              className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono max-w-[130px]"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping shrink-0" />
              <span className="truncate">{loadingStatus}</span>
            </div>
          )}
          {isMobile ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Back to Map"
              className="px-2.5 py-1.5 rounded-md bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-1 hover:bg-emerald-600/30 transition cursor-pointer"
            >
              <span>Map</span>
              <PanelLeftClose className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              className="p-1.5 rounded-md hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Primary EO Browser 4-Tab Bar: Search | Visualize | Compare | Pins */}
      <div className="grid grid-cols-4 bg-[#0b1019] border-b border-slate-800 text-[11px] font-semibold shrink-0">
        {(
          [
            { id: 'search', label: 'Search', icon: Search },
            { id: 'visualize', label: 'Visualise', icon: Layers },
            {
              id: 'compare',
              label: 'Compare',
              icon: ArrowLeftRight,
              badge: compareQueue.length,
            },
            {
              id: 'pins',
              label: 'Pins',
              icon: Bookmark,
              badge: savedPins.length,
            },
          ] as {
            id: SidebarTabId;
            label: string;
            icon: React.ElementType;
            badge?: number;
          }[]
        ).map(({ id, label, icon: Icon, badge }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              className={`py-2.5 px-1.5 flex items-center justify-center gap-1.5 border-b-2 transition cursor-pointer ${
                active
                  ? 'border-emerald-400 text-emerald-300 bg-[#131b29]'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/50'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
              {badge !== undefined && badge > 0 && (
                <span
                  className={`text-[9px] font-mono px-1 rounded-full ${
                    active
                      ? 'bg-emerald-500/25 text-emerald-200'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {renderError && (
        <div className="mx-3 mt-2.5 p-2 rounded-md bg-rose-950/70 border border-rose-500/40 text-rose-200 text-[11px] flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
          <span className="leading-snug">{renderError}</span>
        </div>
      )}

      {/* ==================== TAB BODY ==================== */}
      <div className="flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
        {/* ==================== 1. SEARCH TAB ==================== */}
        {activeTab === 'search' && (
          <div className="p-3 space-y-3">
            {displayingResults ? (
              /* Copernicus Results.jsx view */
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                  <button
                    type="button"
                    onClick={() => onChangeDisplayingResults(false)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-medium text-emerald-300 transition cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to search</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSearchMapView}
                    disabled={searching}
                    title="Re-query USGS STAC for current map viewport"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600/90 hover:bg-emerald-500 disabled:opacity-50 text-[11px] font-semibold text-white transition cursor-pointer"
                  >
                    <Search className="w-3 h-3" />
                    <span>{searching ? 'Searching…' : 'Search Map'}</span>
                  </button>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {sortedResults.length}
                    {totalMatched !== null && totalMatched > sortedResults.length
                      ? ` / ${totalMatched}`
                      : ''}
                  </span>
                </div>

                {/* Copernicus-style Active Filter Chips + Sort Selector */}
                <div className="flex items-center justify-between gap-2 pb-1 text-[10px]">
                  <div className="flex flex-wrap items-center gap-1 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-amber-300 font-mono">
                      {filters.orbitMode === 'night-only'
                        ? `<${filters.maxSunElevation}°`
                        : filters.orbitMode === 'day-only'
                          ? 'Day >15°'
                          : filters.orbitMode === 'twilight-and-night'
                            ? 'Night+Twil'
                            : 'All Passes'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300 font-mono truncate max-w-[125px]">
                      {filters.startDate.slice(0, 7)}..{filters.endDate.slice(0, 7)}
                    </span>
                    {filters.orbitMode !== 'night-only' &&
                      filters.maxCloudCover < 100 && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-sky-300 font-mono">
                          ☁≤{filters.maxCloudCover}%
                        </span>
                      )}
                    {filters.selectedMonths.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-emerald-300 font-mono">
                        {filters.selectedMonths.length}mo
                      </span>
                    )}
                    {aoiBbox && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-950/60 border border-cyan-500/40 text-cyan-300 font-mono">
                        AOI
                      </span>
                    )}
                  </div>

                  <select
                    aria-label="Sort results"
                    value={filters.sortBy}
                    onChange={(e) =>
                      onChangeFilters({
                        ...filters,
                        sortBy: e.target.value as SearchSortBy,
                      })
                    }
                    className="shrink-0 bg-slate-950 border border-slate-700/80 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-200 focus:outline-none focus:border-emerald-400 cursor-pointer"
                  >
                    <option value="nearest">Sort: Nearest</option>
                    <option value="newest">Sort: Newest</option>
                    <option value="oldest">Sort: Oldest</option>
                    <option value="darkest">Sort: Darkest Sun</option>
                    <option value="clearest">Sort: Clearest</option>
                  </select>
                </div>

                {searchError && (
                  <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{searchError}</span>
                  </div>
                )}

                {searching ? (
                  <div className="p-5 rounded-lg bg-slate-900/60 border border-emerald-500/30 text-center space-y-2">
                    <p className="text-xs font-medium text-emerald-300">
                      Searching live USGS STAC for current map area…
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Querying Landsat 8/9 Collection 2 passes across viewport bounds.
                    </p>
                  </div>
                ) : sortedResults.length === 0 ? (
                  <div className="p-5 rounded-lg bg-slate-900/60 border border-slate-800 text-center space-y-2.5">
                    <p className="text-xs text-slate-300">
                      No scenes matched your current viewport &amp; filters.
                    </p>
                    <div className="flex flex-col gap-1.5 items-center">
                      {filters.orbitMode !== 'all' && (
                        <button
                          type="button"
                          onClick={onSearchAllPassesMapView}
                          className="w-full py-1.5 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition cursor-pointer"
                        >
                          Search All Passes (Day + Night) Here
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onChangeDisplayingResults(false)}
                        className="text-xs text-emerald-400 hover:underline cursor-pointer"
                      >
                        Adjust Search Filters
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sortedResults.map((item) => {
                      const isActive = activeScene?.id === item.id;
                      const isCompare = compareScene?.id === item.id;
                      const sun = item.properties['view:sun_elevation'] ?? 0;
                      const isNight = sun < 0;
                      const dt = item.properties.datetime;
                      const dateStr = dt.slice(0, 10);
                      const timeStr = dt.slice(11, 16) + ' UTC';
                      const satShort =
                        item.properties.platform === 'LANDSAT_9' ? 'L9' : 'L8';
                      const pathRow = `${item.properties['landsat:wrs_path']}/${item.properties['landsat:wrs_row']}`;
                      const cc = item.properties['eo:cloud_cover'];
                      const hasCloud = cc !== undefined && cc >= 0;
                      const isExpanded = Boolean(expandedSceneIds[item.id]);
                      const thumbUrl =
                        renderedThumbs[item.id] ?? getBrowseThumbnailProxyUrl(item);

                      return (
                        <div
                          key={item.id}
                          onClick={() => onSelectScene(item)}
                          onMouseEnter={() => onHoverScene(item.id)}
                          onMouseLeave={() => onHoverScene(null)}
                          className={`rounded-lg border p-2.5 transition cursor-pointer ${
                            isActive
                              ? 'bg-emerald-950/35 border-emerald-500/60'
                              : 'bg-[#121925]/90 border-slate-800 hover:border-cyan-500/50'
                          }`}
                        >
                          <div className="flex gap-2.5">
                            <div className="w-16 h-16 shrink-0 rounded-md bg-slate-950 border border-slate-800 overflow-hidden flex items-center justify-center relative">
                              {thumbUrl ? (
                                <>
                                  <img
                                    src={thumbUrl}
                                    alt={item.id}
                                    loading="lazy"
                                    className="w-full h-full object-cover opacity-80"
                                  />
                                  {isNight && (
                                    <span className="absolute bottom-0.5 right-0.5 text-[8px] font-mono px-1 rounded bg-slate-950/90 text-amber-300 border border-amber-500/30">
                                      TIRS
                                    </span>
                                  )}
                                </>
                              ) : (
                                <Moon className="w-5 h-5 text-slate-600" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-semibold text-white">
                                  {dateStr}{' '}
                                  <span className="text-slate-400 font-mono text-[10px]">
                                    {timeStr}
                                  </span>
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                                    {satShort}
                                  </span>
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                    {item.properties['landsat:collection_category'] ??
                                      'T2'}
                                  </span>
                                </div>
                              </div>

                              <div className="font-mono text-[10px] text-slate-400 truncate">
                                {item.id}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                <span
                                  className={`px-1.5 py-0.5 rounded font-mono flex items-center gap-1 ${
                                    isNight
                                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                      : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                                  }`}
                                >
                                  {isNight ? 'Night' : 'Day'} {sun.toFixed(1)}°
                                </span>
                                <span className="text-slate-400 font-mono">
                                  WRS {pathRow}
                                </span>
                                {hasCloud && (
                                  <span className="text-sky-300 font-mono flex items-center gap-0.5">
                                    <Cloud className="w-2.5 h-2.5" />
                                    {cc.toFixed(0)}%
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {isExpanded && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="mt-2 pt-2 border-t border-slate-800/70 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-mono text-slate-300"
                            >
                              <div>
                                <span className="text-slate-500">UTC:</span>{' '}
                                {dt.slice(0, 19).replace('T', ' ')}
                              </div>
                              <div>
                                <span className="text-slate-500">Sun Az:</span>{' '}
                                {(item.properties['view:sun_azimuth'] ?? 0).toFixed(1)}°
                              </div>
                              <div>
                                <span className="text-slate-500">Product:</span>{' '}
                                {item.properties['landsat:correction'] ?? 'L1'} (
                                {item.properties['landsat:collection_category'] ?? 'T2'})
                              </div>
                              <div>
                                <span className="text-slate-500">Cloud:</span>{' '}
                                {hasCloud
                                  ? `${cc.toFixed(1)}%`
                                  : 'Omitted (Night L1GT)'}
                              </div>
                              <div>
                                <span className="text-slate-500">EPSG:</span>{' '}
                                {item.properties['proj:epsg']}
                              </div>
                              <div>
                                <span className="text-slate-500">Path/Row:</span>{' '}
                                {pathRow}
                              </div>
                            </div>
                          )}

                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-1.5 mt-2 pt-2 border-t border-slate-800/70"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectScene(item)}
                              className={`flex-1 py-1 px-2 rounded text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer ${
                                isActive
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-200'
                              }`}
                            >
                              <Eye className="w-3 h-3" />
                              <span>{isActive ? 'Visualising' : 'Visualise'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddSceneToCompare(item)}
                              title="Add to Compare"
                              className={`py-1 px-2 rounded text-[11px] font-medium flex items-center gap-1 border transition cursor-pointer ${
                                isCompare
                                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                                  : 'bg-slate-900 border-slate-700 hover:border-emerald-400 text-slate-300'
                              }`}
                            >
                              <ArrowLeftRight className="w-3 h-3" />
                              <span>Compare</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSceneIds((prev) => ({
                                  ...prev,
                                  [item.id]: !prev[item.id],
                                }))
                              }
                              title="Product metadata"
                              className={`p-1.5 rounded border transition cursor-pointer ${
                                isExpanded
                                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                                  : 'bg-slate-900 border-slate-700 hover:border-slate-500 text-slate-300'
                              }`}
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onZoomToScene(item)}
                              title="Zoom to Scene"
                              className="p-1.5 rounded bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-300 transition cursor-pointer"
                            >
                              <Maximize2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {totalMatched !== null &&
                      sortedResults.length < totalMatched &&
                      filters.limit < 120 && (
                        <button
                          type="button"
                          onClick={onLoadMoreResults}
                          disabled={searching}
                          className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-xs font-medium text-emerald-300 transition cursor-pointer"
                        >
                          Load more scenes ({sortedResults.length} of {totalMatched})
                        </button>
                      )}
                  </div>
                )}
              </div>
            ) : (
              /* Copernicus SearchPanel.jsx: Theme Select + Search | Highlights sub-tabs */
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <label
                      htmlFor="nightsight-theme-select"
                      className="font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5"
                    >
                      <Globe2 className="w-3.5 h-3.5 text-emerald-400" />
                      Theme
                    </label>
                    {results.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onChangeDisplayingResults(true)}
                        className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
                      >
                        Results ({results.length}) →
                      </button>
                    )}
                  </div>
                  <select
                    id="nightsight-theme-select"
                    value={selectedThemeId}
                    onChange={(e) => {
                      const nextTheme = e.target.value as ThemeId;
                      onChangeThemeId(nextTheme);
                      if (nextTheme !== 'all-nighttime') {
                        onChangeSearchSubTab('highlights');
                      }
                    }}
                    className="w-full bg-[#121a28] border border-slate-700 rounded-md px-2.5 py-2 text-xs font-medium text-slate-100 focus:outline-none focus:border-emerald-400 cursor-pointer"
                  >
                    {NIGHTTIME_THEMES.map((th) => (
                      <option key={th.id} value={th.id}>
                        {th.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {selectedTheme.description}
                  </p>
                </div>

                {/* Search | Highlights Sub-Tabs (Copernicus SearchPanel.jsx) */}
                <div className="grid grid-cols-2 rounded-lg bg-[#090d15] p-1 border border-slate-800 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => onChangeSearchSubTab('highlights')}
                    className={`py-1.5 px-2 rounded-md flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      searchSubTab === 'highlights'
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Highlights ({visibleHighlights.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeSearchSubTab('search')}
                    className={`py-1.5 px-2 rounded-md flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      searchSubTab === 'search'
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Search</span>
                  </button>
                </div>

                {searchSubTab === 'highlights' ? (
                  /* Unified Highlight Cards (Copernicus Highlight.jsx) */
                  <div className="space-y-2">
                    {visibleHighlights.map((hl) => (
                      <HighlightPinCard
                        key={hl.id}
                        id={hl.id}
                        title={hl.title}
                        subtitle={hl.subtitle}
                        dateStr={hl.dateStr}
                        preset={hl.preset}
                        orbitMode={hl.orbitMode}
                        center={hl.center}
                        zoom={hl.zoom}
                        sceneId={hl.sceneId}
                        telemetry={hl.telemetry}
                        description={hl.description}
                        thumbnailUrl={hl.thumbnailUrl ?? renderedThumbs[hl.sceneId]}
                        active={
                          activeHighlightId === hl.id ||
                          activeScene?.id === hl.sceneId
                        }
                        isPinnedCompare={compareQueue.some(
                          (q) => q.scene?.id === hl.sceneId
                        )}
                        onSelect={() => onSelectHighlight(hl)}
                        onZoomTo={() => onZoomToHighlight(hl)}
                        onAddToCompare={() => onAddHighlightToCompare(hl)}
                      />
                    ))}
                  </div>
                ) : (
                  /* Copernicus-aligned Landsat STAC Search Form */
                  <div className="space-y-3">
                    {/* Location / Coordinates Jump Bar */}
                    <div className="rounded-lg bg-[#121925] border border-slate-800 p-2.5 space-y-2">
                      <form onSubmit={runLocationSearch} className="flex items-center gap-1.5">
                        <div className="relative flex-1 min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-emerald-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={locationQuery}
                            onChange={(e) => {
                              setLocationQuery(e.target.value);
                              if (!e.target.value.trim()) {
                                setLocationResults([]);
                                setLocationError(null);
                              }
                            }}
                            placeholder="Search place or lat, lon…"
                            className="w-full bg-slate-950 border border-slate-700/80 rounded pl-7 pr-6 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                          />
                          {locationQuery && (
                            <button
                              type="button"
                              onClick={() => {
                                setLocationQuery('');
                                setLocationResults([]);
                                setLocationError(null);
                              }}
                              aria-label="Clear location search"
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <button
                          type="submit"
                          disabled={locationSearching}
                          className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-[11px] font-semibold text-emerald-300 cursor-pointer"
                        >
                          {locationSearching ? '…' : 'Go'}
                        </button>
                      </form>

                      {locationError && (
                        <p className="text-[10.5px] text-rose-300">{locationError}</p>
                      )}

                      {locationResults.length > 0 && (
                        <div className="max-h-36 overflow-y-auto rounded border border-slate-800 bg-slate-950 divide-y divide-slate-800/80">
                          {locationResults.map((hit, idx) => (
                            <button
                              key={`${hit.lat}-${hit.lng}-${idx}`}
                              type="button"
                              onClick={() => {
                                onJumpToLocation(hit);
                                setLocationResults([]);
                              }}
                              className="w-full px-2 py-1.5 text-left text-[11px] text-slate-200 hover:bg-slate-900 flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <span className="truncate">{hit.displayName}</span>
                              <span className="text-[9.5px] font-mono text-slate-500 shrink-0">
                                {hit.lat.toFixed(2)}, {hit.lng.toFixed(2)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Search Area Status (Drawn AOI vs Current Map View) */}
                      <div className="flex items-center justify-between text-[10.5px] pt-0.5">
                        <span className="text-slate-400 flex items-center gap-1">
                          <Crop className="w-3 h-3 text-cyan-400" />
                          <span>
                            Area:{' '}
                            <strong className={aoiBbox ? 'text-cyan-300' : 'text-slate-200'}>
                              {aoiBbox ? 'Drawn AOI' : 'Current Map View'}
                            </strong>
                          </span>
                        </span>
                        {aoiBbox ? (
                          <button
                            type="button"
                            onClick={onClearAoi}
                            className="text-rose-300 hover:underline cursor-pointer"
                          >
                            Clear AOI
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={onToggleDrawAoi}
                            className={`cursor-pointer ${
                              drawingAoi
                                ? 'text-amber-300 font-semibold'
                                : 'text-cyan-400 hover:underline'
                            }`}
                          >
                            {drawingAoi ? 'Drag box on map…' : 'Draw AOI'}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Data Source & Orbit (Nighttime Justification) */}
                    <div className="rounded-lg bg-[#121925] border border-slate-800 p-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                          <Moon className="w-3.5 h-3.5" />
                          Data Source &amp; Orbit
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                          Landsat 8/9 C2 L1
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        {(['LANDSAT_9', 'LANDSAT_8'] as const).map((plat) => {
                          const checked = filters.platforms.includes(plat);
                          return (
                            <label
                              key={plat}
                              className="flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const next = e.target.checked
                                    ? [...filters.platforms, plat]
                                    : filters.platforms.filter(
                                        (p) => p !== plat
                                      );
                                  onChangeFilters({
                                    ...filters,
                                    platforms: next,
                                  });
                                }}
                                className="rounded border-slate-600 bg-slate-950 accent-emerald-400"
                              />
                              <span>
                                {plat === 'LANDSAT_9'
                                  ? 'Landsat 9 (TIRS-2)'
                                  : 'Landsat 8 (TIRS)'}
                              </span>
                            </label>
                          );
                        })}
                      </div>

                      <p className="text-[10px] text-slate-400 leading-snug">
                        Only open 30–100 m nighttime thermal &amp; SWIR archive (Sentinel-2 is day-only with no thermal bands).
                      </p>

                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            {
                              id: 'night-only',
                              label: 'Night Only (<0°)',
                              icon: Moon,
                            },
                            {
                              id: 'twilight-and-night',
                              label: 'Night + Twilight',
                              icon: Compass,
                            },
                            {
                              id: 'day-only',
                              label: 'Daytime (>15°)',
                              icon: Sun,
                            },
                            { id: 'all', label: 'All Passes', icon: Eye },
                          ] as {
                            id: OrbitMode;
                            label: string;
                            icon: React.ElementType;
                          }[]
                        ).map(({ id, label, icon: Icon }) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() =>
                              onChangeFilters({ ...filters, orbitMode: id })
                            }
                            className={`flex items-center gap-1.5 px-2.5 py-2 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                              filters.orbitMode === id
                                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-100'
                                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{label}</span>
                          </button>
                        ))}
                      </div>

                      {filters.orbitMode === 'night-only' && (
                        <div className="pt-1">
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-slate-400">
                              Max Sun Elevation
                            </span>
                            <span className="font-mono text-amber-300">
                              {filters.maxSunElevation}°
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-70}
                            max={0}
                            step={5}
                            value={filters.maxSunElevation}
                            onChange={(e) =>
                              onChangeFilters({
                                ...filters,
                                maxSunElevation: Number(e.target.value),
                              })
                            }
                            className="w-full accent-amber-400 cursor-pointer"
                          />
                        </div>
                      )}
                    </div>

                    {/* Max Cloud Cover Card */}
                    <div className="rounded-lg bg-[#121925] border border-slate-800 p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                          <Cloud className="w-3.5 h-3.5 text-sky-400" />
                          Max Cloud Cover
                        </span>
                        <span className="font-mono text-sky-300">
                          {filters.orbitMode === 'night-only'
                            ? 'N/A'
                            : `${filters.maxCloudCover}%`}
                        </span>
                      </div>

                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        disabled={filters.orbitMode === 'night-only'}
                        value={filters.maxCloudCover}
                        onChange={(e) =>
                          onChangeFilters({
                            ...filters,
                            maxCloudCover: Number(e.target.value),
                          })
                        }
                        className="w-full accent-sky-400 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      />

                      <p className="text-[10px] text-slate-400 leading-snug">
                        {filters.orbitMode === 'night-only'
                          ? 'N/A for Night Only — USGS omits eo:cloud_cover on nocturnal L1GT scenes (Fmask requires daylight).'
                          : filters.orbitMode === 'day-only'
                            ? 'Filters daytime optical passes by scene cloud percentage.'
                            : 'Applies to daytime passes; unannotated nocturnal scenes remain visible.'}
                      </p>
                    </div>

                    {/* Time Range + Quick Presets + Monthly Filter */}
                    <div className="rounded-lg bg-[#121925] border border-slate-800 p-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                          Time Range
                        </span>
                        <div className="flex items-center gap-1">
                          {(
                            [
                              { id: '30d', label: '30D' },
                              { id: '90d', label: '90D' },
                              { id: '1y', label: '1Y' },
                              { id: '2022-23', label: '22–23' },
                              { id: 'all', label: 'All' },
                            ] as const
                          ).map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => applyQuickDatePreset(p.id)}
                              className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[9.5px] font-mono text-slate-300 hover:text-emerald-300 cursor-pointer"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">
                            From
                          </label>
                          <input
                            type="date"
                            value={filters.startDate}
                            onChange={(e) =>
                              onChangeFilters({
                                ...filters,
                                startDate: e.target.value,
                              })
                            }
                            className="w-full bg-slate-950 border border-slate-700/80 rounded px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-emerald-400"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">
                            To
                          </label>
                          <input
                            type="date"
                            value={filters.endDate}
                            onChange={(e) =>
                              onChangeFilters({
                                ...filters,
                                endDate: e.target.value,
                              })
                            }
                            className="w-full bg-slate-950 border border-slate-700/80 rounded px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-emerald-400"
                          />
                        </div>
                      </div>

                      <div className="pt-0.5 space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={showMonthFilter || filters.selectedMonths.length > 0}
                              onChange={(e) => {
                                setShowMonthFilter(e.target.checked);
                                if (!e.target.checked && filters.selectedMonths.length > 0) {
                                  onChangeFilters({ ...filters, selectedMonths: [] });
                                }
                              }}
                              className="rounded border-slate-600 bg-slate-950 accent-emerald-400"
                            />
                            <span>Filter by months</span>
                          </label>
                          {filters.selectedMonths.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                onChangeFilters({ ...filters, selectedMonths: [] })
                              }
                              className="text-[10px] text-emerald-400 hover:underline cursor-pointer"
                            >
                              Clear ({filters.selectedMonths.length})
                            </button>
                          )}
                        </div>

                        {(showMonthFilter || filters.selectedMonths.length > 0) && (
                          <div className="grid grid-cols-6 gap-1">
                            {MONTH_LABELS.map((mLabel, i) => {
                              const monthNum = i + 1;
                              const active = filters.selectedMonths.includes(monthNum);
                              return (
                                <button
                                  key={mLabel}
                                  type="button"
                                  onClick={() => {
                                    const next = active
                                      ? filters.selectedMonths.filter((m) => m !== monthNum)
                                      : [...filters.selectedMonths, monthNum].sort((a, b) => a - b);
                                    onChangeFilters({
                                      ...filters,
                                      selectedMonths: next,
                                    });
                                  }}
                                  className={`py-1 rounded text-[10px] font-mono border transition cursor-pointer ${
                                    active
                                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {mLabel}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Collapsible Advanced Filters (Collection Tier, WRS-2 Tile, Reset) */}
                    <div className="rounded-lg bg-[#121925] border border-slate-800">
                      <button
                        type="button"
                        onClick={() => setShowAdvancedFilters((v) => !v)}
                        className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5">
                          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                          <span>Advanced Filters (Tier &amp; WRS-2)</span>
                        </span>
                        {showAdvancedFilters ? (
                          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </button>

                      {showAdvancedFilters && (
                        <div className="px-3 pb-3 pt-1 border-t border-slate-800/80 space-y-2.5">
                          <div>
                            <div className="text-[10px] text-slate-400 mb-1">
                              Collection Tier
                            </div>
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { id: 'all', label: 'All Tiers' },
                                  { id: 'T1', label: 'Tier 1' },
                                  { id: 'T2', label: 'Tier 2 (Night)' },
                                ] as {
                                  id: CollectionTierFilter;
                                  label: string;
                                }[]
                              ).map((t) => (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() =>
                                    onChangeFilters({
                                      ...filters,
                                      collectionCategory: t.id,
                                    })
                                  }
                                  className={`py-1 px-1.5 rounded text-[10px] font-medium border transition cursor-pointer ${
                                    filters.collectionCategory === t.id
                                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {t.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-400 mb-1">
                                WRS-2 Path (opt.)
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. 038"
                                value={filters.wrsPath}
                                onChange={(e) =>
                                  onChangeFilters({
                                    ...filters,
                                    wrsPath: e.target.value,
                                  })
                                }
                                className="w-full bg-slate-950 border border-slate-700/80 rounded px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-emerald-400"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-400 mb-1">
                                WRS-2 Row (opt.)
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. 220"
                                value={filters.wrsRow}
                                onChange={(e) =>
                                  onChangeFilters({
                                    ...filters,
                                    wrsRow: e.target.value,
                                  })
                                }
                                className="w-full bg-slate-950 border border-slate-700/80 rounded px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-emerald-400"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-0.5">
                            <span className="text-[10px] text-slate-500">
                              Landsat WRS-2 equivalent of MGRS tile ID
                            </span>
                            <button
                              type="button"
                              onClick={onResetFilters}
                              className="text-[10.5px] text-rose-300 hover:underline cursor-pointer"
                            >
                              Reset all filters
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={onSearchMapView}
                      disabled={searching}
                      className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition cursor-pointer"
                    >
                      <Search className="w-4 h-4" />
                      <span>
                        {searching
                          ? 'Searching USGS STAC…'
                          : aoiBbox
                            ? 'Search Drawn AOI'
                            : 'Search Current Map View'}
                      </span>
                    </button>

                    {searchError && (
                      <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                        <span>{searchError}</span>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ==================== 2. VISUALIZE TAB ==================== */}
        {activeTab === 'visualize' && (
          <div className="p-3 space-y-3">
            {!activeScene ? (
              <div className="p-5 rounded-lg bg-slate-900/60 border border-slate-800 text-center space-y-2.5">
                <p className="text-xs text-slate-300">
                  No Landsat scene is active yet. Select a Highlight or run a STAC Search first.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onChangeTab('search');
                    onChangeDisplayingResults(false);
                  }}
                  className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Browse Highlights &amp; Search
                </button>
              </div>
            ) : (
              <>
                {/* Copernicus VisualizationTimeSelect Date Stepper */}
                <div className="rounded-lg bg-[#121925] border border-slate-800 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span className="font-mono truncate">{activeScene.id}</span>
                    <span className="shrink-0 font-mono text-amber-300">
                      {(activeScene.properties['view:sun_elevation'] ?? 0) < 0
                        ? 'Night'
                        : 'Day'}{' '}
                      {(activeScene.properties['view:sun_elevation'] ?? 0).toFixed(1)}°
                    </span>
                  </div>

                  {/* Copernicus Date: Single / Mosaic Switch + Pass Stepper */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Date Mode
                    </span>
                    <div className="grid grid-cols-2 rounded-md bg-slate-950 p-0.5 border border-slate-800 text-[10.5px] font-semibold w-44">
                      <button
                        type="button"
                        onClick={() => onChangeDateMode('SINGLE')}
                        className={`py-1 rounded transition cursor-pointer ${
                          dateMode === 'SINGLE'
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        Single
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeDateMode('MOSAIC')}
                        className={`py-1 rounded transition cursor-pointer ${
                          dateMode === 'MOSAIC'
                            ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        Mosaic
                      </button>
                    </div>
                  </div>

                  {dateMode === 'SINGLE' ? (
                    <div className="flex items-center justify-between gap-1 bg-slate-950/90 border border-slate-800 rounded-md p-1">
                      <button
                        type="button"
                        disabled={!canStepPrev}
                        onClick={() => onStepSceneDate(-1)}
                        title="Previous acquisition date"
                        className="p-1.5 rounded hover:bg-slate-800 disabled:opacity-35 text-slate-200 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <div className="text-center">
                        <div className="text-xs font-mono font-semibold text-white">
                          {activeScene.properties.datetime.slice(0, 10)}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {activeScene.properties.datetime.slice(11, 16)} UTC • WRS{' '}
                          {activeScene.properties['landsat:wrs_path']}/
                          {activeScene.properties['landsat:wrs_row']}
                          {timelinePosition && timelinePosition.total > 1
                            ? ` • ${timelinePosition.current}/${timelinePosition.total} passes`
                            : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!canStepNext}
                        onClick={() => onStepSceneDate(1)}
                        title="Next acquisition date"
                        className="p-1.5 rounded hover:bg-slate-800 disabled:opacity-35 text-slate-200 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2 bg-slate-950/90 border border-cyan-500/30 rounded-md p-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="text-[10px] text-slate-400 space-y-0.5">
                          <span>From</span>
                          <input
                            type="date"
                            value={mosaicFromDate}
                            onChange={(e) =>
                              e.target.value &&
                              onChangeMosaicDates(e.target.value, mosaicToDate)
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[10.5px] font-mono text-slate-100 focus:outline-none focus:border-cyan-400"
                          />
                        </label>
                        <label className="text-[10px] text-slate-400 space-y-0.5">
                          <span>To</span>
                          <input
                            type="date"
                            value={mosaicToDate}
                            onChange={(e) =>
                              e.target.value &&
                              onChangeMosaicDates(mosaicFromDate, e.target.value)
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[10.5px] font-mono text-slate-100 focus:outline-none focus:border-cyan-400"
                          />
                        </label>
                      </div>

                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="text-cyan-300 font-medium truncate">
                          {primaryMosaicLoading
                            ? 'Compositing passes…'
                            : `Mosaic: ${Math.max(1, primaryMosaicTiles.length)} ${
                                Math.max(1, primaryMosaicTiles.length) === 1 ? 'pass' : 'passes'
                              }`}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {[7, 16, 30].map((span) => {
                            const anchorMs = Date.parse(
                              `${activeScene.properties.datetime.slice(0, 10)}T00:00:00Z`
                            );
                            const fromStr = Number.isFinite(anchorMs)
                              ? new Date(anchorMs - span * 86_400_000)
                                  .toISOString()
                                  .slice(0, 10)
                              : mosaicFromDate;
                            const toStr = Number.isFinite(anchorMs)
                              ? new Date(anchorMs + span * 86_400_000)
                                  .toISOString()
                                  .slice(0, 10)
                              : mosaicToDate;
                            const activeSpan =
                              mosaicFromDate === fromStr && mosaicToDate === toStr;
                            return (
                              <button
                                key={span}
                                type="button"
                                onClick={() => onChangeMosaicDates(fromStr, toStr)}
                                className={`px-1.5 py-0.5 rounded font-mono border transition cursor-pointer ${
                                  activeSpan
                                    ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                ±{span}d
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {primaryMosaicTiles.length > 0 && (
                        <div className="space-y-0.5 max-h-20 overflow-y-auto pt-0.5 border-t border-slate-800/80">
                          {primaryMosaicTiles.map((tile, idx) => (
                            <div
                              key={tile.scene.id}
                              className="flex items-center justify-between text-[9.5px] font-mono text-slate-300"
                            >
                              <span className="truncate">
                                <span className="text-cyan-400">#{idx + 1}</span> WRS{' '}
                                {tile.scene.properties['landsat:wrs_path']}/
                                {tile.scene.properties['landsat:wrs_row']}
                              </span>
                              <span className="text-slate-400 shrink-0">
                                {tile.scene.properties.datetime.slice(0, 10)} •{' '}
                                {tile.scene.properties.platform === 'LANDSAT_9' ? 'L9' : 'L8'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Copernicus VisualizationPanelHeaderActions 6-icon Toolbar */}
                  <div className="grid grid-cols-6 gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSaveCurrentPin();
                        setPinSavedFlash(true);
                        setTimeout(() => setPinSavedFlash(false), 1200);
                      }}
                      title="Add to Pins"
                      className={`py-1.5 rounded-md border flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer ${
                        pinSavedFlash || isActiveScenePinned
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                          : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 text-slate-300'
                      }`}
                    >
                      {pinSavedFlash || isActiveScenePinned ? (
                        <BookmarkCheck className="w-3.5 h-3.5" />
                      ) : (
                        <BookmarkPlus className="w-3.5 h-3.5" />
                      )}
                      <span>{pinSavedFlash ? 'Pinned' : 'Pin'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleShowEffects()}
                      title={
                        showEffects
                          ? 'Show Spectral Layers'
                          : 'Show Calibration & Effects'
                      }
                      className={`py-1.5 rounded-md border flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer ${
                        showEffects
                          ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                          : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 text-slate-300'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>{showEffects ? 'Layers' : 'Effects'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={onAddActiveSceneToCompare}
                      title="Add to Compare"
                      className="py-1.5 rounded-md border bg-slate-900/80 border-slate-800 hover:border-amber-500/50 text-slate-300 hover:text-amber-200 flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>Compare</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onZoomToScene(activeScene)}
                      title="Zoom to tile"
                      className="py-1.5 rounded-md border bg-slate-900/80 border-slate-800 hover:border-slate-600 text-slate-300 flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>Zoom</span>
                    </button>

                    <button
                      type="button"
                      onClick={onToggleImageryLayer}
                      title={showImageryLayer ? 'Hide layer' : 'Show layer'}
                      className={`py-1.5 rounded-md border flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer ${
                        !showImageryLayer
                          ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                          : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 text-slate-300'
                      }`}
                    >
                      {showImageryLayer ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" />
                      )}
                      <span>{showImageryLayer ? 'Hide' : 'Hidden'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        void Promise.resolve(onCopyShareLink()).then(() => {
                          setShareCopiedFlash(true);
                          setTimeout(() => setShareCopiedFlash(false), 1400);
                        });
                      }}
                      title="Copy permalink to this scene & layer"
                      className={`py-1.5 rounded-md border flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer ${
                        shareCopiedFlash
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                          : 'bg-slate-900/80 border-slate-800 hover:border-emerald-500/40 text-slate-300 hover:text-emerald-200'
                      }`}
                    >
                      {shareCopiedFlash ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5" />
                      )}
                      <span>{shareCopiedFlash ? 'Copied' : 'Share'}</span>
                    </button>
                  </div>
                </div>

                {showEffects ? (
                  /* Effects & Calibration View */
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => onToggleShowEffects(false)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300 hover:text-emerald-200 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back to Layers</span>
                      </button>
                      <span className="text-[11px] font-mono text-slate-400">
                        {presetMeta.shortLabel}
                      </span>
                    </div>

                    {(presetMeta.isSingleBand ||
                      (preset === 'custom-math' &&
                        customMath.mode === 'index')) && (
                      <div className="rounded-lg bg-[#121925] border border-slate-800 p-3 space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Scientific Colourmap
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(Object.keys(COLORMAP_LABELS) as ColormapName[]).map(
                            (cm) => (
                              <button
                                key={cm}
                                type="button"
                                onClick={() => onChangeColormap(cm)}
                                className={`p-1.5 rounded-md border text-left transition cursor-pointer ${
                                  colormap === cm
                                    ? 'border-emerald-400 bg-slate-800/90'
                                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                                }`}
                              >
                                <div
                                  className="h-2.5 w-full rounded-sm mb-1"
                                  style={{ background: getColormapCssGradient(cm) }}
                                />
                                <div className="text-[10px] font-medium text-slate-200 truncate">
                                  {COLORMAP_LABELS[cm]}
                                </div>
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    )}

                    <div className="rounded-lg bg-[#121925] border border-slate-800 p-3 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Calibration &amp; Effects
                        </span>
                        <button
                          type="button"
                          onClick={onAutoStretch}
                          className="flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[10px] font-semibold transition cursor-pointer"
                        >
                          <Wand2 className="w-3 h-3" />
                          <span>Auto-Stretch</span>
                        </button>
                      </div>

                      <div className="space-y-2">
                        <div>
                          <div className="flex justify-between text-[11px] mb-0.5">
                            <span className="text-slate-400">
                              Min ({presetMeta.unit})
                            </span>
                            <span className="font-mono text-slate-200">
                              {minVal}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={sliderBounds[0]}
                            max={sliderBounds[1]}
                            step={sliderStep}
                            value={minVal}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              onChangeRange(
                                Math.min(v, maxVal - sliderStep),
                                maxVal
                              );
                            }}
                            className="w-full accent-emerald-400 cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[11px] mb-0.5">
                            <span className="text-slate-400">
                              Max ({presetMeta.unit})
                            </span>
                            <span className="font-mono text-slate-200">
                              {maxVal}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={sliderBounds[0]}
                            max={sliderBounds[1]}
                            step={sliderStep}
                            value={maxVal}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              onChangeRange(
                                minVal,
                                Math.max(v, minVal + sliderStep)
                              );
                            }}
                            className="w-full accent-amber-400 cursor-pointer"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-1">
                          <div>
                            <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                              <span>Gamma</span>
                              <span className="font-mono text-slate-200">
                                {gamma.toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.4}
                              max={2.4}
                              step={0.05}
                              value={gamma}
                              onChange={(e) =>
                                onChangeGamma(Number(e.target.value))
                              }
                              className="w-full accent-slate-300 cursor-pointer"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                              <span>Opacity</span>
                              <span className="font-mono text-slate-200">
                                {Math.round(opacity * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.1}
                              max={1.0}
                              step={0.05}
                              value={opacity}
                              onChange={(e) =>
                                onChangeOpacity(Number(e.target.value))
                              }
                              className="w-full accent-slate-300 cursor-pointer"
                            />
                          </div>
                        </div>

                        <div className="pt-1.5 border-t border-slate-800/80">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1.5">
                            <span>Upsampling (Resampling)</span>
                            <span className="font-mono text-emerald-300">
                              {upsampling === 'bicubic' ? 'Catmull-Rom 2×' : 'Nearest'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => onChangeUpsampling('bicubic')}
                              className={`py-1.5 px-2 rounded text-[11px] font-medium border transition cursor-pointer ${
                                upsampling === 'bicubic'
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                  : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Bicubic (Smooth 2×)
                            </button>
                            <button
                              type="button"
                              onClick={() => onChangeUpsampling('nearest')}
                              className={`py-1.5 px-2 rounded text-[11px] font-medium border transition cursor-pointer ${
                                upsampling === 'nearest'
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                  : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Nearest (Raw Grid)
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {(preset === 'thermal-b10' ||
                      preset === 'thermal-b11' ||
                      preset === 'swir-thermal-fusion') && (
                      <div className="rounded-lg bg-[#121925] border border-slate-800 p-3 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={thresholdMask.enabled}
                              onChange={(e) =>
                                onChangeThresholdMask({
                                  ...thresholdMask,
                                  enabled: e.target.checked,
                                })
                              }
                              className="rounded accent-cyan-400"
                            />
                            <Thermometer className="w-3.5 h-3.5 text-cyan-400" />
                            <span>Anomaly Threshold Mask</span>
                          </label>
                          <input
                            type="color"
                            value={thresholdMask.highlightColor}
                            onChange={(e) =>
                              onChangeThresholdMask({
                                ...thresholdMask,
                                highlightColor: e.target.value,
                              })
                            }
                            title="Mask Highlight Colour"
                            className="w-6 h-5 rounded cursor-pointer bg-transparent border-0"
                          />
                        </div>

                        {thresholdMask.enabled && (
                          <div className="space-y-1.5">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-slate-400">
                                Highlight Pixels &ge;
                              </span>
                              <span className="font-mono font-semibold text-cyan-300">
                                {thresholdMask.minTempC.toFixed(1)} °C (
                                {(thresholdMask.minTempC + 273.15).toFixed(0)} K)
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-20}
                              max={120}
                              step={0.5}
                              value={thresholdMask.minTempC}
                              onChange={(e) =>
                                onChangeThresholdMask({
                                  ...thresholdMask,
                                  minTempC: Number(e.target.value),
                                })
                              }
                              className="w-full accent-cyan-400 cursor-pointer"
                            />
                            {stats && (
                              <div className="text-[11px] bg-cyan-950/40 border border-cyan-500/30 rounded px-2 py-1 text-cyan-200 font-mono flex justify-between">
                                <span>Detected Anomaly:</span>
                                <span>
                                  {stats.anomalyCount.toLocaleString()} px (~
                                  {stats.anomalyAreaKm2.toFixed(2)} km²)
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="rounded-lg bg-[#121925] border border-slate-800 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          {aoiBbox ? 'AOI Histogram' : 'Scene Distribution'}
                        </span>
                        <div className="flex items-center gap-1">
                          {aoiBbox && (
                            <button
                              type="button"
                              onClick={onClearAoi}
                              className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] flex items-center gap-1 hover:bg-rose-500/30 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              <span>Clear AOI</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={onToggleDrawAoi}
                            className={`px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 border transition cursor-pointer ${
                              drawingAoi
                                ? 'bg-amber-500 text-slate-950 border-amber-400'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                          >
                            <Crop className="w-3 h-3" />
                            <span>
                              {drawingAoi ? 'Drag on Map…' : 'Draw AOI Box'}
                            </span>
                          </button>
                        </div>
                      </div>

                      <HistogramChart
                        stats={stats}
                        minVal={minVal}
                        maxVal={maxVal}
                        thresholdEnabled={thresholdMask.enabled}
                        thresholdTempC={thresholdMask.minTempC}
                      />
                    </div>
                  </div>
                ) : (
                  /* Layers List View (Copernicus VisualizationPanel.jsx Layer accordions) */
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold uppercase tracking-wider text-slate-400">
                        Layers
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleShowEffects(true)}
                        className="text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                      >
                        Effects &amp; Calibration →
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {PRESET_ORDER.map((id) => {
                        const meta = VISUALIZATION_PRESETS[id];
                        const selected = preset === id;
                        return (
                          <div
                            key={id}
                            className={`rounded-lg border transition ${
                              selected
                                ? 'bg-emerald-950/30 border-emerald-500/60'
                                : 'bg-[#121925] border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onChangePreset(id)}
                              className="w-full text-left px-3 py-2 flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-100 truncate">
                                  {meta.label}
                                </div>
                                <div className="text-[10px] font-mono text-slate-400">
                                  {meta.bands.join(' • ')}
                                </div>
                              </div>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950 text-slate-300 shrink-0">
                                {meta.unit}
                              </span>
                            </button>

                            {selected && (
                              <div className="px-3 pb-2.5 pt-1 border-t border-slate-800/70 space-y-2">
                                <p className="text-[11px] text-slate-300 leading-snug">
                                  {meta.description}
                                </p>

                                {id === 'custom-math' && (
                                  <div className="rounded bg-slate-950/80 border border-slate-800 p-2 space-y-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10.5px] font-semibold text-emerald-300">
                                        Custom Script Mode
                                      </span>
                                      <div className="flex rounded overflow-hidden border border-slate-700 text-[10px]">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onChangeCustomMath({
                                              ...customMath,
                                              mode: 'rgb',
                                            })
                                          }
                                          className={`px-2 py-0.5 cursor-pointer ${
                                            customMath.mode === 'rgb'
                                              ? 'bg-emerald-600 text-white'
                                              : 'bg-slate-900 text-slate-400'
                                          }`}
                                        >
                                          RGB
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onChangeCustomMath({
                                              ...customMath,
                                              mode: 'index',
                                            })
                                          }
                                          className={`px-2 py-0.5 cursor-pointer ${
                                            customMath.mode === 'index'
                                              ? 'bg-emerald-600 text-white'
                                              : 'bg-slate-900 text-slate-400'
                                          }`}
                                        >
                                          (A−B)/(A+B)
                                        </button>
                                      </div>
                                    </div>

                                    {customMath.mode === 'rgb' ? (
                                      <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                                        {(
                                          [
                                            { label: 'Red', key: 'rBand' },
                                            { label: 'Green', key: 'gBand' },
                                            { label: 'Blue', key: 'bBand' },
                                          ] as const
                                        ).map(({ label, key }) => (
                                          <div key={key}>
                                            <label className="block text-slate-400 mb-0.5">
                                              {label}
                                            </label>
                                            <select
                                              value={customMath[key]}
                                              onChange={(e) =>
                                                onChangeCustomMath({
                                                  ...customMath,
                                                  [key]: e.target
                                                    .value as BandKey,
                                                })
                                              }
                                              className="w-full bg-slate-900 border border-slate-700 rounded px-1 py-1 text-slate-200"
                                            >
                                              {BAND_OPTIONS.map((bk) => (
                                                <option key={bk} value={bk}>
                                                  {
                                                    BAND_METADATA[bk].name.split(
                                                      ' '
                                                    )[0]
                                                  }
                                                </option>
                                              ))}
                                            </select>
                                          </div>
                                        ))}
                                      </div>
                                    ) : (
                                      <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                                        <div>
                                          <label className="block text-slate-400 mb-0.5">
                                            Band A
                                          </label>
                                          <select
                                            value={customMath.indexA}
                                            onChange={(e) =>
                                              onChangeCustomMath({
                                                ...customMath,
                                                indexA: e.target
                                                  .value as BandKey,
                                              })
                                            }
                                            className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-slate-200"
                                          >
                                            {BAND_OPTIONS.map((bk) => (
                                              <option key={bk} value={bk}>
                                                {BAND_METADATA[bk].name}
                                              </option>
                                            ))}
                                          </select>
                                        </div>
                                        <div>
                                          <label className="block text-slate-400 mb-0.5">
                                            Band B
                                          </label>
                                          <select
                                            value={customMath.indexB}
                                            onChange={(e) =>
                                              onChangeCustomMath({
                                                ...customMath,
                                                indexB: e.target
                                                  .value as BandKey,
                                              })
                                            }
                                            className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-slate-200"
                                          >
                                            {BAND_OPTIONS.map((bk) => (
                                              <option key={bk} value={bk}>
                                                {BAND_METADATA[bk].name}
                                              </option>
                                            ))}
                                          </select>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}

                                <div className="flex items-center justify-between gap-2 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => onToggleShowEffects(true)}
                                    className="text-[11px] font-medium text-emerald-300 hover:text-emerald-200 flex items-center gap-1 cursor-pointer"
                                  >
                                    <SlidersHorizontal className="w-3 h-3" />
                                    <span>Adjust effects &amp; range</span>
                                  </button>
                                  <span className="text-[10px] font-mono text-slate-400">
                                    [{minVal} .. {maxVal}]
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ==================== 3. COMPARE TAB ==================== */}
        {activeTab === 'compare' && (
          <div className="p-3 space-y-3">
            {/* Copernicus ComparePanelHeaderActions */}
            <div className="rounded-lg bg-[#121925] border border-slate-800 p-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-300">
                  Compare mode:
                </span>
                <div className="grid grid-cols-2 rounded-md bg-slate-950 border border-slate-800 p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => onChangeCompareMode('split')}
                    className={`px-2.5 py-1 rounded transition cursor-pointer ${
                      compareMode === 'split'
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Split
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeCompareMode('opacity')}
                    className={`px-2.5 py-1 rounded transition cursor-pointer ${
                      compareMode === 'opacity'
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Opacity
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={onAddAllPinsToCompare}
                  disabled={savedPins.length === 0}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  Add all pins ({savedPins.length})
                </button>
                <button
                  type="button"
                  onClick={onClearCompareQueue}
                  disabled={compareQueue.length === 0 && !swipeEnabled}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-rose-950/60 disabled:opacity-40 border border-slate-700 hover:border-rose-500/40 text-slate-300 hover:text-rose-200 cursor-pointer"
                >
                  Remove all
                </button>
                <button
                  type="button"
                  onClick={onToggleSwipe}
                  className={`ml-auto px-2.5 py-1 rounded font-semibold cursor-pointer border ${
                    swipeEnabled
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                      : 'bg-emerald-600 border-emerald-500 text-white hover:bg-emerald-500'
                  }`}
                >
                  {swipeEnabled ? 'Comparing Live' : 'Enable Compare'}
                </button>
              </div>
            </div>

            {/* Quick Right-Side Source Helper (Esri Day / USGS Daytime / Dual Night) */}
            <div className="rounded-lg bg-[#121925] border border-slate-800 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-slate-400">
                  Comparison Source
                </span>
                {compareLoading && (
                  <span className="font-mono text-[10px] text-amber-300">
                    Streaming COG…
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => onChangeJuxtaposeMode('landsat-day-pass')}
                  className={`py-1.5 px-1.5 rounded border font-medium transition cursor-pointer ${
                    juxtaposeMode === 'landsat-day-pass' && swipeEnabled
                      ? 'bg-violet-500/20 border-violet-400/60 text-violet-200'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  Nearest Day L8/9
                </button>
                <button
                  type="button"
                  onClick={() => onChangeJuxtaposeMode('dual-night-spectral')}
                  className={`py-1.5 px-1.5 rounded border font-medium transition cursor-pointer ${
                    juxtaposeMode === 'dual-night-spectral' && swipeEnabled
                      ? 'bg-orange-500/20 border-orange-400/60 text-orange-200'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  Dual Spectral
                </button>
                <button
                  type="button"
                  onClick={onAddEsriDayToCompare}
                  className={`py-1.5 px-1.5 rounded border font-medium transition cursor-pointer ${
                    juxtaposeMode === 'esri-day-satellite' && swipeEnabled
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  Esri Day Sat
                </button>
              </div>

              {juxtaposeMode === 'landsat-day-pass' && (
                <div className="space-y-2 pt-1">
                  {/* Auto-Composite vs Single Scene mode switch */}
                  <div className="grid grid-cols-2 rounded-md bg-slate-950 border border-slate-800 p-0.5 text-[10.5px] font-medium">
                    <button
                      type="button"
                      onClick={() => onToggleAutoComposite(true)}
                      title="Automatically mosaic adjacent descending daytime WRS-2 tiles so the comparison covers the entire LHS nighttime swath"
                      className={`py-1 px-2 rounded transition cursor-pointer ${
                        autoCompositeDaytime
                          ? 'bg-violet-500/25 text-violet-200 border border-violet-400/50'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      Auto-Composite
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleAutoComposite(false)}
                      title="Use only a single daytime Landsat scene"
                      className={`py-1 px-2 rounded transition cursor-pointer ${
                        !autoCompositeDaytime
                          ? 'bg-violet-500/25 text-violet-200 border border-violet-400/50'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      Single Scene
                    </button>
                  </div>

                  {compareCompositeInfo && compareCompositeInfo.tiles.length > 0 && (
                    <div className="rounded-md bg-slate-950/90 border border-slate-800 p-2 space-y-1.5 text-[10px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-emerald-300">
                          Swath Overlap:{' '}
                          {autoCompositeDaytime
                            ? `${compareCompositeInfo.compositeCoveragePct}%`
                            : `${compareCompositeInfo.singleTileCoveragePct}%`}
                        </span>
                        <span className="font-mono text-slate-400">
                          {autoCompositeDaytime
                            ? `${compareCompositeInfo.tiles.length} WRS-2 tiles`
                            : '1 WRS-2 tile'}
                        </span>
                      </div>

                      {autoCompositeDaytime &&
                        compareCompositeInfo.tiles.length > 1 &&
                        compareCompositeInfo.compositeCoveragePct >
                          compareCompositeInfo.singleTileCoveragePct && (
                          <div className="text-[9.5px] text-violet-300/90 font-mono">
                            1 tile: {compareCompositeInfo.singleTileCoveragePct}% → Mosaic:{' '}
                            {compareCompositeInfo.compositeCoveragePct}% of LHS WRS{' '}
                            {compareCompositeInfo.lhsWrs} swath
                          </div>
                        )}

                      {autoCompositeDaytime && (
                        <div className="space-y-1 pt-0.5 border-t border-slate-800/80">
                          {[...compareCompositeInfo.tiles]
                            .sort((a, b) =>
                              a.properties.datetime.localeCompare(b.properties.datetime)
                            )
                            .map((tile, idx) => {
                            const wrs = `${tile.properties['landsat:wrs_path']}/${tile.properties['landsat:wrs_row']}`;
                            const dt = tile.properties.datetime.slice(0, 10);
                            const sat =
                              tile.properties.platform === 'LANDSAT_9' ? 'L9' : 'L8';
                            const cc = tile.properties['eo:cloud_cover'];
                            const ccStr =
                              cc !== undefined ? `${cc.toFixed(1)}%` : '—';
                            const epsg = tile.properties['proj:epsg'];
                            const deltaStr = activeScene
                              ? (() => {
                                  const d = Math.round(
                                    (Date.parse(tile.properties.datetime) -
                                      Date.parse(activeScene.properties.datetime)) /
                                      86_400_000
                                  );
                                  return `${d >= 0 ? '+' : ''}${d}d`;
                                })()
                              : '';
                            return (
                              <div
                                key={tile.id}
                                className="flex items-center justify-between gap-1 font-mono text-[9.5px] text-slate-300"
                              >
                                <span className="truncate">
                                  <span className="text-amber-300">
                                    #{idx + 1}
                                  </span>{' '}
                                  {wrs} • {dt} ({deltaStr})
                                </span>
                                <span className="shrink-0 text-slate-400">
                                  {ccStr} • {sat} • {epsg}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    {daytimeCandidates.length > 0 ? (
                      <>
                        <select
                          value={compareScene?.id ?? ''}
                          onChange={(e) => {
                            const found = daytimeCandidates.find(
                              (c) => c.id === e.target.value
                            );
                            if (found) onSelectCompareScene(found);
                          }}
                          className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] font-mono text-sky-200"
                        >
                          {daytimeCandidates.map((c) => {
                            const cc = c.properties['eo:cloud_cover'];
                            const ccStr =
                              cc !== undefined ? `${cc.toFixed(0)}% cld` : 'Scene';
                            const sat =
                              c.properties.platform === 'LANDSAT_9' ? 'L9' : 'L8';
                            const wrs = `${c.properties['landsat:wrs_path']}/${c.properties['landsat:wrs_row']}`;
                            const deltaStr = activeScene
                              ? (() => {
                                  const d = Math.round(
                                    (Date.parse(c.properties.datetime) -
                                      Date.parse(activeScene.properties.datetime)) /
                                      86_400_000
                                  );
                                  return ` (${d >= 0 ? '+' : ''}${d}d)`;
                                })()
                              : '';
                            return (
                              <option key={c.id} value={c.id}>
                                {c.properties.datetime.slice(0, 10)}
                                {deltaStr} • {wrs} • {ccStr} • {sat}
                              </option>
                            );
                          })}
                        </select>
                        <button
                          type="button"
                          onClick={onAutoFindDaytime}
                          disabled={findingDaytime}
                          title="Re-match swath-covering daytime Landsat 8/9 mosaic"
                          className="p-1.5 rounded bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-violet-300 cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={onAutoFindDaytime}
                        disabled={findingDaytime}
                        className="flex-1 py-1 px-2 rounded bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        {findingDaytime
                          ? 'Searching USGS STAC…'
                          : 'Auto-Match Daytime Swath'}
                      </button>
                    )}
                  </div>
                  <select
                    value={comparePreset}
                    onChange={(e) =>
                      onChangeComparePreset(
                        e.target.value as VisualizationPresetId
                      )
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100"
                  >
                    <option value="true-color">True Colour (B4-B3-B2)</option>
                    <option value="thermal-b10">Day Thermal B10</option>
                    <option value="swir-b7-osint">SWIR B7 Hotspots (OSINT)</option>
                    <option value="swir-fire">SWIR Fire (B7-B6-B5)</option>
                    <option value="swir-thermal-fusion">
                      SWIR + Thermal Fusion
                    </option>
                  </select>
                </div>
              )}

              {juxtaposeMode === 'dual-night-spectral' && (
                <select
                  value={comparePreset}
                  onChange={(e) =>
                    onChangeComparePreset(
                      e.target.value as VisualizationPresetId
                    )
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] text-orange-200"
                >
                  <option value="swir-b7-osint">SWIR B7 Hotspots (OSINT)</option>
                  <option value="swir-fire">SWIR Fire/Flare (B7-B6-B5)</option>
                  <option value="split-window">
                    Split-Window (B10 − B11)
                  </option>
                  <option value="swir-thermal-fusion">
                    SWIR + Thermal Fusion
                  </option>
                  <option value="thermal-b11">Thermal B11 (12.0 µm)</option>
                  <option value="thermal-b10">Thermal B10 (10.9 µm)</option>
                </select>
              )}
            </div>

            {/* Live Comparator Slider Card (Split Position or Opacity Slider) */}
            {swipeEnabled && (
              <div className="rounded-lg bg-emerald-950/25 border border-emerald-500/40 p-2.5 space-y-2">
                {compareMode === 'split' ? (
                  <>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-emerald-200">
                        Split position
                      </span>
                      <span className="font-mono text-slate-200">
                        {Math.round(swipePct)}% / {100 - Math.round(swipePct)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={96}
                      step={1}
                      value={swipePct}
                      onChange={(e) => onChangeSwipePct(Number(e.target.value))}
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeSwipePct(50)}
                        className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-200 flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>50 / 50</span>
                      </button>
                      <button
                        type="button"
                        onClick={onToggleAutoSweep}
                        className={`px-2 py-1 rounded border text-[10px] font-medium flex items-center gap-1 cursor-pointer ${
                          autoSweep
                            ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                            : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                        }`}
                      >
                        {autoSweep ? (
                          <Pause className="w-3 h-3" />
                        ) : (
                          <Play className="w-3 h-3" />
                        )}
                        <span>{autoSweep ? 'Pause Sweep' : 'Auto-Sweep'}</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-emerald-200">
                        Overlay Opacity
                      </span>
                      <span className="font-mono text-slate-200">
                        {Math.round(compareOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={compareOpacity}
                      onChange={(e) =>
                        onChangeCompareOpacity(Number(e.target.value))
                      }
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </>
                )}
              </div>
            )}

            {/* Copernicus ComparedLayer List */}
            {compareQueue.length === 0 ? (
              <div className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 text-center space-y-2">
                <p className="text-xs text-slate-300">
                  No layers queued for comparison yet. Click{' '}
                  <span className="text-emerald-300 font-semibold">
                    ⇄ Add to compare
                  </span>{' '}
                  on any Highlight, Pin, or active layer.
                </p>
                {activeScene && (
                  <button
                    type="button"
                    onClick={onAddActiveSceneToCompare}
                    className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-300 cursor-pointer"
                  >
                    + Add Active Scene
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {compareQueue.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-lg bg-[#121925] border border-slate-800 p-2.5 flex items-center gap-2.5"
                  >
                    <div className="w-11 h-11 rounded bg-slate-950 border border-slate-800 shrink-0 overflow-hidden flex items-center justify-center">
                      {item.thumbnailUrl ? (
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      ) : item.kind === 'esri-day' ||
                        (item.scene?.properties['view:sun_elevation'] ?? -1) >=
                          0 ? (
                        <Sun className="w-4 h-4 text-sky-400" />
                      ) : (
                        <Moon className="w-4 h-4 text-amber-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px] font-mono uppercase px-1 rounded bg-slate-800 text-emerald-300">
                          {idx === 0
                            ? compareMode === 'split'
                              ? 'Left'
                              : 'Base'
                            : idx === 1
                              ? compareMode === 'split'
                                ? 'Right'
                                : 'Top'
                              : `#${idx + 1}`}
                        </span>
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {item.title}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-400 truncate mt-0.5">
                        {item.subtitle}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveCompareItem(item.id, -1)}
                        title="Move up"
                        className="p-1 rounded hover:bg-slate-800 disabled:opacity-30 text-slate-400 hover:text-slate-100 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === compareQueue.length - 1}
                        onClick={() => onMoveCompareItem(item.id, 1)}
                        title="Move down"
                        className="p-1 rounded hover:bg-slate-800 disabled:opacity-30 text-slate-400 hover:text-slate-100 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveCompareItem(item.id)}
                        title="Remove from compare"
                        className="p-1 rounded hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== 4. PINS TAB ==================== */}
        {activeTab === 'pins' && (
          <div className="p-3 space-y-3">
            {/* Copernicus PinPanel header actions */}
            <div className="flex items-center justify-between gap-1.5 pb-2 border-b border-slate-800 text-[11px]">
              <button
                type="button"
                disabled={!activeScene}
                onClick={onSaveCurrentPin}
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold flex items-center gap-1 cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Pin Current</span>
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={savedPins.length === 0}
                  onClick={onAddAllPinsToCompare}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  Compare all
                </button>
                <button
                  type="button"
                  disabled={savedPins.length === 0}
                  onClick={onClearPins}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-rose-950/60 disabled:opacity-40 border border-slate-700 hover:border-rose-500/40 text-slate-300 hover:text-rose-200 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            {savedPins.length === 0 ? (
              <div className="p-5 rounded-lg bg-slate-900/60 border border-slate-800 text-center space-y-2">
                <Bookmark className="w-6 h-6 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-300">
                  No pins saved yet. Save the current visualisation state from the{' '}
                  <span className="text-emerald-300 font-semibold">
                    Visualise
                  </span>{' '}
                  tab or click <span className="text-emerald-300">Pin Current</span>.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {savedPins.map((pin) => (
                  <HighlightPinCard
                    key={pin.id}
                    id={pin.id}
                    title={pin.title}
                    dateStr={pin.dateStr}
                    preset={pin.preset}
                    orbitMode={
                      (pin.scene.properties['view:sun_elevation'] ?? 0) < 0
                        ? 'night'
                        : 'day'
                    }
                    center={pin.center}
                    zoom={pin.zoom}
                    sceneId={pin.scene.id}
                    telemetry={pin.telemetry}
                    description={pin.description}
                    thumbnailUrl={pin.thumbnailUrl ?? renderedThumbs[pin.scene.id]}
                    active={activeScene?.id === pin.scene.id && preset === pin.preset}
                    isPinnedCompare={compareQueue.some(
                      (q) => q.scene?.id === pin.scene.id
                    )}
                    editable
                    onSelect={() => onSelectPin(pin)}
                    onZoomTo={() => onZoomToPin(pin)}
                    onAddToCompare={() => onAddPinToCompare(pin)}
                    onRemove={() => onRemovePin(pin.id)}
                    onRename={(next) => onRenamePin(pin.id, next)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );

  if (isMobile) {
    return (
      <>
        <div
          className="fixed inset-0 z-35 bg-black/60 backdrop-blur-[1px]"
          onClick={onToggleCollapse}
          aria-hidden="true"
        />
        {sidebarBody}
      </>
    );
  }

  return sidebarBody;
};

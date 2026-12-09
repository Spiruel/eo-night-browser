import React, { useMemo, useRef, useState } from 'react';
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
  ChevronsLeft,
  ChevronsRight,
  ChevronUp,
  Cloud,
  Compass,
  Crop,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Layers,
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
  Sun,
  Upload,
  Trash2,
  Wand2,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
  isCustomCogScene,
  isDirectHttpCogScene,
  isSentinel2Preset,
  isSentinel2Scene,
  type BandKey,
  type BlendMode,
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
  inspectAndBuildCustomCogScene,
  loadRecentCustomCogs,
  removeRecentCustomCog,
  saveRecentCustomCog,
  type CustomCogEntry,
} from '../services/customCogService';
import {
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
  s2Catalog: StacItem[];
  onSelectS2CatalogScene: (scene: StacItem) => void;
  onLoadCustomCogScene: (
    scene: StacItem,
    preset: VisualizationPresetId,
    range: [number, number]
  ) => void;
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
  onShowLatestDate: () => void;
  findingLatestDate?: boolean;
  canStepPrev: boolean;
  canStepNext: boolean;
  timelinePosition?: { current: number; total: number };
  timelineScenes?: StacItem[];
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
  blendMode: BlendMode;
  onChangeBlendMode: (m: BlendMode) => void;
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
  onOpenPinTimeSeries: (pin: SavedPin) => void;
  onRemovePin: (id: string) => void;
  onRenamePin: (id: string, title: string) => void;
  onClearPins: () => void;
  onImportPins?: (pins: SavedPin[]) => number;
  onCopyShareLink: () => Promise<boolean> | void;
  onOpenAbout?: () => void;
  onOpenShortcuts?: () => void;
  onOpenFeedback?: () => void;
  onGoHome?: () => void;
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

const S2_PRESET_ORDER: VisualizationPresetId[] = [
  's2-true-color-rgb',
  's2-swir-rgb',
  's2-swir-flares',
  's2-night-lights',
  's2-nir-urban',
  's2-night-fusion',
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
  onSelectHighlight,
  s2Catalog,
  onSelectS2CatalogScene,
  onLoadCustomCogScene,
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
  onShowLatestDate,
  findingLatestDate = false,
  canStepPrev,
  canStepNext,
  timelinePosition,
  timelineScenes = [],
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
  blendMode,
  onChangeBlendMode,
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
  onOpenPinTimeSeries,
  onRemovePin,
  onRenamePin,
  onClearPins,
  onImportPins,
  onCopyShareLink,
  onOpenAbout,
  onOpenShortcuts,
  onOpenFeedback,
  onGoHome,
}) => {
  const [pinSavedFlash, setPinSavedFlash] = useState(false);
  const [shareCopiedFlash, setShareCopiedFlash] = useState(false);
  const [showMonthFilter, setShowMonthFilter] = useState(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [cogMode, setCogMode] = useState<'single' | 'rgb'>('single');
  const [cogUrl, setCogUrl] = useState('');
  const [cogGreenUrl, setCogGreenUrl] = useState('');
  const [cogBlueUrl, setCogBlueUrl] = useState('');
  const [cogTitle, setCogTitle] = useState('');
  const [cogLoading, setCogLoading] = useState(false);
  const [cogError, setCogError] = useState<string | null>(null);
  const [recentCogs, setRecentCogs] = useState<CustomCogEntry[]>(loadRecentCustomCogs);

  const handleLoadCogSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (cogLoading) return;
    setCogError(null);
    setCogLoading(true);
    try {
      const inspected = await inspectAndBuildCustomCogScene({
        url: cogUrl,
        greenUrl: cogMode === 'rgb' ? cogGreenUrl : undefined,
        blueUrl: cogMode === 'rgb' ? cogBlueUrl : undefined,
        mode: cogMode,
        title: cogTitle,
      });
      const nextRecent = saveRecentCustomCog({
        id: inspected.scene.id,
        title: inspected.scene.properties.title ?? 'Custom COG',
        mode: cogMode,
        url: cogUrl.trim(),
        greenUrl: cogMode === 'rgb' ? cogGreenUrl.trim() : undefined,
        blueUrl: cogMode === 'rgb' ? cogBlueUrl.trim() : undefined,
        addedAt: new Date().toISOString(),
      });
      setRecentCogs(nextRecent);
      onLoadCustomCogScene(
        inspected.scene,
        inspected.suggestedPreset,
        inspected.suggestedRange
      );
    } catch (err) {
      setCogError(err instanceof Error ? err.message : 'Failed to open COG URL.');
    } finally {
      setCogLoading(false);
    }
  };
  const [expandedSceneIds, setExpandedSceneIds] = useState<Record<string, boolean>>({});
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calView, setCalView] = useState<{ year: number; month: number }>(() => {
    const d = activeScene?.properties.datetime.slice(0, 10) ?? new Date().toISOString().slice(0, 10);
    return { year: Number(d.slice(0, 4)), month: Number(d.slice(5, 7)) - 1 };
  });

  // Map YYYY-MM-DD -> StacItem for acquisition calendar dots
  const scenesByDay = useMemo(() => {
    const map = new Map<string, StacItem>();
    for (const s of timelineScenes) {
      const day = s.properties.datetime.slice(0, 10);
      if (!map.has(day)) map.set(day, s);
    }
    if (activeScene) {
      const day = activeScene.properties.datetime.slice(0, 10);
      map.set(day, activeScene);
    }
    return map;
  }, [timelineScenes, activeScene]);

  const [pinTransferNote, setPinTransferNote] = useState<string | null>(null);
  const pinFileInputRef = useRef<HTMLInputElement>(null);

  const openAcquisitionCalendar = () => {
    if (!calendarOpen && activeScene) {
      const d = activeScene.properties.datetime.slice(0, 10);
      setCalView({ year: Number(d.slice(0, 4)), month: Number(d.slice(5, 7)) - 1 });
    }
    setCalendarOpen((v) => !v);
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
  const isS2P = isSentinel2Preset(preset);
  const sliderBounds: [number, number] =
    preset === 'thermal-b10' ||
    preset === 'thermal-b11' ||
    preset === 'swir-thermal-fusion'
      ? [-40, 110]
      : preset === 'split-window'
        ? [-10, 15]
        : preset === 's2-swir-flares' || preset === 's2-swir-rgb'
          ? [0, 6]
          : isS2P
            ? [0, 1.5]
            : preset === 'custom-math' && customMath.mode === 'index'
              ? [-1, 1]
              : [0, 65535];
  const sliderStep =
    preset === 'thermal-b10' ||
    preset === 'thermal-b11' ||
    preset === 'swir-thermal-fusion'
      ? 0.5
      : preset === 'split-window'
        ? 0.2
        : isS2P
          ? 0.005
          : preset === 'custom-math' && customMath.mode === 'index'
            ? 0.05
            : 250;
  const formatRangeVal = (v: number) =>
    isS2P ? v.toFixed(3) : sliderStep < 1 ? v.toFixed(1) : String(Math.round(v));

  if (collapsed) {
    if (isMobile) {
      return (
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Open Sidebar"
          title="Open Sidebar"
          className="fixed top-2.5 left-2.5 z-30 h-[36px] px-2.5 rounded-[2px] bg-[#11161d] border border-[#283240] text-[#eef2f6] shadow-[0_1px_4px_rgba(0,0,0,0.5)] flex items-center gap-1.5 cursor-pointer"
        >
          <PanelLeftOpen className="w-4 h-4 text-[#e59a24]" />
          <span className="text-[11px] font-semibold tracking-wide uppercase">Menu</span>
        </button>
      );
    }

    return (
      <div className="absolute top-2.5 left-2.5 z-25 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Open Sidebar"
          aria-label="Open Sidebar"
          className="w-[36px] h-[36px] flex items-center justify-center rounded-[2px] bg-[#11161d] border border-[#283240] hover:bg-[#1f2937] text-[#e59a24] shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer"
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
            className={`w-[36px] h-[36px] flex items-center justify-center rounded-[2px] border shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
              activeTab === id
                ? 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12]'
                : 'bg-[#11161d] border-[#283240] text-[#9aa7b8] hover:bg-[#1f2937] hover:text-[#eef2f6]'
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
          ? 'fixed inset-y-0 left-0 z-40 w-[min(92vw,420px)] h-dvh bg-[#11161d] border-r border-[#252f3d] flex flex-col select-none shadow-2xl'
          : 'w-[420px] shrink-0 h-full bg-[#11161d] border-r border-[#252f3d] flex flex-col z-20 select-none'
      }
    >
      {/* Sidebar header */}
      <div className="px-3.5 h-[52px] bg-[#0c1016] border-b border-[#252f3d] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onGoHome}
          title="Return to Home"
          className="min-w-0 text-left group cursor-pointer focus:outline-none"
        >
          <div className="text-[13px] font-semibold tracking-tight text-[#eef2f6] group-hover:text-[#e59a24] transition-colors leading-none">
            NightSight
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {isMobile ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Back to Map"
              className="px-2.5 py-1.5 rounded-[2px] bg-[#18202b] border border-[#2b3646] text-[#eef2f6] text-xs font-medium flex items-center gap-1 hover:bg-[#202a38] transition-colors cursor-pointer"
            >
              <span>Map</span>
              <PanelLeftClose className="w-3.5 h-3.5 text-[#e59a24]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              className="p-1.5 rounded-[2px] hover:bg-[#18202b] text-[#8c9aad] hover:text-[#eef2f6] transition-colors cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Primary 4-tab bar: text-only, underline marks the active tab */}
      <div className="grid grid-cols-4 bg-[#11161d] border-b border-[#252f3d] text-[12.5px] font-medium shrink-0">
        {(
          [
            { id: 'search', label: 'Search' },
            { id: 'visualize', label: 'Visualise' },
            {
              id: 'compare',
              label: 'Compare',
              badge: compareQueue.length,
            },
            {
              id: 'pins',
              label: 'Pins',
              badge: savedPins.length,
            },
          ] as {
            id: SidebarTabId;
            label: string;
            badge?: number;
          }[]
        ).map(({ id, label, badge }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              className={`py-2.5 px-1.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#e59a24] text-[#eef2f6] bg-[#11161d]'
                  : 'border-transparent text-[#8c9aad] hover:text-[#d6dce6] hover:bg-[#141a22]'
              }`}
            >
              <span>{label}</span>
              {badge !== undefined && badge > 0 && (
                <span
                  className={`text-[9.5px] font-mono px-1 rounded-[2px] ${
                    active
                      ? 'bg-[#e59a24] text-[#0a0d12] font-bold'
                      : 'bg-[#1c2430] text-[#9aa7b8]'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loadingStatus && (
        <div className="px-3.5 py-1.5 bg-[#0c1016] border-b border-[#252f3d] text-[11px] font-mono text-[#e59a24] shrink-0">
          {loadingStatus}
        </div>
      )}

      {renderError && (
        <div className="mx-3 mt-2.5 p-2 rounded-[2px] bg-[#2a1517] border border-[#d9534f]/50 text-[#f3b3b1] text-[11.5px] flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#d9534f]" />
          <span className="leading-snug">{renderError}</span>
        </div>
      )}

      {/* ==================== TAB BODY ==================== */}
      <div className="flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
        {/* ==================== 1. SEARCH TAB ==================== */}
        {activeTab === 'search' && (
          <div className="p-3 space-y-3">
            {displayingResults ? (
              /* Results view */
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#252f3d]">
                  <button
                    type="button"
                    onClick={() => onChangeDisplayingResults(false)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#283240] text-[11px] font-medium text-[#e59a24] transition cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to search</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSearchMapView}
                    disabled={searching}
                    title="Re-query USGS STAC for current map viewport"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] disabled:opacity-50 text-[11px] font-semibold text-white transition cursor-pointer"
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

                {/* Active filter chips and sort selector */}
                <div className="flex items-center justify-between gap-2 pb-1 text-[10px]">
                  <div className="flex flex-wrap items-center gap-1 min-w-0">
                    <span className="px-1.5 py-0.5 rounded-[2px] bg-[#18202b] border border-[#252f3d] text-[#e59a24] font-mono">
                      {filters.orbitMode === 'night-only'
                        ? `<${filters.maxSunElevation}°`
                        : filters.orbitMode === 'day-only'
                          ? 'Day >15°'
                          : filters.orbitMode === 'twilight-and-night'
                            ? 'Night+Twil'
                            : 'All Passes'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-[2px] bg-[#18202b] border border-[#252f3d] text-slate-300 font-mono truncate max-w-[125px]">
                      {filters.startDate.slice(0, 7)}..{filters.endDate.slice(0, 7)}
                    </span>
                    {filters.orbitMode !== 'night-only' &&
                      filters.maxCloudCover < 100 && (
                        <span className="px-1.5 py-0.5 rounded-[2px] bg-[#18202b] border border-[#252f3d] text-[#7ea8be] font-mono">
                          ☁≤{filters.maxCloudCover}%
                        </span>
                      )}
                    {filters.selectedMonths.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-[2px] bg-[#18202b] border border-[#252f3d] text-[#e59a24] font-mono">
                        {filters.selectedMonths.length}mo
                      </span>
                    )}
                    {aoiBbox && (
                      <span className="px-1.5 py-0.5 rounded-[2px] bg-[#18202b] border border-[#e59a24]/50 text-[#e59a24] font-mono">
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
                    className="shrink-0 bg-[#0a0d12] border border-[#283240] rounded-[2px] px-1.5 py-0.5 text-[10px] font-medium text-slate-200 focus:outline-none focus:border-[#e59a24] cursor-pointer"
                  >
                    <option value="nearest">Sort: Nearest</option>
                    <option value="newest">Sort: Newest</option>
                    <option value="oldest">Sort: Oldest</option>
                    <option value="darkest">Sort: Darkest Sun</option>
                    <option value="clearest">Sort: Clearest</option>
                  </select>
                </div>

                {searchError && (
                  <div className="p-2.5 rounded-[2px] bg-[#2a1517] border border-[#d9534f]/50 text-[#f3b3b1] text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#d9534f]" />
                    <span>{searchError}</span>
                  </div>
                )}

                {searching ? (
                  <div className="p-5 rounded-[2px] bg-[#141a23] border border-[#e59a24]/40 text-center space-y-2">
                    <p className="text-xs font-medium text-[#e59a24]">
                      Searching live USGS STAC for current map area…
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Querying Landsat 8/9 Collection 2 passes across viewport bounds.
                    </p>
                  </div>
                ) : sortedResults.length === 0 ? (
                  <div className="p-5 rounded-[2px] bg-[#141a23] border border-[#252f3d] text-center space-y-2.5">
                    <p className="text-xs text-slate-300">
                      No scenes matched your current viewport &amp; filters.
                    </p>
                    <div className="flex flex-col gap-1.5 items-center">
                      {filters.orbitMode !== 'all' && (
                        <button
                          type="button"
                          onClick={onSearchAllPassesMapView}
                          className="w-full py-1.5 px-3 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] text-xs font-semibold text-[#0a0d12] transition cursor-pointer"
                        >
                          Search All Passes (Day + Night) Here
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onChangeDisplayingResults(false)}
                        className="text-xs text-[#e59a24] hover:underline cursor-pointer"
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
                          className={`rounded-[2px] border p-2.5 transition cursor-pointer ${
                            isActive
                              ? 'bg-[#18202b] border-[#e59a24]/70'
                              : 'bg-[#141a23] border-[#252f3d] hover:border-[#e59a24]/60'
                          }`}
                        >
                          <div className="flex gap-2.5">
                            <div className="w-16 h-16 shrink-0 rounded-[2px] bg-[#0a0d12] border border-[#252f3d] overflow-hidden flex items-center justify-center relative">
                              {thumbUrl ? (
                                <>
                                  <img
                                    src={thumbUrl}
                                    alt={item.id}
                                    loading="lazy"
                                    className="w-full h-full object-cover opacity-80"
                                  />
                                  {isNight && (
                                    <span className="absolute bottom-0.5 right-0.5 text-[8px] font-mono px-1 rounded-[2px] bg-[#0c1016] text-[#e59a24] border border-[#e59a24]/40">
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
                                  <span
                                    title={
                                      satShort === 'L9'
                                        ? 'Landsat 9 (OLI-2 / TIRS-2)'
                                        : 'Landsat 8 (OLI / TIRS)'
                                    }
                                    className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#1c2430] text-[#e59a24] cursor-help"
                                  >
                                    {satShort}
                                  </span>
                                  <span
                                    title={
                                      isSentinel2Scene(item)
                                        ? 'ESA Sentinel-2A Dec 2025 Nighttime Campaign (10–20 m calibrated radiance)'
                                        : (item.properties['landsat:collection_category'] ?? 'T2') === 'T1'
                                          ? 'Tier 1 (T1): Precision terrain-corrected scenes (≤12 m RMSE) using optical ground control points'
                                          : (item.properties['landsat:collection_category'] ?? 'T2') === 'RT'
                                            ? 'Real-Time (RT): Newly acquired scene awaiting final Tier 1/2 processing'
                                            : 'Tier 2 (T2): Systematic terrain-corrected scenes — standard for nighttime passes where optical ground control points are not visible'
                                    }
                                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] cursor-help ${
                                      isSentinel2Scene(item)
                                        ? 'bg-[#112427] border border-[#2dd4bf]/50 text-[#2dd4bf]'
                                        : 'bg-[#1c2430] text-slate-300'
                                    }`}
                                  >
                                    {isSentinel2Scene(item)
                                      ? 'S2A · 10m'
                                      : (item.properties['landsat:collection_category'] ?? 'T2')}
                                  </span>
                                </div>
                              </div>

                              <div className="font-mono text-[10px] text-slate-400 truncate">
                                {isSentinel2Scene(item) && item.properties.title
                                  ? item.properties.title
                                  : item.id}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                <span
                                  title="Solar elevation angle at scene centre (< 0° = sun below the horizon / nighttime; more negative = deeper night)"
                                  className={`px-1.5 py-0.5 rounded-[2px] font-mono flex items-center gap-1 cursor-help ${
                                    isNight
                                      ? 'bg-[#18202b] text-[#e59a24] border border-[#2b3646]'
                                      : 'bg-[#18202b] text-[#7ea8be] border border-[#2b3646]'
                                  }`}
                                >
                                  {isNight ? 'Night' : 'Day'} {sun.toFixed(1)}°
                                </span>
                                {isSentinel2Scene(item) ? (
                                  <span
                                    title="ESA Copernicus Sentinel-2A Dec 2025 Nighttime Campaign (10 m visible / 20 m SWIR)"
                                    className="text-[#2dd4bf] font-mono cursor-help"
                                  >
                                    ESA S2A
                                  </span>
                                ) : (
                                  <span
                                    title="Worldwide Reference System-2 (WRS-2) Path / Row grid cell (ascending nighttime passes use Rows 123–248)"
                                    className="text-slate-400 font-mono cursor-help"
                                  >
                                    WRS {pathRow}
                                  </span>
                                )}
                                {hasCloud && (
                                  <span
                                    title="Reported optical cloud cover percentage for this scene"
                                    className="text-[#7ea8be] font-mono flex items-center gap-0.5 cursor-help"
                                  >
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
                              className="mt-2 pt-2 border-t border-[#1c2430] grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-mono text-slate-300"
                            >
                              <div title="Scene acquisition timestamp in Coordinated Universal Time (UTC)">
                                <span className="text-slate-500">UTC:</span>{' '}
                                {dt.slice(0, 19).replace('T', ' ')}
                              </div>
                              <div title="Solar azimuth angle at scene centre (degrees clockwise from true north)">
                                <span className="text-slate-500">Sun Az:</span>{' '}
                                {(item.properties['view:sun_azimuth'] ?? 0).toFixed(1)}°
                              </div>
                              <div title="Level-1 geometric processing: L1TP (Precision Terrain), L1GT (Systematic Terrain, standard for night), plus Collection Tier (T1/T2)">
                                <span className="text-slate-500">Product:</span>{' '}
                                {item.properties['landsat:correction'] ?? 'L1'} (
                                {item.properties['landsat:collection_category'] ?? 'T2'})
                              </div>
                              <div title="Optical cloud cover is typically omitted on nighttime L1GT passes because visible bands are dark">
                                <span className="text-slate-500">Cloud:</span>{' '}
                                {hasCloud
                                  ? `${cc.toFixed(1)}%`
                                  : 'Omitted (Night L1GT)'}
                              </div>
                              <div title="Native map projection EPSG code (UTM zone or Antarctic Polar Stereographic EPSG:3031)">
                                <span className="text-slate-500">EPSG:</span>{' '}
                                {item.properties['proj:epsg']}
                              </div>
                              <div title="Worldwide Reference System-2 (WRS-2) Path / Row tile coordinates">
                                <span className="text-slate-500">Path/Row:</span>{' '}
                                {pathRow}
                              </div>
                            </div>
                          )}

                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-1.5 mt-2 pt-2 border-t border-[#1c2430]"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectScene(item)}
                              className={`flex-1 py-1 px-2 rounded-[2px] text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer ${
                                isActive
                                  ? 'bg-[#e59a24] text-[#0a0d12]'
                                  : 'bg-[#1c2430] hover:bg-[#e59a24] hover:text-[#0a0d12] text-slate-200'
                              }`}
                            >
                              <Eye className="w-3 h-3" />
                              <span>{isActive ? 'Visualising' : 'Visualise'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddSceneToCompare(item)}
                              title="Add to Compare"
                              className={`py-1 px-2 rounded-[2px] text-[11px] font-medium flex items-center gap-1 border transition cursor-pointer ${
                                isCompare
                                  ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                                  : 'bg-[#18202b] border-[#283240] hover:border-[#e59a24] text-slate-300'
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
                              className={`p-1.5 rounded-[2px] border transition cursor-pointer ${
                                isExpanded
                                  ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                                  : 'bg-[#18202b] border-[#283240] hover:border-[#364457] text-slate-300'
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
                              className="p-1.5 rounded-[2px] bg-[#18202b] border border-[#283240] hover:border-[#364457] text-slate-300 transition cursor-pointer"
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
                          className="w-full py-2 px-3 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-50 border border-[#283240] text-xs font-medium text-[#e59a24] transition cursor-pointer"
                        >
                          Load more scenes ({sortedResults.length} of {totalMatched})
                        </button>
                      )}
                  </div>
                )}
              </div>
            ) : (
              /* Search panel: theme select, search and highlights sub-tabs */
              <>
                <div className="space-y-2 pb-3 border-b border-[#252f3d]">
                  <div className="flex items-center justify-between text-[11px]">
                    <label
                      htmlFor="nightsight-theme-select"
                      className="font-semibold uppercase tracking-[0.06em] text-[#8c9aad]"
                    >
                      Theme
                    </label>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={onSearchMapView}
                        disabled={searching}
                        className="text-[11px] font-medium text-[#9aa7b8] hover:text-[#eef2f6] underline underline-offset-2 cursor-pointer disabled:opacity-50"
                      >
                        {searching ? 'Searching…' : 'Search current view'}
                      </button>
                      {results.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onChangeDisplayingResults(true)}
                          className="text-[11px] font-medium text-[#e59a24] hover:text-[#f0a830] cursor-pointer"
                        >
                          Results ({results.length}) →
                        </button>
                      )}
                    </div>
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
                    className="w-full bg-[#0c1016] border border-[#283240] rounded-[2px] px-2.5 py-2 text-[12.5px] font-medium text-[#eef2f6] focus:outline-none focus:border-[#e59a24] cursor-pointer"
                  >
                    {NIGHTTIME_THEMES.map((th) => (
                      <option key={th.id} value={th.id}>
                        {th.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11.5px] text-[#8c9aad] leading-snug">
                    {selectedTheme.description}
                  </p>
                </div>

                {/* Sentinel-2A nighttime archive dropdown (from Hugging Face catalog.json) */}
                {s2Catalog.length > 0 && (
                  <div className="space-y-1.5 pb-3 border-b border-[#252f3d]">
                    <div className="flex items-center justify-between text-[11px]">
                      <label
                        htmlFor="nightsight-s2-catalog-select"
                        className="font-semibold uppercase tracking-[0.06em] text-[#2dd4bf]"
                      >
                        Sentinel-2A Nighttime COGs ({s2Catalog.length})
                      </label>
                      <span className="text-[10px] font-mono text-[#667589]">
                        10–20m · HF
                      </span>
                    </div>
                    <select
                      id="nightsight-s2-catalog-select"
                      value={
                        activeScene && s2Catalog.some((s) => s.id === activeScene.id)
                          ? activeScene.id
                          : ''
                      }
                      onChange={(e) => {
                        const chosen = s2Catalog.find((s) => s.id === e.target.value);
                        if (chosen) onSelectS2CatalogScene(chosen);
                      }}
                      className="w-full bg-[#0c1016] border border-[#2dd4bf]/40 rounded-[2px] px-2.5 py-2 text-[12px] font-medium text-[#eef2f6] focus:outline-none focus:border-[#2dd4bf] cursor-pointer"
                    >
                      <option value="">
                        Browse all {s2Catalog.length} ESA Sentinel-2A nighttime scenes…
                      </option>
                      {[...s2Catalog]
                        .sort((a, b) =>
                          (a.properties.title ?? a.id).localeCompare(
                            b.properties.title ?? b.id
                          )
                        )
                        .map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            {sc.properties.title ?? sc.id} ({sc.properties.datetime.slice(0, 10)})
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {/* Highlights | STAC Search | Load COG Sub-Tabs */}
                <div className="grid grid-cols-3 border border-[#252f3d] bg-[#0c1016] text-[11.5px] font-medium">
                  <button
                    type="button"
                    onClick={() => onChangeSearchSubTab('highlights')}
                    className={`py-2 px-1.5 flex items-center justify-center border-r border-[#252f3d] transition-colors cursor-pointer ${
                      searchSubTab === 'highlights'
                        ? 'bg-[#18202b] text-[#eef2f6] border-b-2 border-b-[#e59a24]'
                        : 'text-[#8c9aad] hover:text-[#d6dce6]'
                    }`}
                  >
                    <span>Highlights ({visibleHighlights.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeSearchSubTab('search')}
                    className={`py-2 px-1.5 flex items-center justify-center border-r border-[#252f3d] transition-colors cursor-pointer ${
                      searchSubTab === 'search'
                        ? 'bg-[#18202b] text-[#eef2f6] border-b-2 border-b-[#e59a24]'
                        : 'text-[#8c9aad] hover:text-[#d6dce6]'
                    }`}
                  >
                    <span>STAC Search</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeSearchSubTab('cog')}
                    className={`py-2 px-1.5 flex items-center justify-center transition-colors cursor-pointer ${
                      searchSubTab === 'cog'
                        ? 'bg-[#18202b] text-[#eef2f6] border-b-2 border-b-[#2dd4bf]'
                        : 'text-[#8c9aad] hover:text-[#d6dce6]'
                    }`}
                  >
                    <span>Load COG</span>
                  </button>
                </div>

                {searchSubTab === 'cog' ? (
                  <div className="space-y-3">
                    <div className="rounded-[2px] bg-[#0e2024]/60 border border-[#2dd4bf]/30 px-2.5 py-2 text-[11px] text-slate-300 leading-snug">
                      Stream any public, CORS-enabled <strong className="text-[#eef2f6]">Cloud-Optimised GeoTIFF (COG)</strong> directly in WebGL2 — supports <code className="text-[#99f6e4]">uint8</code>, <code className="text-[#99f6e4]">uint16</code>, and <code className="text-[#99f6e4]">float32</code> with full colormaps, gamma, and blend modes.
                    </div>

                    <div className="grid grid-cols-2 border border-[#252f3d] bg-[#0c1016] text-[11px] font-medium">
                      <button
                        type="button"
                        onClick={() => {
                          setCogMode('single');
                          setCogError(null);
                        }}
                        className={`py-1.5 border-r border-[#252f3d] cursor-pointer ${
                          cogMode === 'single'
                            ? 'bg-[#18202b] text-[#2dd4bf]'
                            : 'text-[#8c9aad] hover:text-[#eef2f6]'
                        }`}
                      >
                        Single-Band COG
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCogMode('rgb');
                          setCogError(null);
                        }}
                        className={`py-1.5 cursor-pointer ${
                          cogMode === 'rgb'
                            ? 'bg-[#18202b] text-[#2dd4bf]'
                            : 'text-[#8c9aad] hover:text-[#eef2f6]'
                        }`}
                      >
                        3-Band RGB COGs
                      </button>
                    </div>

                    <form onSubmit={handleLoadCogSubmit} className="space-y-2.5">
                      <div>
                        <label className="block text-[10.5px] font-medium text-[#8c9aad] mb-1">
                          Layer Title (optional)
                        </label>
                        <input
                          type="text"
                          value={cogTitle}
                          onChange={(e) => setCogTitle(e.target.value)}
                          placeholder="e.g. Custom Nighttime SWIR COG"
                          className="w-full bg-[#0a0d12] border border-[#283240] rounded-[2px] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#2dd4bf]"
                        />
                      </div>

                      <div>
                        <label className="block text-[10.5px] font-medium text-[#8c9aad] mb-1">
                          {cogMode === 'rgb' ? 'Red Band COG URL (https://)' : 'COG URL (https://)'}
                        </label>
                        <input
                          type="url"
                          required
                          value={cogUrl}
                          onChange={(e) => setCogUrl(e.target.value)}
                          placeholder="https://…/band.tif"
                          className="w-full bg-[#0a0d12] border border-[#283240] rounded-[2px] px-2.5 py-1.5 text-[11.5px] font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#2dd4bf]"
                        />
                      </div>

                      {cogMode === 'rgb' && (
                        <>
                          <div>
                            <label className="block text-[10.5px] font-medium text-[#8c9aad] mb-1">
                              Green Band COG URL (https://)
                            </label>
                            <input
                              type="url"
                              required
                              value={cogGreenUrl}
                              onChange={(e) => setCogGreenUrl(e.target.value)}
                              placeholder="https://…/green.tif"
                              className="w-full bg-[#0a0d12] border border-[#283240] rounded-[2px] px-2.5 py-1.5 text-[11.5px] font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#2dd4bf]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] font-medium text-[#8c9aad] mb-1">
                              Blue Band COG URL (https://)
                            </label>
                            <input
                              type="url"
                              required
                              value={cogBlueUrl}
                              onChange={(e) => setCogBlueUrl(e.target.value)}
                              placeholder="https://…/blue.tif"
                              className="w-full bg-[#0a0d12] border border-[#283240] rounded-[2px] px-2.5 py-1.5 text-[11.5px] font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#2dd4bf]"
                            />
                          </div>
                        </>
                      )}

                      {cogError && (
                        <div className="rounded-[2px] bg-[#2a1416] border border-[#d9534f]/50 px-2.5 py-2 text-[11px] text-[#f5a3a1] leading-snug">
                          {cogError}
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={cogLoading || !cogUrl.trim()}
                          className="flex-1 py-2 px-3 rounded-[2px] bg-[#2dd4bf] hover:bg-[#5eead4] disabled:opacity-50 text-[#091316] font-semibold text-xs transition cursor-pointer"
                        >
                          {cogLoading ? 'Inspecting COG…' : 'Load & Stream COG'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCogMode('single');
                            setCogTitle('Sample S2A SWIR B12 (Ras Laffan)');
                            setCogUrl(
                              'https://huggingface.co/datasets/spiruel/sentinel2-nighttime-cogs/resolve/main/S2A_OPER_PRD_R056_V20251212T185145_20251212T185211/B12.tif'
                            );
                            setCogError(null);
                          }}
                          className="py-2 px-2.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#283240] text-[11px] text-slate-300 cursor-pointer"
                          title="Pre-fill with a sample public Sentinel-2A SWIR COG"
                        >
                          Sample
                        </button>
                      </div>
                    </form>

                    {recentCogs.length > 0 && (
                      <div className="pt-2 border-t border-[#252f3d] space-y-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                          Recent Custom COGs
                        </div>
                        <div className="space-y-1">
                          {recentCogs.map((rc) => (
                            <div
                              key={rc.id}
                              className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-[2px] bg-[#141a23] border border-[#252f3d] hover:border-[#2dd4bf]/50"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setCogMode(rc.mode);
                                  setCogTitle(rc.title);
                                  setCogUrl(rc.url);
                                  setCogGreenUrl(rc.greenUrl ?? '');
                                  setCogBlueUrl(rc.blueUrl ?? '');
                                  setCogError(null);
                                }}
                                className="min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <div className="text-[11.5px] font-medium text-slate-200 truncate">
                                  {rc.title}
                                </div>
                                <div className="text-[9.5px] font-mono text-slate-500 truncate">
                                  {rc.mode === 'rgb' ? 'RGB · ' : ''}
                                  {rc.url}
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => setRecentCogs(removeRecentCustomCog(rc.id))}
                                className="p-1 text-slate-500 hover:text-[#d9534f] cursor-pointer"
                                title="Remove from recent list"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : searchSubTab === 'highlights' ? (
                  /* Highlight rows */
                  <div className="-mx-3 border-t border-[#252f3d]">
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
                        sensorFamily={hl.sensorFamily}
                        compareSensorFamily={hl.compareSensorFamily}
                        telemetry={hl.telemetry}
                        description={hl.description}
                        thumbnailUrl={hl.thumbnailUrl ?? renderedThumbs[hl.sceneId]}
                        active={
                          activeHighlightId
                            ? activeHighlightId === hl.id
                            : activeScene?.id === hl.sceneId && !hl.compareEnabled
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
                  /* Landsat STAC search form */
                  <div className="space-y-3">
                    {/* Search Area Status (Drawn AOI vs Current Map View) */}
                    <div className="border-b border-[#252f3d] pb-2.5 flex items-center justify-between text-[11px]">
                      <span className="text-[#8c9aad] flex items-center gap-1.5">
                        <Crop className="w-3.5 h-3.5 text-[#e59a24]" />
                        <span>
                          Area:{' '}
                          <strong className={aoiBbox ? 'text-[#e59a24]' : 'text-[#eef2f6]'}>
                            {aoiBbox ? 'Drawn AOI' : 'Current Map View'}
                          </strong>
                        </span>
                      </span>
                      {aoiBbox ? (
                        <button
                          type="button"
                          onClick={onClearAoi}
                          className="text-[#d9534f] hover:underline cursor-pointer"
                        >
                          Clear AOI
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onToggleDrawAoi}
                          className="text-[#e59a24] hover:underline cursor-pointer"
                        >
                          {drawingAoi ? 'Drag box on map…' : 'Draw AOI'}
                        </button>
                      )}
                    </div>

                    {/* Data source and orbit */}
                    <div className="border-b border-[#252f3d] pb-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                          Sensors &amp; Orbit
                        </span>
                        <span
                          title="NASA/USGS Landsat 8/9 Collection 2 Level-1 (30 m OLI / 100 m TIRS) & ESA Sentinel-2A Dec 2025 Nighttime Campaign (10–20 m)"
                          className="text-[10px] font-mono text-slate-400 cursor-help"
                        >
                          L8/9 + S2A
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        {(['LANDSAT_9', 'LANDSAT_8', 'SENTINEL_2A'] as const).map((plat) => {
                          const checked = filters.platforms.includes(plat);
                          const isS2Plat = plat === 'SENTINEL_2A';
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
                                className={`rounded-[2px] border-slate-600 bg-[#0a0d12] ${
                                  isS2Plat ? 'accent-[#2dd4bf]' : 'accent-[#e59a24]'
                                }`}
                              />
                              <span className={isS2Plat ? 'text-[#99f6e4]' : ''}>
                                {plat === 'LANDSAT_9'
                                  ? 'Landsat 9 (TIRS-2)'
                                  : plat === 'LANDSAT_8'
                                    ? 'Landsat 8 (TIRS)'
                                    : 'Sentinel-2A (10m)'}
                              </span>
                            </label>
                          );
                        })}
                      </div>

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
                            className={`flex items-center gap-1.5 px-2.5 py-2 rounded-[2px] text-[11px] font-medium border transition cursor-pointer ${
                              filters.orbitMode === id
                                ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#eef2f6]'
                                : 'bg-[#141a23] border-[#252f3d] text-slate-400 hover:text-slate-200'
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
                            <span className="font-mono text-[#e59a24]">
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
                            className="w-full accent-[#e59a24] cursor-pointer"
                          />
                        </div>
                      )}
                    </div>

                    {/* Max Cloud Cover Card */}
                    <div className="border-b border-[#252f3d] pb-3.5 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold uppercase tracking-wider text-[#8c9aad]">
                          Max Cloud Cover
                        </span>
                        <span className="font-mono text-[#7ea8be]">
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
                        className="w-full accent-[#e59a24] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      />
                    </div>

                    {/* Time Range + Quick Presets + Monthly Filter */}
                    <div className="border-b border-[#252f3d] pb-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8c9aad]">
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
                              className="px-1.5 py-0.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#283240] text-[9.5px] font-mono text-slate-300 hover:text-[#f0a830] cursor-pointer"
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
                            className="w-full bg-[#0a0d12] border border-[#283240] rounded-[2px] px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-[#e59a24]"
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
                            className="w-full bg-[#0a0d12] border border-[#283240] rounded-[2px] px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-[#e59a24]"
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
                              className="rounded-[2px] border-slate-600 bg-[#0a0d12] accent-[#e59a24]"
                            />
                            <span>Filter by months</span>
                          </label>
                          {filters.selectedMonths.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                onChangeFilters({ ...filters, selectedMonths: [] })
                              }
                              className="text-[10px] text-[#e59a24] hover:underline cursor-pointer"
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
                                  className={`py-1 rounded-[2px] text-[10px] font-mono border transition cursor-pointer ${
                                    active
                                      ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                                      : 'bg-[#0a0d12] border-[#252f3d] text-slate-400 hover:text-slate-200'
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
                    <div className="rounded-[2px] bg-[#141a23] border border-[#252f3d]">
                      <button
                        type="button"
                        onClick={() => setShowAdvancedFilters((v) => !v)}
                        className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                      >
                        <span>Advanced Filters (Tier &amp; WRS-2)</span>
                        {showAdvancedFilters ? (
                          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </button>

                      {showAdvancedFilters && (
                        <div className="px-3 pb-3 pt-1 border-t border-[#1c2430] space-y-2.5">
                          <div>
                            <div className="text-[10px] text-slate-400 mb-1">
                              Collection Tier
                            </div>
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  {
                                    id: 'all',
                                    label: 'All Tiers',
                                    tip: 'Include both Tier 1 (precision terrain) and Tier 2 (nighttime systematic terrain) scenes',
                                  },
                                  {
                                    id: 'T1',
                                    label: 'Tier 1',
                                    tip: 'Tier 1 (T1): Precision terrain-corrected scenes (≤12 m RMSE); mainly daytime passes with optical ground control points',
                                  },
                                  {
                                    id: 'T2',
                                    label: 'Tier 2 (Night)',
                                    tip: 'Tier 2 (T2): Systematic terrain-corrected scenes — standard for nighttime Landsat 8/9 acquisitions',
                                  },
                                ] as {
                                  id: CollectionTierFilter;
                                  label: string;
                                  tip: string;
                                }[]
                              ).map((t) => (
                                <button
                                  key={t.id}
                                  type="button"
                                  title={t.tip}
                                  onClick={() =>
                                    onChangeFilters({
                                      ...filters,
                                      collectionCategory: t.id,
                                    })
                                  }
                                  className={`py-1 px-1.5 rounded-[2px] text-[10px] font-medium border transition cursor-pointer ${
                                    filters.collectionCategory === t.id
                                      ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                                      : 'bg-[#0a0d12] border-[#252f3d] text-slate-400 hover:text-slate-200'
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
                                className="w-full bg-[#0a0d12] border border-[#283240] rounded-[2px] px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-[#e59a24]"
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
                                className="w-full bg-[#0a0d12] border border-[#283240] rounded-[2px] px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-[#e59a24]"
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
                              className="text-[10.5px] text-[#d9534f] hover:underline cursor-pointer"
                            >
                              Reset all filters
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="sticky bottom-0 -mx-3 px-3 pt-2.5 pb-1 bg-[#11161d] border-t border-[#252f3d] space-y-2">
                      <button
                        type="button"
                        onClick={onSearchMapView}
                        disabled={searching}
                        className="w-full py-2.5 px-4 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] disabled:opacity-50 text-[#0a0d12] font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Search className="w-3.5 h-3.5" />
                        <span>
                          {searching
                            ? 'Searching USGS STAC…'
                            : aoiBbox
                              ? 'Search Drawn AOI'
                              : 'Search Current Map View'}
                        </span>
                      </button>

                      {searchError && (
                        <div className="p-2.5 rounded-[2px] bg-[#2a1517] border border-[#d9534f]/50 text-[#f3b3b1] text-xs flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#d9534f]" />
                          <span>{searchError}</span>
                        </div>
                      )}
                    </div>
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
              <div className="p-5 rounded-[2px] bg-[#141a23] border border-[#252f3d] text-center space-y-2.5">
                <p className="text-xs text-slate-300">
                  No Landsat scene is active yet. Select a Highlight or run a STAC Search first.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onChangeTab('search');
                    onChangeDisplayingResults(false);
                  }}
                  className="px-3 py-1.5 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] text-[#0a0d12] text-xs font-semibold cursor-pointer"
                >
                  Browse Highlights &amp; Search
                </button>
              </div>
            ) : (
              <>
                {/* Date controls */}
                <div className="border-b border-[#252f3d] pb-3 space-y-2">
                  {/* Top Row: Date: [Single | Timespan] + Show latest date */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8c9aad] shrink-0">
                        Date
                      </span>
                      <div className="inline-grid grid-cols-2 rounded-[2px] bg-[#0a0d12] p-0.5 border border-[#252f3d] text-[10.5px] font-medium">
                        <button
                          type="button"
                          onClick={() => onChangeDateMode('SINGLE')}
                          title="Inspect a single nighttime Landsat pass"
                          className={`px-2 py-0.5 rounded-[2px] transition cursor-pointer ${
                            dateMode === 'SINGLE'
                              ? 'bg-[#e59a24]/15 text-[#e59a24] border border-[#e59a24]/60'
                              : 'text-[#8c9aad] hover:text-[#eef2f6] border border-transparent'
                          }`}
                        >
                          Single
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeDateMode('MOSAIC')}
                          title="Composite up to 4 overlapping nighttime passes across a date range"
                          className={`px-2 py-0.5 rounded-[2px] transition cursor-pointer ${
                            dateMode === 'MOSAIC'
                              ? 'bg-[#e59a24]/15 text-[#e59a24] border border-[#e59a24]/60'
                              : 'text-[#8c9aad] hover:text-[#eef2f6] border border-transparent'
                          }`}
                        >
                          Timespan
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onShowLatestDate}
                      disabled={findingLatestDate}
                      title="Jump to the most recent acquisition over the current area"
                      className="px-2 py-1 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-50 border border-[#283240] hover:border-[#e59a24] text-[10.5px] font-medium text-[#e59a24] whitespace-nowrap transition-colors cursor-pointer shrink-0"
                    >
                      {findingLatestDate ? 'Finding…' : 'Show latest date'}
                    </button>
                  </div>

                  {dateMode === 'SINGLE' ? (
                    <>
                    {/* Single-date stepper */}
                    <div className="flex items-center bg-[#0c1016] border border-[#283240] rounded-[2px] h-[34px] divide-x divide-[#252f3d]">
                      <button
                        type="button"
                        disabled={!canStepPrev}
                        onClick={() => onStepSceneDate(-1)}
                        title="Previous available acquisition"
                        aria-label="Previous available acquisition"
                        className="w-9 h-full flex items-center justify-center hover:bg-[#1c2430] disabled:opacity-30 text-[#d6dce6] transition-colors cursor-pointer shrink-0"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={openAcquisitionCalendar}
                        title="Open acquisition date calendar"
                        aria-label="Open acquisition date calendar"
                        aria-expanded={calendarOpen}
                        className={`flex-1 h-full px-2.5 flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                          calendarOpen
                            ? 'bg-[#18202b] text-[#e59a24]'
                            : 'hover:bg-[#18202b] text-[#eef2f6]'
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5 text-[#e59a24] shrink-0" />
                        <span className="text-[12.5px] font-mono font-semibold tracking-tight">
                          {activeScene.properties.datetime.slice(0, 10)}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={!canStepNext}
                        onClick={() => onStepSceneDate(1)}
                        title="Next available acquisition"
                        aria-label="Next available acquisition"
                        className="w-9 h-full flex items-center justify-center hover:bg-[#1c2430] disabled:opacity-30 text-[#d6dce6] transition-colors cursor-pointer shrink-0"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Compact Acquisition Metadata Line */}
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#8c9aad]">
                      <span
                        title={
                          isSentinel2Scene(activeScene)
                            ? 'ESA Sentinel-2A Dec 2025 Nighttime Acquisition (UTC, 10 m visible / 20 m SWIR)'
                            : 'Acquisition time (UTC) and Worldwide Reference System-2 (WRS-2) Path / Row grid cell'
                        }
                        className="truncate cursor-help"
                      >
                        {isCustomCogScene(activeScene) ? (
                      <div className="rounded-[2px] bg-[#0e2024] border border-[#2dd4bf]/45 border-l-2 border-l-[#2dd4bf] px-2.5 py-2 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#2dd4bf]">
                            Custom User COG
                          </span>
                          <span className="text-[9.5px] font-mono text-[#99f6e4]">
                            {activeScene?.properties.region ?? 'Direct HTTP Range'}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-slate-300 leading-snug truncate">
                          {activeScene?.properties.title ?? activeScene?.id}
                        </p>
                      </div>
                    ) : isSentinel2Scene(activeScene) ? (
                          <>
                            {activeScene.properties.datetime.slice(11, 16)} UTC,{' '}
                            <span className="text-[#2dd4bf]">ESA S2A · 10–20m</span>
                          </>
                        ) : (
                          <>
                            {activeScene.properties.datetime.slice(11, 16)} UTC, WRS{' '}
                            {activeScene.properties['landsat:wrs_path']}/
                            {activeScene.properties['landsat:wrs_row']}
                          </>
                        )}
                        {timelinePosition && timelinePosition.total > 1
                          ? `, ${timelinePosition.current}/${timelinePosition.total} passes`
                          : ''}
                      </span>
                      <span
                        title="Solar elevation angle at scene centre (< 0° = sun below the horizon / nighttime; more negative = deeper night)"
                        className="shrink-0 text-[#e59a24] cursor-help"
                      >
                        {(activeScene.properties['view:sun_elevation'] ?? 0) < 0
                          ? 'Night'
                          : 'Day'}{' '}
                        {(activeScene.properties['view:sun_elevation'] ?? 0).toFixed(1)}°
                      </span>
                    </div>

                    {calendarOpen && (() => {
                      const activeDay = activeScene.properties.datetime.slice(0, 10);
                      const firstOfMonth = new Date(Date.UTC(calView.year, calView.month, 1));
                      const startWeekday = (firstOfMonth.getUTCDay() + 6) % 7; // Monday = 0
                      const daysInMonth = new Date(Date.UTC(calView.year, calView.month + 1, 0)).getUTCDate();
                      const cells: (number | null)[] = [
                        ...Array.from({ length: startWeekday }, () => null),
                        ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
                      ];
                      const shiftMonth = (delta: number) => {
                        const d = new Date(Date.UTC(calView.year, calView.month + delta, 1));
                        setCalView({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
                      };
                      const monthDates = Array.from(scenesByDay.keys()).filter((k) =>
                        k.startsWith(
                          `${calView.year}-${String(calView.month + 1).padStart(2, '0')}-`
                        )
                      );
                      return (
                        <div className="bg-[#0c1016] border border-[#283240] rounded-[2px] p-2.5 space-y-2">
                          <div className="flex items-center justify-between text-[11px]">
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => shiftMonth(-12)}
                                aria-label="Previous year"
                                title="Previous year"
                                className="p-1 rounded-[2px] hover:bg-[#1f2937] text-[#8c9aad] hover:text-[#eef2f6] cursor-pointer"
                              >
                                <ChevronsLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => shiftMonth(-1)}
                                aria-label="Previous month"
                                title="Previous month"
                                className="p-1 rounded-[2px] hover:bg-[#1f2937] text-[#d6dce6] cursor-pointer"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <span className="font-semibold text-[#eef2f6]">
                              {MONTH_LABELS[calView.month]} {calView.year}
                              {monthDates.length > 0 && (
                                <span className="ml-1.5 font-mono text-[10px] text-[#e59a24]">
                                  ({monthDates.length})
                                </span>
                              )}
                            </span>
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => shiftMonth(1)}
                                aria-label="Next month"
                                title="Next month"
                                className="p-1 rounded-[2px] hover:bg-[#1f2937] text-[#d6dce6] cursor-pointer"
                              >
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => shiftMonth(12)}
                                aria-label="Next year"
                                title="Next year"
                                className="p-1 rounded-[2px] hover:bg-[#1f2937] text-[#8c9aad] hover:text-[#eef2f6] cursor-pointer"
                              >
                                <ChevronsRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-7 gap-0.5 text-center text-[9.5px] font-mono text-[#667589]">
                            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                              <span key={d} className="py-0.5">{d}</span>
                            ))}
                          </div>

                          <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] font-mono">
                            {cells.map((dayNum, idx) => {
                              if (dayNum === null) return <span key={`e-${idx}`} />;
                              const iso = `${calView.year}-${String(calView.month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                              const match = scenesByDay.get(iso);
                              const isSelected = iso === activeDay;
                              return (
                                <button
                                  key={iso}
                                  type="button"
                                  disabled={!match}
                                  onClick={() => {
                                    if (match) {
                                      onSelectScene(match);
                                      setCalendarOpen(false);
                                    }
                                  }}
                                  className={`relative py-1 rounded-[2px] transition-colors ${
                                    isSelected
                                      ? 'bg-[#e59a24] text-[#0a0d12] font-bold cursor-pointer'
                                      : match
                                        ? 'bg-[#18202b] text-[#eef2f6] hover:bg-[#252f3d] cursor-pointer'
                                        : 'text-[#4c5868] cursor-default'
                                  }`}
                                >
                                  {dayNum}
                                  {match && !isSelected && (
                                    <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 bg-[#e59a24]" />
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          <div className="pt-1.5 border-t border-[#1c2430] flex items-center justify-between text-[10px]">
                            <span className="text-[#667589]">
                              Amber dots indicate loaded passes
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setCalendarOpen(false);
                                onShowLatestDate();
                              }}
                              disabled={findingLatestDate}
                              className="text-[#e59a24] hover:underline font-medium cursor-pointer disabled:opacity-50"
                            >
                              Show latest date
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                    </>
                  ) : (
                    <div className="space-y-2 bg-[#0c1016] border border-[#e59a24]/40 rounded-[2px] p-2">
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
                            className="w-full bg-[#18202b] border border-[#283240] rounded-[2px] px-1.5 py-1 text-[10.5px] font-mono text-slate-100 focus:outline-none focus:border-[#e59a24]"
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
                            className="w-full bg-[#18202b] border border-[#283240] rounded-[2px] px-1.5 py-1 text-[10.5px] font-mono text-slate-100 focus:outline-none focus:border-[#e59a24]"
                          />
                        </label>
                      </div>

                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="text-[#e59a24] font-medium truncate">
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
                                className={`px-1.5 py-0.5 rounded-[2px] font-mono border transition cursor-pointer ${
                                  activeSpan
                                    ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                                    : 'bg-[#18202b] border-[#252f3d] text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                ±{span}d
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {primaryMosaicTiles.length > 0 && (
                        <div className="space-y-0.5 max-h-20 overflow-y-auto pt-0.5 border-t border-[#1c2430]">
                          {primaryMosaicTiles.map((tile, idx) => (
                            <div
                              key={tile.scene.id}
                              className="flex items-center justify-between text-[9.5px] font-mono text-slate-300"
                            >
                              <span className="truncate">
                                <span className="text-[#e59a24]">#{idx + 1}</span> WRS{' '}
                                {tile.scene.properties['landsat:wrs_path']}/
                                {tile.scene.properties['landsat:wrs_row']}
                              </span>
                              <span className="text-slate-400 shrink-0">
                                {tile.scene.properties.datetime.slice(0, 10)},{' '}
                                {tile.scene.properties.platform === 'LANDSAT_9' ? 'L9' : 'L8'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Cloud cover filter (daytime passes only; nighttime L1GT has no cloud metadata) */}
                  {(filters.orbitMode === 'day-only' ||
                    (activeScene.properties['view:sun_elevation'] ?? -1) >= 0) && (
                    <div
                      title="Filter daytime stepped dates, calendar passes, and searches by maximum optical cloud cover"
                      className="flex items-center gap-2 px-2 py-1.5 bg-[#0c1016] border border-[#252f3d] rounded-[2px]"
                    >
                      <Cloud className="w-3.5 h-3.5 text-[#8c9aad] shrink-0" />
                      <span className="text-[10.5px] font-medium text-[#9aa7b8] whitespace-nowrap shrink-0">
                        Max Cloud
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={filters.maxCloudCover}
                        onChange={(e) =>
                          onChangeFilters({
                            ...filters,
                            maxCloudCover: Number(e.target.value),
                          })
                        }
                        aria-label="Maximum cloud cover filter"
                        className="flex-1 min-w-0 accent-[#e59a24] cursor-pointer"
                      />
                      <span className="w-10 text-right font-mono text-[10.5px] tabular-nums whitespace-nowrap shrink-0 text-[#e59a24]">
                        {filters.maxCloudCover >= 100 ? 'Any' : `≤${filters.maxCloudCover}%`}
                      </span>
                    </div>
                  )}

                  {/* Visualise toolbar */}
                  <div className="grid grid-cols-6 gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSaveCurrentPin();
                        setPinSavedFlash(true);
                        setTimeout(() => setPinSavedFlash(false), 1200);
                      }}
                      title="Add to Pins"
                      className={`py-1.5 rounded-[2px] border flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer ${
                        pinSavedFlash || isActiveScenePinned
                          ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                          : 'bg-[#18202b] border-[#252f3d] hover:border-[#364457] text-slate-300'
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
                      className={`py-1.5 rounded-[2px] border flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer ${
                        showEffects
                          ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                          : 'bg-[#18202b] border-[#252f3d] hover:border-[#364457] text-slate-300'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>{showEffects ? 'Layers' : 'Effects'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={onAddActiveSceneToCompare}
                      title="Add to Compare"
                      className="py-1.5 rounded-[2px] border bg-[#18202b] border-[#252f3d] hover:border-[#e59a24]/60 text-slate-300 hover:text-[#e59a24] flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>Compare</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onZoomToScene(activeScene)}
                      title="Zoom to tile"
                      className="py-1.5 rounded-[2px] border bg-[#18202b] border-[#252f3d] hover:border-[#364457] text-slate-300 flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>Zoom</span>
                    </button>

                    <button
                      type="button"
                      onClick={onToggleImageryLayer}
                      title={showImageryLayer ? 'Hide layer' : 'Show layer'}
                      className={`py-1.5 rounded-[2px] border flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer ${
                        !showImageryLayer
                          ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                          : 'bg-[#18202b] border-[#252f3d] hover:border-[#364457] text-slate-300'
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
                      className={`py-1.5 rounded-[2px] border flex flex-col items-center justify-center gap-0.5 text-[9.5px] transition cursor-pointer ${
                        shareCopiedFlash
                          ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                          : 'bg-[#18202b] border-[#252f3d] hover:border-[#e59a24]/60 text-slate-300 hover:text-[#e59a24]'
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
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#e59a24] hover:text-[#e59a24] cursor-pointer"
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
                      <div className="border-b border-[#252f3d] pb-3.5 space-y-2">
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
                                className={`p-1.5 rounded-[2px] border text-left transition cursor-pointer ${
                                  colormap === cm
                                    ? 'border-[#e59a24] bg-[#1c2430]'
                                    : 'border-[#252f3d] bg-[#141a23] hover:border-[#283240]'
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

                    <div className="border-b border-[#252f3d] pb-3.5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Calibration &amp; Effects
                        </span>
                        <button
                          type="button"
                          onClick={onAutoStretch}
                          className="flex items-center gap-1 px-2 py-1 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#2b3646] text-[#e59a24] text-[10px] font-semibold transition cursor-pointer"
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
                              {formatRangeVal(minVal)}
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
                                Number(Math.min(v, maxVal - sliderStep).toFixed(4)),
                                maxVal
                              );
                            }}
                            className="w-full accent-[#e59a24] cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[11px] mb-0.5">
                            <span className="text-slate-400">
                              Max ({presetMeta.unit})
                            </span>
                            <span className="font-mono text-slate-200">
                              {formatRangeVal(maxVal)}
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
                                Number(Math.max(v, minVal + sliderStep).toFixed(4))
                              );
                            }}
                            className="w-full accent-[#e59a24] cursor-pointer"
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
                              min={0.25}
                              max={2.4}
                              step={0.05}
                              value={gamma}
                              onChange={(e) =>
                                onChangeGamma(Number(e.target.value))
                              }
                              className="w-full accent-[#e59a24] cursor-pointer"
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
                              className="w-full accent-[#e59a24] cursor-pointer"
                            />
                          </div>
                        </div>

                        <div className="pt-1.5">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                            <span>Blend Mode</span>
                            <span className="font-mono text-slate-300 capitalize">
                              {blendMode}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1 text-[10px]">
                            {(
                              [
                                { id: 'normal', label: 'Normal', tip: 'Standard alpha compositing over basemap' },
                                { id: 'screen', label: 'Screen', tip: 'Lifts bright lights/flares over basemap without darkening it' },
                                { id: 'additive', label: 'Add', tip: 'Pure additive glow — adds night radiance directly onto basemap' },
                                { id: 'multiply', label: 'Multiply', tip: 'Multiplies raster tones onto daytime satellite or terrain basemap' },
                              ] as const
                            ).map((bm) => (
                              <button
                                key={bm.id}
                                type="button"
                                title={bm.tip}
                                onClick={() => onChangeBlendMode(bm.id)}
                                className={`py-1 rounded-[2px] border font-medium transition cursor-pointer ${
                                  blendMode === bm.id
                                    ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                                    : 'bg-[#11161d] border-[#252f3d] text-slate-300 hover:border-[#364457]'
                                }`}
                              >
                                {bm.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="pt-1.5 border-t border-[#1c2430]">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1.5">
                            <span>Upsampling (Resampling)</span>
                            <span className="font-mono text-[#e59a24]">
                              {upsampling === 'bicubic' ? 'Catmull-Rom 2×' : 'Nearest'}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => onChangeUpsampling('bicubic')}
                              title="Smooth 2× Catmull-Rom interpolation for cleaner thermal gradients"
                              className={`py-1.5 px-2 rounded-[2px] text-[11px] font-medium border transition cursor-pointer ${
                                upsampling === 'bicubic'
                                  ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                                  : 'bg-[#0c1016] border-[#252f3d] text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Bicubic (Smooth 2×)
                            </button>
                            <button
                              type="button"
                              onClick={() => onChangeUpsampling('nearest')}
                              title="Raw nearest-neighbour 30 m pixel grid without interpolation"
                              className={`py-1.5 px-2 rounded-[2px] text-[11px] font-medium border transition cursor-pointer ${
                                upsampling === 'nearest'
                                  ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                                  : 'bg-[#0c1016] border-[#252f3d] text-slate-400 hover:text-slate-200'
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
                      <div className="border-b border-[#252f3d] pb-3.5 space-y-2.5">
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
                              className="rounded-[2px] accent-[#e59a24]"
                            />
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
                            className="w-6 h-5 rounded-[2px] cursor-pointer bg-transparent border-0"
                          />
                        </div>

                        {thresholdMask.enabled && (
                          <div className="space-y-1.5">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-slate-400">
                                Highlight Pixels &ge;
                              </span>
                              <span className="font-mono font-semibold text-[#e59a24]">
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
                              className="w-full accent-[#e59a24] cursor-pointer"
                            />
                            {stats && (
                              <div className="text-[11px] bg-[#18202b] border border-[#2b3646] rounded-[2px] px-2 py-1 text-[#e59a24] font-mono flex justify-between">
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

                    <div className="border-b border-[#252f3d] pb-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          {aoiBbox ? 'AOI Histogram' : 'Scene Distribution'}
                        </span>
                        <div className="flex items-center gap-1">
                          {aoiBbox && (
                            <button
                              type="button"
                              onClick={onClearAoi}
                              className="px-1.5 py-0.5 rounded-[2px] bg-[#2a1517] text-[#d9534f] text-[10px] flex items-center gap-1 hover:bg-[#3a1b1e] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              <span>Clear AOI</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={onToggleDrawAoi}
                            className={`px-2 py-1 rounded-[2px] text-[10px] font-semibold flex items-center gap-1 border transition cursor-pointer ${
                              drawingAoi
                                ? 'bg-[#e59a24] text-[#0a0d12] border-[#e59a24]'
                                : 'bg-[#1c2430] hover:bg-[#252f3d] text-slate-200 border-[#283240]'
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
                  /* Layers list */
                  <div className="space-y-2">
                    {isCustomCogScene(activeScene) ? (
                      <div className="rounded-[2px] bg-[#0e2024] border border-[#2dd4bf]/45 border-l-2 border-l-[#2dd4bf] px-2.5 py-2 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#2dd4bf]">
                            Custom User COG
                          </span>
                          <span className="text-[9.5px] font-mono text-[#99f6e4]">
                            {activeScene?.properties.region ?? 'Direct HTTP Range'}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-slate-300 leading-snug truncate">
                          {activeScene?.properties.title ?? activeScene?.id}
                        </p>
                      </div>
                    ) : isSentinel2Scene(activeScene) ? (
                      <div className="rounded-[2px] bg-[#0e2024] border border-[#2dd4bf]/45 border-l-2 border-l-[#2dd4bf] px-2.5 py-2 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#2dd4bf]">
                            ESA Sentinel-2A Nighttime
                          </span>
                          <span className="text-[9.5px] font-mono text-[#99f6e4]">
                            10–20 m · Radiance
                          </span>
                        </div>
                        <p className="text-[10.5px] text-slate-300 leading-snug">
                          Experimental Dec 2025 campaign (visible + SWIR, W/m²/sr/µm). No thermal TIRS bands — distinct from Landsat 8/9.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-[2px] bg-[#161b22] border border-[#252f3d] border-l-2 border-l-[#e59a24] px-2.5 py-1.5 flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#e59a24]">
                          NASA/USGS Landsat 8/9
                        </span>
                        <span className="text-[9.5px] font-mono text-slate-400">
                          30 m OLI · 100 m TIRS
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold uppercase tracking-wider text-slate-400">
                        Layers
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleShowEffects(true)}
                        className="text-[#e59a24] hover:text-[#f0a830] font-medium cursor-pointer"
                      >
                        Effects &amp; Calibration →
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {(isDirectHttpCogScene(activeScene) ? S2_PRESET_ORDER : PRESET_ORDER).map((id) => {
                        const meta = VISUALIZATION_PRESETS[id];
                        const selected = preset === id;
                        return (
                          <div
                            key={id}
                            className={`rounded-[2px] border transition ${
                              selected
                                ? 'bg-[#18202b] border-[#e59a24]/70'
                                : 'bg-[#141a23] border-[#252f3d] hover:border-[#283240]'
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
                                  {meta.bands.join(', ')}
                                </div>
                              </div>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#0a0d12] text-slate-300 shrink-0">
                                {meta.unit}
                              </span>
                            </button>

                            {selected && (
                              <div className="px-3 pb-2.5 pt-1 border-t border-[#1c2430] space-y-2">
                                <p className="text-[11px] text-slate-300 leading-snug">
                                  {meta.description}
                                </p>

                                {id === 'custom-math' && (
                                  <div className="rounded-[2px] bg-[#0c1016] border border-[#252f3d] p-2 space-y-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10.5px] font-semibold text-[#e59a24]">
                                        Custom Script Mode
                                      </span>
                                      <div className="flex rounded-[2px] overflow-hidden border border-[#283240] text-[10px]">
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
                                              ? 'bg-[#e59a24] text-[#0a0d12] font-semibold'
                                              : 'bg-[#18202b] text-slate-400'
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
                                              ? 'bg-[#e59a24] text-[#0a0d12] font-semibold'
                                              : 'bg-[#18202b] text-slate-400'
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
                                              className="w-full bg-[#18202b] border border-[#283240] rounded-[2px] px-1 py-1 text-slate-200"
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
                                            className="w-full bg-[#18202b] border border-[#283240] rounded-[2px] px-1.5 py-1 text-slate-200"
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
                                            className="w-full bg-[#18202b] border border-[#283240] rounded-[2px] px-1.5 py-1 text-slate-200"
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
                                    className="text-[11px] font-medium text-[#e59a24] hover:text-[#e59a24] flex items-center gap-1 cursor-pointer"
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
            {/* Compare header actions */}
            <div className="border-b border-[#252f3d] pb-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-300">
                  Compare mode:
                </span>
                <div className="grid grid-cols-2 rounded-[2px] bg-[#0a0d12] border border-[#252f3d] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => onChangeCompareMode('split')}
                    title="Drag a vertical swipe curtain between left and right imagery"
                    className={`px-2.5 py-1 rounded-[2px] transition cursor-pointer ${
                      compareMode === 'split'
                        ? 'bg-[#e59a24]/15 text-[#e59a24] border border-[#e59a24]/60'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Split
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeCompareMode('opacity')}
                    title="Cross-fade transparency between the two comparison layers"
                    className={`px-2.5 py-1 rounded-[2px] transition cursor-pointer ${
                      compareMode === 'opacity'
                        ? 'bg-[#e59a24]/15 text-[#e59a24] border border-[#e59a24]/60'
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
                  className="px-2 py-1 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-40 border border-[#283240] text-slate-200 cursor-pointer"
                >
                  Add all pins ({savedPins.length})
                </button>
                <button
                  type="button"
                  onClick={onClearCompareQueue}
                  disabled={compareQueue.length === 0 && !swipeEnabled}
                  className="px-2 py-1 rounded-[2px] bg-[#18202b] hover:bg-[#2a1517] disabled:opacity-40 border border-[#283240] hover:border-[#d9534f]/60 text-slate-300 hover:text-[#f3b3b1] cursor-pointer"
                >
                  Remove all
                </button>
                <button
                  type="button"
                  onClick={onToggleSwipe}
                  className={`ml-auto px-2.5 py-1 rounded-[2px] font-semibold cursor-pointer border ${
                    swipeEnabled
                      ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                      : 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12] hover:bg-[#f0a830]'
                  }`}
                >
                  {swipeEnabled ? 'Comparing Live' : 'Enable Compare'}
                </button>
              </div>
            </div>

            {/* Right-side source picker */}
            <div className="border-b border-[#252f3d] pb-3 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-slate-400">
                  Comparison Source
                </span>
                {compareLoading && (
                  <span className="font-mono text-[10px] text-[#e59a24]">
                    Streaming COG…
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => onChangeJuxtaposeMode('landsat-day-pass')}
                  title="Auto-match the nearest cloud-free daytime Landsat 8/9 pass (or composite)"
                  className={`py-1.5 px-1.5 rounded-[2px] border font-medium transition cursor-pointer ${
                    juxtaposeMode === 'landsat-day-pass' && swipeEnabled
                      ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                      : 'bg-[#18202b] border-[#252f3d] text-slate-300 hover:border-[#283240]'
                  }`}
                >
                  Nearest Day L8/9
                </button>
                <button
                  type="button"
                  onClick={() => onChangeJuxtaposeMode('dual-night-spectral')}
                  title="Compare two different spectral band presets of the same nighttime scene"
                  className={`py-1.5 px-1.5 rounded-[2px] border font-medium transition cursor-pointer ${
                    juxtaposeMode === 'dual-night-spectral' && swipeEnabled
                      ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                      : 'bg-[#18202b] border-[#252f3d] text-slate-300 hover:border-[#283240]'
                  }`}
                >
                  Dual Spectral
                </button>
                <button
                  type="button"
                  onClick={onAddEsriDayToCompare}
                  title="Compare against high-resolution Esri World Imagery daytime satellite basemap"
                  className={`py-1.5 px-1.5 rounded-[2px] border font-medium transition cursor-pointer ${
                    juxtaposeMode === 'esri-day-satellite' && swipeEnabled
                      ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                      : 'bg-[#18202b] border-[#252f3d] text-slate-300 hover:border-[#283240]'
                  }`}
                >
                  Esri Day Sat
                </button>
              </div>

              {juxtaposeMode === 'cross-sensor-night' && (
                <div className="rounded-[2px] bg-[#0e2024] border border-[#2dd4bf]/45 p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="font-semibold uppercase tracking-wider text-[#2dd4bf]">
                      Cross-Sensor Night Compare
                    </span>
                    <span className="font-mono text-[9.5px] text-slate-300">
                      L8/9 ↔ S2A
                    </span>
                  </div>
                  <div className="text-[10.5px] text-slate-300 leading-snug space-y-0.5">
                    <div>
                      <span className="font-mono text-[#e59a24]">LEFT:</span>{' '}
                      Landsat 8/9 (30 m SWIR + 100 m TIRS)
                    </div>
                    <div>
                      <span className="font-mono text-[#2dd4bf]">RIGHT:</span>{' '}
                      ESA Sentinel-2A (10 m Lights + 20 m SWIR)
                    </div>
                  </div>
                  {isSentinel2Scene(compareScene) && (
                    <div className="space-y-1 pt-1 border-t border-[#1c343a]">
                      <div className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">
                        Right Curtain (Sentinel-2A Layer)
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {S2_PRESET_ORDER.map((s2Id) => (
                          <button
                            key={s2Id}
                            type="button"
                            onClick={() => onChangeComparePreset(s2Id)}
                            className={`py-1 px-1.5 rounded-[2px] border text-[10px] font-medium transition cursor-pointer ${
                              comparePreset === s2Id
                                ? 'bg-[#2dd4bf]/15 border-[#2dd4bf]/70 text-[#2dd4bf]'
                                : 'bg-[#11161d] border-[#252f3d] text-slate-300 hover:border-[#2dd4bf]/40'
                            }`}
                          >
                            {VISUALIZATION_PRESETS[s2Id].shortLabel.replace('S2 ', '')}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {juxtaposeMode === 'landsat-day-pass' && (
                <div className="space-y-2 pt-1">
                  {/* Auto-Composite vs Single Scene mode switch */}
                  <div className="grid grid-cols-2 rounded-[2px] bg-[#0a0d12] border border-[#252f3d] p-0.5 text-[10.5px] font-medium">
                    <button
                      type="button"
                      onClick={() => onToggleAutoComposite(true)}
                      title="Automatically mosaic adjacent descending daytime WRS-2 tiles so the comparison covers the entire LHS nighttime swath"
                      className={`py-1 px-2 rounded-[2px] transition cursor-pointer ${
                        autoCompositeDaytime
                          ? 'bg-[#e59a24]/15 text-[#e59a24] border border-[#e59a24]/60'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      Auto-Composite
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleAutoComposite(false)}
                      title="Use only a single daytime Landsat scene"
                      className={`py-1 px-2 rounded-[2px] transition cursor-pointer ${
                        !autoCompositeDaytime
                          ? 'bg-[#e59a24]/15 text-[#e59a24] border border-[#e59a24]/60'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      Single Scene
                    </button>
                  </div>

                  {compareCompositeInfo && compareCompositeInfo.tiles.length > 0 && (
                    <div className="rounded-[2px] bg-[#0c1016] border border-[#252f3d] p-2 space-y-1.5 text-[10px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-[#e59a24]">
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
                          <div className="text-[9.5px] text-[#e59a24] font-mono">
                            1 tile: {compareCompositeInfo.singleTileCoveragePct}% → Mosaic:{' '}
                            {compareCompositeInfo.compositeCoveragePct}% of LHS WRS{' '}
                            {compareCompositeInfo.lhsWrs} swath
                          </div>
                        )}

                      {autoCompositeDaytime && (
                        <div className="space-y-1 pt-0.5 border-t border-[#1c2430]">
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
                                  <span className="text-[#e59a24]">
                                    #{idx + 1}
                                  </span>{' '}
                                  {wrs}, {dt} ({deltaStr})
                                </span>
                                <span className="shrink-0 text-slate-400">
                                  {ccStr}, {sat}, {epsg}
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
                          className="flex-1 min-w-0 bg-[#0a0d12] border border-[#283240] rounded-[2px] px-2 py-1 text-[11px] font-mono text-[#eef2f6]"
                        >
                          {/* Chronological for display; daytimeCandidates itself stays best-match-first */}
                          {[...daytimeCandidates]
                            .sort(
                              (a, b) =>
                                a.properties.datetime
                                  .slice(0, 10)
                                  .localeCompare(b.properties.datetime.slice(0, 10)) ||
                                `${a.properties['landsat:wrs_path']}/${a.properties['landsat:wrs_row']}`.localeCompare(
                                  `${b.properties['landsat:wrs_path']}/${b.properties['landsat:wrs_row']}`
                                )
                            )
                            .map((c) => {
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
                                {deltaStr}, {wrs}, {ccStr}, {sat}
                              </option>
                            );
                          })}
                        </select>
                        <button
                          type="button"
                          onClick={onAutoFindDaytime}
                          disabled={findingDaytime}
                          title="Re-match swath-covering daytime Landsat 8/9 mosaic"
                          className="p-1.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-40 border border-[#283240] text-[#e59a24] cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={onAutoFindDaytime}
                        disabled={findingDaytime}
                        className="flex-1 py-1 px-2 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] text-[#0a0d12] text-[11px] font-semibold cursor-pointer"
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
                    className="w-full bg-[#0a0d12] border border-[#283240] rounded-[2px] px-2 py-1 text-[11px] text-slate-100"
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
                  className="w-full bg-[#0a0d12] border border-[#283240] rounded-[2px] px-2 py-1 text-[11px] text-[#eef2f6]"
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

            {/* Split position / opacity slider */}
            {swipeEnabled && (
              <div className="rounded-[2px] bg-[#141a23] border border-[#252f3d] p-2.5 space-y-2">
                {compareMode === 'split' ? (
                  <>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#e59a24]">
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
                      className="w-full accent-[#e59a24] cursor-pointer"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeSwipePct(50)}
                        className="px-2 py-1 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#283240] text-[10px] font-mono text-slate-200 flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>50 / 50</span>
                      </button>
                      <button
                        type="button"
                        onClick={onToggleAutoSweep}
                        className={`px-2 py-1 rounded-[2px] border text-[10px] font-medium flex items-center gap-1 cursor-pointer ${
                          autoSweep
                            ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24]'
                            : 'bg-[#18202b] hover:bg-[#202a38] border-[#283240] text-slate-200'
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
                      <span className="font-semibold text-[#e59a24]">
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
                      className="w-full accent-[#e59a24] cursor-pointer"
                    />
                  </>
                )}
              </div>
            )}

            {/* Compared layer list */}
            {compareQueue.length === 0 ? (
              <div className="p-4 rounded-[2px] bg-[#141a23] border border-[#252f3d] text-center space-y-2">
                <p className="text-xs text-slate-300">
                  No layers queued for comparison yet. Click{' '}
                  <span className="text-[#e59a24] font-semibold">
                    ⇄ Add to compare
                  </span>{' '}
                  on any Highlight, Pin, or active layer.
                </p>
                {activeScene && (
                  <button
                    type="button"
                    onClick={onAddActiveSceneToCompare}
                    className="px-3 py-1.5 rounded-[2px] bg-[#1c2430] hover:bg-[#252f3d] text-xs font-medium text-[#e59a24] cursor-pointer"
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
                    className="border-b border-[#252f3d] pb-3 flex items-center gap-2.5"
                  >
                    <div className="w-11 h-11 rounded-[2px] bg-[#0a0d12] border border-[#252f3d] shrink-0 overflow-hidden flex items-center justify-center">
                      {item.thumbnailUrl ? (
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      ) : item.kind === 'esri-day' ||
                        (item.scene?.properties['view:sun_elevation'] ?? -1) >=
                          0 ? (
                        <Sun className="w-4 h-4 text-[#7ea8be]" />
                      ) : (
                        <Moon className="w-4 h-4 text-[#e59a24]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px] font-mono uppercase px-1 rounded-[2px] bg-[#1c2430] text-[#e59a24]">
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
                        className="p-1 rounded-[2px] hover:bg-[#202a38] disabled:opacity-30 text-slate-400 hover:text-slate-100 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === compareQueue.length - 1}
                        onClick={() => onMoveCompareItem(item.id, 1)}
                        title="Move down"
                        className="p-1 rounded-[2px] hover:bg-[#202a38] disabled:opacity-30 text-slate-400 hover:text-slate-100 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveCompareItem(item.id)}
                        title="Remove from compare"
                        className="p-1 rounded-[2px] hover:bg-[#2a1517] text-slate-400 hover:text-[#d9534f] cursor-pointer"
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
            {/* Pins header actions */}
            <div className="space-y-1.5 pb-2 border-b border-[#252f3d] text-[11px]">
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  disabled={!activeScene}
                  onClick={onSaveCurrentPin}
                  title="Bookmark current scene, spectral preset, stretch, and camera position"
                  className="px-2.5 py-1 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] disabled:opacity-40 text-[#0a0d12] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Pin Current</span>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={savedPins.length === 0}
                    onClick={onAddAllPinsToCompare}
                    title="Send all saved pins to the Compare queue"
                    className="px-2 py-1 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-40 border border-[#283240] text-slate-200 cursor-pointer"
                  >
                    Compare all
                  </button>
                  <button
                    type="button"
                    disabled={savedPins.length === 0}
                    onClick={onClearPins}
                    title="Remove all saved pins"
                    className="px-2 py-1 rounded-[2px] bg-[#18202b] hover:bg-[#2a1517] disabled:opacity-40 border border-[#283240] hover:border-[#d9534f]/60 text-slate-300 hover:text-[#f3b3b1] cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {/* Export / Import Saved Pins JSON */}
              <div className="flex items-center justify-between gap-1.5 text-[10.5px]">
                <span className="text-[#8c9aad]">
                  {pinTransferNote ?? `${savedPins.length} saved pin${savedPins.length === 1 ? '' : 's'}`}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={savedPins.length === 0}
                    onClick={() => {
                      const payload = {
                        app: 'NightSight',
                        version: 1,
                        exportedAt: new Date().toISOString(),
                        pins: savedPins,
                      };
                      const blob = new Blob([JSON.stringify(payload, null, 2)], {
                        type: 'application/json',
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `nightsight-pins-${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                      setPinTransferNote(`Exported ${savedPins.length} pin${savedPins.length === 1 ? '' : 's'}`);
                      window.setTimeout(() => setPinTransferNote(null), 2500);
                    }}
                    title="Export saved pins to a JSON file for backup or sharing"
                    className="px-2 py-0.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-40 border border-[#283240] text-slate-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>Export</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => pinFileInputRef.current?.click()}
                    title="Import saved pins from a NightSight JSON file"
                    className="px-2 py-0.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#283240] text-slate-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Import</span>
                  </button>
                  <input
                    ref={pinFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      void file.text().then((text) => {
                        try {
                          const parsed = JSON.parse(text) as unknown;
                          const rawList = Array.isArray(parsed)
                            ? parsed
                            : parsed && typeof parsed === 'object' && Array.isArray((parsed as { pins?: unknown }).pins)
                              ? (parsed as { pins: unknown[] }).pins
                              : null;
                          if (!rawList) throw new Error('Invalid format');
                          const valid = rawList.filter(
                            (p): p is SavedPin =>
                              Boolean(
                                p &&
                                  typeof p === 'object' &&
                                  typeof (p as SavedPin).id === 'string' &&
                                  typeof (p as SavedPin).title === 'string' &&
                                  (p as SavedPin).scene &&
                                  typeof (p as SavedPin).scene.id === 'string'
                              )
                          );
                          const added = onImportPins?.(valid) ?? 0;
                          setPinTransferNote(
                            added > 0
                              ? `Imported ${added} pin${added === 1 ? '' : 's'}`
                              : 'No new pins in file'
                          );
                        } catch {
                          setPinTransferNote('Invalid pins JSON file');
                        }
                        window.setTimeout(() => setPinTransferNote(null), 3000);
                      });
                    }}
                  />
                </div>
              </div>
            </div>

            {savedPins.length === 0 ? (
              <div className="p-5 rounded-[2px] bg-[#141a23] border border-[#252f3d] text-center space-y-2">
                <Bookmark className="w-6 h-6 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-300">
                  No pins saved yet. Save the current visualisation state from the{' '}
                  <span className="text-[#e59a24] font-semibold">
                    Visualise
                  </span>{' '}
                  tab or click <span className="text-[#e59a24]">Pin Current</span>.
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
                    onOpenTimeSeries={() => onOpenPinTimeSeries(pin)}
                    onRemove={() => onRemovePin(pin.id)}
                    onRename={(next) => onRenamePin(pin.id, next)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer: attribution, About, Feedback */}
      <div className="px-3.5 py-2 bg-[#0c1016] border-t border-[#252f3d] flex items-center justify-between text-[11px] text-[#667589] shrink-0">
        <span
          title={
            isCustomCogScene(activeScene)
              ? 'User-supplied Cloud-Optimised GeoTIFF streamed directly in WebGL2'
              : isSentinel2Scene(activeScene) || isSentinel2Scene(compareScene)
                ? 'Contains modified Copernicus Sentinel data 2025 (ESA Sentinel-2A Dec 2025 Nighttime Campaign) & USGS Landsat C2 L1'
                : 'USGS Landsat Collection 2 (C2) Level-1 (L1): calibrated top-of-atmosphere radiance & thermal bands (Level-2 surface reflectance is daytime-only)'
          }
          className="font-mono text-[10.5px] cursor-help truncate"
        >
          {isCustomCogScene(activeScene)
            ? 'Custom COG · NightSight'
            : isSentinel2Scene(activeScene) || isSentinel2Scene(compareScene)
              ? 'Copernicus Sentinel 2025 · USGS L8/9'
              : 'USGS Landsat C2 L1'}
        </span>
        <div className="flex items-center gap-3">
          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              title="Keyboard shortcuts (?)"
              className="text-[#8c9aad] hover:text-[#eef2f6] font-mono transition-colors cursor-pointer"
            >
              ?
            </button>
          )}
          {onOpenAbout && (
            <button
              type="button"
              onClick={onOpenAbout}
              className="text-[#8c9aad] hover:text-[#eef2f6] transition-colors cursor-pointer"
            >
              About
            </button>
          )}
          {onOpenFeedback && (
            <button
              type="button"
              onClick={onOpenFeedback}
              className="text-[#8c9aad] hover:text-[#e59a24] transition-colors cursor-pointer"
            >
              Feedback
            </button>
          )}
        </div>
      </div>
    </aside>
  );

  if (isMobile) {
    return (
      <>
        <div
          className="fixed inset-0 z-35 bg-black/65"
          onClick={onToggleCollapse}
          aria-hidden="true"
        />
        {sidebarBody}
      </>
    );
  }

  return sidebarBody;
};

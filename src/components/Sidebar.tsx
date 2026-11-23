import React from 'react';
import {
  Search,
  ListFilter,
  Sliders,
  Moon,
  Sun,
  Compass,
  Calendar,
  MapPin,
  Eye,
  SplitSquareHorizontal,
  Maximize2,
  Wand2,
  Flame,
  Thermometer,
  Crop,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  AlertTriangle,
} from 'lucide-react';
import type {
  BandKey,
  ColormapName,
  CustomMathConfig,
  OrbitMode,
  RasterStats,
  SearchFilters,
  StacItem,
  ThresholdMaskConfig,
  VisualizationPresetId,
} from '../types/landsat';
import { BAND_METADATA, VISUALIZATION_PRESETS } from '../constants/basemaps';
import { NIGHTTIME_HOTSPOTS, type NighttimeHotspot } from '../constants/hotspots';
import { COLORMAP_LABELS, getColormapCssGradient } from '../utils/colormaps';
import { getBrowseThumbnailProxyUrl } from '../services/stacService';
import { HistogramChart } from './HistogramChart';

export type SidebarTab = 'discover' | 'results' | 'visualize';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: SidebarTab;
  onChangeTab: (tab: SidebarTab) => void;
  filters: SearchFilters;
  onChangeFilters: (next: SearchFilters) => void;
  onSearchMapView: () => void;
  onSelectHotspot: (hs: NighttimeHotspot) => void;
  onOpenCaseStudy: () => void;
  searching: boolean;
  searchError: string | null;
  totalMatched: number | null;
  results: StacItem[];
  renderedThumbs: Record<string, string>;
  activeScene: StacItem | null;
  compareScene: StacItem | null;
  onSelectScene: (item: StacItem) => void;
  onCompareWithScene: (item: StacItem) => void;
  onZoomToScene: (item: StacItem) => void;
  // Visualize props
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
  thresholdMask: ThresholdMaskConfig;
  onChangeThresholdMask: (next: ThresholdMaskConfig) => void;
  customMath: CustomMathConfig;
  onChangeCustomMath: (next: CustomMathConfig) => void;
  stats: RasterStats | null;
  drawingAoi: boolean;
  onToggleDrawAoi: () => void;
  aoiBbox: [number, number, number, number] | null;
  onClearAoi: () => void;
}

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
  'swir-fire',
  'swir-thermal-fusion',
  'custom-math',
];

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  activeTab,
  onChangeTab,
  filters,
  onChangeFilters,
  onSearchMapView,
  onSelectHotspot,
  onOpenCaseStudy,
  searching,
  searchError,
  totalMatched,
  results,
  renderedThumbs,
  activeScene,
  compareScene,
  onSelectScene,
  onCompareWithScene,
  onZoomToScene,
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
  thresholdMask,
  onChangeThresholdMask,
  customMath,
  onChangeCustomMath,
  stats,
  drawingAoi,
  onToggleDrawAoi,
  aoiBbox,
  onClearAoi,
}) => {
  if (collapsed) {
    return (
      <div className="absolute top-3 left-3 z-20 flex flex-col gap-1.5 bg-[#0b101d]/95 border border-slate-700/80 rounded-lg p-1.5 shadow-xl backdrop-blur">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand EO Browser Panel"
          className="p-2 rounded-md hover:bg-slate-800 text-slate-200 transition cursor-pointer"
        >
          <PanelLeftOpen className="w-4 h-4 text-cyan-400" />
        </button>
        <button
          type="button"
          onClick={() => {
            onToggleCollapse();
            onChangeTab('discover');
          }}
          title="Discover & Search"
          className={`p-2 rounded-md transition cursor-pointer ${
            activeTab === 'discover' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:bg-slate-800'
          }`}
        >
          <Search className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            onToggleCollapse();
            onChangeTab('results');
          }}
          title="Results"
          className={`p-2 rounded-md transition cursor-pointer ${
            activeTab === 'results' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:bg-slate-800'
          }`}
        >
          <ListFilter className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            onToggleCollapse();
            onChangeTab('visualize');
          }}
          title="Visualize & Calibrate"
          className={`p-2 rounded-md transition cursor-pointer ${
            activeTab === 'visualize' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:bg-slate-800'
          }`}
        >
          <Sliders className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const presetMeta = VISUALIZATION_PRESETS[preset];
  const sliderBounds: [number, number] =
    preset === 'thermal-b10' || preset === 'thermal-b11' || preset === 'swir-thermal-fusion'
      ? [-60, 120]
      : preset === 'split-window'
        ? [-15, 20]
        : preset === 'custom-math' && customMath.mode === 'index'
          ? [-1, 1]
          : [0, 65535];

  const sliderStep =
    preset === 'custom-math' && customMath.mode === 'index'
      ? 0.02
      : preset === 'swir-fire' ||
          preset === 'true-color' ||
          (preset === 'custom-math' && customMath.mode === 'rgb')
        ? 100
        : 0.5;

  return (
    <aside className="w-[375px] shrink-0 h-full bg-[#0b101d] border-r border-slate-800/90 flex flex-col z-20 shadow-2xl">
      {/* EO Browser 3-Tab Header */}
      <div className="flex items-center border-b border-slate-800 bg-[#080c16] px-2 pt-2 gap-1">
        <button
          type="button"
          onClick={() => onChangeTab('discover')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-t-md border-b-2 transition cursor-pointer ${
            activeTab === 'discover'
              ? 'border-cyan-400 text-cyan-300 bg-[#0b101d]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          <span>Discover</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('results')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-t-md border-b-2 transition cursor-pointer ${
            activeTab === 'results'
              ? 'border-cyan-400 text-cyan-300 bg-[#0b101d]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ListFilter className="w-3.5 h-3.5" />
          <span>Results</span>
          {results.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-800 text-cyan-300 font-mono">
              {results.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('visualize')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-t-md border-b-2 transition cursor-pointer ${
            activeTab === 'visualize'
              ? 'border-orange-400 text-orange-300 bg-[#0b101d]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Visualize</span>
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse Panel"
          className="p-1.5 mb-1 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded transition cursor-pointer"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* ==================== TAB 1: DISCOVER ==================== */}
        {activeTab === 'discover' && (
          <>
            {/* Featured 2026 Case Study Banner */}
            <button
              type="button"
              onClick={onOpenCaseStudy}
              className="w-full text-left rounded-lg bg-gradient-to-r from-rose-950/70 via-orange-950/40 to-slate-900 border border-rose-500/45 hover:border-rose-400 p-3 transition cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                  <Flame className="w-3.5 h-3.5 text-rose-400 group-hover:scale-110 transition-transform" />
                  2026 Case Study
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-500/30">
                  103.5 °C • 65,535 DN
                </span>
              </div>
              <div className="text-xs font-bold text-white mt-1">
                Bordeaux / Médoc Nighttime Wildfire (July 2026)
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                4-stage timeline: Pre-fire baseline, Jul 24 L9 peak firestorm, Aug 07 daytime burn
                scar swipe, &amp; Aug 1 containment.
              </p>
            </button>

            <div className="rounded-lg bg-gradient-to-br from-slate-900 to-[#0e1526] border border-slate-800 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                  <Moon className="w-3.5 h-3.5" />
                  Orbit &amp; Sun Elevation
                </span>
                <span className="text-[10px] font-mono text-slate-400">Collection 2 L1</span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'night-only', label: 'Night Only (<0°)', icon: Moon },
                    { id: 'twilight-and-night', label: 'Night + Twilight', icon: Compass },
                    { id: 'day-only', label: 'Daytime (>15°)', icon: Sun },
                    { id: 'all', label: 'All Passes', icon: Eye },
                  ] as { id: OrbitMode; label: string; icon: React.ElementType }[]
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeFilters({ ...filters, orbitMode: id })}
                    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                      filters.orbitMode === id
                        ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-100'
                        : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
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
                    <span className="text-slate-400">Max Sun Elevation</span>
                    <span className="font-mono text-amber-300">{filters.maxSunElevation}°</span>
                  </div>
                  <input
                    type="range"
                    min={-70}
                    max={0}
                    step={5}
                    value={filters.maxSunElevation}
                    onChange={(e) =>
                      onChangeFilters({ ...filters, maxSunElevation: Number(e.target.value) })
                    }
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* Date Range & Platforms */}
            <div className="rounded-lg bg-slate-900/60 border border-slate-800 p-3 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                Acquisition Window &amp; Sensors
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">From</label>
                  <input
                    type="date"
                    value={filters.startDate}
                    onChange={(e) => onChangeFilters({ ...filters, startDate: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/80 rounded px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">To</label>
                  <input
                    type="date"
                    value={filters.endDate}
                    onChange={(e) => onChangeFilters({ ...filters, endDate: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/80 rounded px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 pt-0.5">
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
                            : filters.platforms.filter((p) => p !== plat);
                          onChangeFilters({ ...filters, platforms: next });
                        }}
                        className="rounded border-slate-600 bg-slate-950 accent-cyan-400"
                      />
                      <span>{plat === 'LANDSAT_9' ? 'Landsat 9 (TIRS-2)' : 'Landsat 8 (TIRS)'}</span>
                    </label>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    WRS-2 Path (opt.)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 166"
                    value={filters.wrsPath}
                    onChange={(e) => onChangeFilters({ ...filters, wrsPath: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/80 rounded px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    WRS-2 Row (opt. 123–245)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 197"
                    value={filters.wrsRow}
                    onChange={(e) => onChangeFilters({ ...filters, wrsRow: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/80 rounded px-2 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onSearchMapView}
              disabled={searching}
              className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-900/40 transition cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>{searching ? 'Searching USGS STAC…' : 'Search Current Map View'}</span>
            </button>

            {searchError && (
              <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{searchError}</span>
              </div>
            )}

            {/* Quick-Jump Hotspots inside Discover */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-orange-400" />
                  Nighttime Hotspots Gallery
                </span>
                <span className="text-[10px] text-slate-500">1-Click Jump</span>
              </div>
              <div className="space-y-1.5">
                {NIGHTTIME_HOTSPOTS.map((hs) => (
                  <button
                    key={hs.id}
                    type="button"
                    onClick={() => onSelectHotspot(hs)}
                    className="w-full text-left p-2.5 rounded-lg bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 transition flex items-start gap-2.5 cursor-pointer group"
                  >
                    <MapPin
                      className="w-4 h-4 shrink-0 mt-0.5 transition-transform group-hover:scale-110"
                      style={{ color: hs.accentColor }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {hs.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                          {hs.tag}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                        {hs.description}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ==================== TAB 2: RESULTS ==================== */}
        {activeTab === 'results' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
              <div className="text-xs text-slate-300">
                Showing <span className="font-mono font-semibold text-cyan-300">{results.length}</span>
                {totalMatched !== null && (
                  <span className="text-slate-400"> of {totalMatched.toLocaleString()}</span>
                )}{' '}
                scenes
              </div>
              <button
                type="button"
                onClick={onSearchMapView}
                disabled={searching}
                className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                {searching ? 'Refreshing…' : 'Refresh View'}
              </button>
            </div>

            {results.length === 0 ? (
              <div className="p-6 text-center rounded-lg border border-dashed border-slate-800 text-xs text-slate-400 space-y-2">
                <p>No Landsat scenes loaded for this extent yet.</p>
                <button
                  type="button"
                  onClick={onSearchMapView}
                  className="px-3 py-1.5 rounded bg-cyan-600 text-white font-medium cursor-pointer"
                >
                  Search Current Map View
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {results.map((item) => {
                  const isActive = activeScene?.id === item.id;
                  const isCompare = compareScene?.id === item.id;
                  const sun = item.properties['view:sun_elevation'];
                  const isNight = sun < 0;
                  const dt = new Date(item.properties.datetime);
                  const dateStr = dt.toISOString().slice(0, 10);
                  const timeStr = dt.toISOString().slice(11, 16) + 'Z';
                  const thumbUrl = getBrowseThumbnailProxyUrl(item, false);
                  const satShort = item.properties.platform === 'LANDSAT_9' ? 'L9' : 'L8';
                  const pathRow = `${item.properties['landsat:wrs_path'] ?? '--'}/${
                    item.properties['landsat:wrs_row'] ?? '--'
                  }`;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-lg border p-2.5 transition ${
                        isActive
                          ? 'bg-cyan-950/35 border-cyan-500/70 shadow-lg shadow-cyan-950/30'
                          : isCompare
                            ? 'bg-violet-950/30 border-violet-500/60'
                            : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex gap-2.5">
                        {/* Browse Thumbnail */}
                        <div className="relative w-16 h-16 rounded bg-slate-950 border border-slate-800 shrink-0 overflow-hidden flex items-center justify-center">
                          {renderedThumbs[item.id] ? (
                            <img
                              src={renderedThumbs[item.id]}
                              alt={item.id}
                              className="w-full h-full object-cover"
                            />
                          ) : thumbUrl ? (
                            <>
                              <img
                                src={thumbUrl}
                                alt={item.id}
                                loading="lazy"
                                className="w-full h-full object-cover opacity-75"
                              />
                              {isNight && (
                                <span className="absolute bottom-0.5 right-0.5 text-[8px] font-mono px-1 py-0.2 rounded bg-slate-950/90 text-amber-300 border border-amber-500/30">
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
                              <span className="text-slate-400 font-mono text-[10px]">{timeStr}</span>
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                                {satShort}
                              </span>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                {item.properties['landsat:collection_category'] ?? 'T2'}
                              </span>
                            </div>
                          </div>

                          <div className="font-mono text-[10px] text-slate-400 truncate">
                            {item.id}
                          </div>

                          <div className="flex items-center gap-2 text-[10px]">
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono flex items-center gap-1 ${
                                isNight
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                  : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                              }`}
                            >
                              {isNight ? '🌙' : '☀️'} {sun.toFixed(1)}°
                            </span>
                            <span className="text-slate-400 font-mono">
                              WRS {pathRow} {isNight ? '(Asc)' : '(Desc)'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Card Actions */}
                      <div className="flex items-center gap-1.5 mt-2.5 pt-2 border-t border-slate-800/70">
                        <button
                          type="button"
                          onClick={() => onSelectScene(item)}
                          className={`flex-1 py-1 px-2 rounded text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer ${
                            isActive
                              ? 'bg-cyan-500 text-slate-950'
                              : 'bg-slate-800 hover:bg-cyan-600 hover:text-white text-slate-200'
                          }`}
                        >
                          <Eye className="w-3 h-3" />
                          <span>{isActive ? 'Visualizing' : 'Visualize'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onCompareWithScene(item)}
                          title="Compare this scene on the Right side of Split-Screen Swipe"
                          className={`py-1 px-2 rounded text-[11px] font-medium flex items-center gap-1 border transition cursor-pointer ${
                            isCompare
                              ? 'bg-violet-500/30 border-violet-400 text-violet-200'
                              : 'bg-slate-900 border-slate-700 hover:border-violet-400 text-slate-300'
                          }`}
                        >
                          <SplitSquareHorizontal className="w-3 h-3" />
                          <span>Swipe</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onZoomToScene(item)}
                          title="Zoom Map to Scene Footprint"
                          className="p-1.5 rounded bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-300 transition cursor-pointer"
                        >
                          <Maximize2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: VISUALIZE ==================== */}
        {activeTab === 'visualize' && (
          <div className="space-y-4">
            {!activeScene ? (
              <div className="p-4 rounded-lg bg-slate-900/70 border border-slate-800 text-xs text-slate-400">
                Select a scene in the Results tab or jump to a Nighttime Hotspot to calibrate &amp;
                visualize imagery.
              </div>
            ) : (
              <>
                {/* Spectral Presets */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Nighttime Spectral Presets
                  </div>
                  <div className="space-y-1.5">
                    {PRESET_ORDER.map((id) => {
                      const meta = VISUALIZATION_PRESETS[id];
                      const selected = preset === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onChangePreset(id)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg border transition cursor-pointer ${
                            selected
                              ? 'bg-orange-500/15 border-orange-500/60 text-white'
                              : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 text-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold">{meta.label}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950 text-slate-400">
                              {meta.unit}
                            </span>
                          </div>
                          {selected && (
                            <p className="text-[11px] text-slate-300/90 mt-1 leading-snug">
                              {meta.description}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Band Math / RGB Mixer */}
                {preset === 'custom-math' && (
                  <div className="rounded-lg bg-slate-900/80 border border-cyan-500/30 p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-cyan-300">
                        Custom Script Mode
                      </span>
                      <div className="flex rounded overflow-hidden border border-slate-700 text-[11px]">
                        <button
                          type="button"
                          onClick={() => onChangeCustomMath({ ...customMath, mode: 'rgb' })}
                          className={`px-2 py-0.5 cursor-pointer ${
                            customMath.mode === 'rgb'
                              ? 'bg-cyan-600 text-white'
                              : 'bg-slate-950 text-slate-400'
                          }`}
                        >
                          RGB
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeCustomMath({ ...customMath, mode: 'index' })}
                          className={`px-2 py-0.5 cursor-pointer ${
                            customMath.mode === 'index'
                              ? 'bg-cyan-600 text-white'
                              : 'bg-slate-950 text-slate-400'
                          }`}
                        >
                          (A−B)/(A+B)
                        </button>
                      </div>
                    </div>

                    {customMath.mode === 'rgb' ? (
                      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                        {(
                          [
                            { label: 'Red', key: 'rBand' },
                            { label: 'Green', key: 'gBand' },
                            { label: 'Blue', key: 'bBand' },
                          ] as const
                        ).map(({ label, key }) => (
                          <div key={key}>
                            <label className="block text-[10px] text-slate-400 mb-1">{label}</label>
                            <select
                              value={customMath[key]}
                              onChange={(e) =>
                                onChangeCustomMath({
                                  ...customMath,
                                  [key]: e.target.value as BandKey,
                                })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-[11px] text-slate-200"
                            >
                              {BAND_OPTIONS.map((bk) => (
                                <option key={bk} value={bk}>
                                  {BAND_METADATA[bk].name.split(' ')[0]}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">Band A</label>
                          <select
                            value={customMath.indexA}
                            onChange={(e) =>
                              onChangeCustomMath({
                                ...customMath,
                                indexA: e.target.value as BandKey,
                              })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200"
                          >
                            {BAND_OPTIONS.map((bk) => (
                              <option key={bk} value={bk}>
                                {BAND_METADATA[bk].name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">Band B</label>
                          <select
                            value={customMath.indexB}
                            onChange={(e) =>
                              onChangeCustomMath({
                                ...customMath,
                                indexB: e.target.value as BandKey,
                              })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200"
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

                {/* Colormap Selector (shown for single-band / index presets) */}
                {(presetMeta.isSingleBand ||
                  (preset === 'custom-math' && customMath.mode === 'index')) && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Scientific Colormap
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(COLORMAP_LABELS) as ColormapName[]).map((cm) => (
                        <button
                          key={cm}
                          type="button"
                          onClick={() => onChangeColormap(cm)}
                          className={`p-1.5 rounded-md border text-left transition cursor-pointer ${
                            colormap === cm
                              ? 'border-cyan-400 bg-slate-800/90'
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
                      ))}
                    </div>
                  </div>
                )}

                {/* Dynamic Stretch & Calibration Sliders */}
                <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Calibration &amp; Contrast
                    </span>
                    <button
                      type="button"
                      onClick={onAutoStretch}
                      className="flex items-center gap-1 px-2 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold transition cursor-pointer"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Auto-Stretch</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <div className="flex justify-between text-[11px] mb-0.5">
                        <span className="text-slate-400">Min ({presetMeta.unit})</span>
                        <span className="font-mono text-slate-200">{minVal}</span>
                      </div>
                      <input
                        type="range"
                        min={sliderBounds[0]}
                        max={sliderBounds[1]}
                        step={sliderStep}
                        value={minVal}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          onChangeRange(Math.min(v, maxVal - sliderStep), maxVal);
                        }}
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] mb-0.5">
                        <span className="text-slate-400">Max ({presetMeta.unit})</span>
                        <span className="font-mono text-slate-200">{maxVal}</span>
                      </div>
                      <input
                        type="range"
                        min={sliderBounds[0]}
                        max={sliderBounds[1]}
                        step={sliderStep}
                        value={maxVal}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          onChangeRange(minVal, Math.max(v, minVal + sliderStep));
                        }}
                        className="w-full accent-orange-400 cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                          <span>Gamma</span>
                          <span className="font-mono text-slate-200">{gamma.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.4}
                          max={2.4}
                          step={0.05}
                          value={gamma}
                          onChange={(e) => onChangeGamma(Number(e.target.value))}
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
                          onChange={(e) => onChangeOpacity(Number(e.target.value))}
                          className="w-full accent-slate-300 cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Temperature Threshold Anomaly Mask */}
                {(preset === 'thermal-b10' ||
                  preset === 'thermal-b11' ||
                  preset === 'swir-thermal-fusion') && (
                  <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={thresholdMask.enabled}
                          onChange={(e) =>
                            onChangeThresholdMask({ ...thresholdMask, enabled: e.target.checked })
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
                        title="Mask Highlight Color"
                        className="w-6 h-5 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>

                    {thresholdMask.enabled && (
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">Highlight Pixels &ge;</span>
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

                {/* AOI Histogram & Statistics */}
                <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {aoiBbox ? 'AOI Subset Histogram' : 'Scene Distribution'}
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
                        <span>{drawingAoi ? 'Drag on Map…' : 'Draw AOI Box'}</span>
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
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};

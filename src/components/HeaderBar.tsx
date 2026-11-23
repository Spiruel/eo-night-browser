import React, { useState, useRef, useEffect } from 'react';
import {
  Flame,
  Layers,
  SplitSquareHorizontal,
  Download,
  Info,
  Sparkles,
  ChevronDown,
  Moon,
  MapPin,
  Cpu,
} from 'lucide-react';
import type { EsriBasemapId, StacItem } from '../types/landsat';
import { ESRI_BASEMAPS } from '../constants/basemaps';
import { NIGHTTIME_HOTSPOTS, type NighttimeHotspot } from '../constants/hotspots';

interface HeaderBarProps {
  activeScene: StacItem | null;
  basemap: EsriBasemapId;
  onSelectBasemap: (id: EsriBasemapId) => void;
  onSelectHotspot: (hotspot: NighttimeHotspot) => void;
  swipeEnabled: boolean;
  onToggleSwipe: () => void;
  hdMode: boolean;
  onToggleHd: () => void;
  onOpenExport: () => void;
  onOpenInfo: () => void;
  onOpenCaseStudy: () => void;
  caseStudyOpen: boolean;
  loadingStatus: string | null;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeScene,
  basemap,
  onSelectBasemap,
  onSelectHotspot,
  swipeEnabled,
  onToggleSwipe,
  hdMode,
  onToggleHd,
  onOpenExport,
  onOpenInfo,
  onOpenCaseStudy,
  caseStudyOpen,
  loadingStatus,
}) => {
  const [hotspotsOpen, setHotspotsOpen] = useState(false);
  const [basemapsOpen, setBasemapsOpen] = useState(false);
  const hotspotsRef = useRef<HTMLDivElement>(null);
  const basemapsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (hotspotsRef.current && !hotspotsRef.current.contains(e.target as Node)) {
        setHotspotsOpen(false);
      }
      if (basemapsRef.current && !basemapsRef.current.contains(e.target as Node)) {
        setBasemapsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const sunElev = activeScene?.properties['view:sun_elevation'];
  const isNight = sunElev !== undefined && sunElev < 0;

  return (
    <header className="h-13 shrink-0 bg-[#0b101d] border-b border-slate-800/90 px-3.5 flex items-center justify-between gap-3 z-30 relative">
      {/* Brand + Active Scene Pill */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-orange-500 via-rose-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-orange-500/20">
            <Moon className="w-4 h-4 text-white" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm tracking-tight text-white">NightSight</span>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                LANDSAT C2 L1
              </span>
            </div>
            <p className="text-[10px] text-slate-400 hidden sm:block">
              Nighttime Thermal &amp; SWIR Explorer
            </p>
          </div>
        </div>

        {activeScene && (
          <div className="hidden lg:flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-md px-2.5 py-1 text-xs min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isNight ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]' : 'bg-sky-400'
              }`}
            />
            <span className="font-mono text-[11px] text-slate-200 truncate max-w-[230px]">
              {activeScene.id}
            </span>
            <span className="text-slate-500">•</span>
            <span className="text-[11px] text-amber-300 font-mono shrink-0">
              Sun {sunElev !== undefined ? `${sunElev.toFixed(1)}°` : '--'}
            </span>
          </div>
        )}

        {loadingStatus && (
          <div className="flex items-center gap-1.5 text-[11px] text-cyan-300 bg-cyan-950/50 border border-cyan-500/30 rounded-full px-2.5 py-0.5 animate-pulse">
            <Cpu className="w-3 h-3" />
            <span className="truncate max-w-[180px]">{loadingStatus}</span>
          </div>
        )}
      </div>

      {/* Right Toolbar Controls */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Featured Bordeaux '26 Wildfire Case Study Trigger */}
        <button
          type="button"
          onClick={onOpenCaseStudy}
          title="Explore July 2026 Bordeaux / Médoc Nocturnal Wildfire Case Study (4-Stage Timeline)"
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold border transition cursor-pointer ${
            caseStudyOpen
              ? 'bg-rose-500/25 text-rose-100 border-rose-400/70 shadow-sm shadow-rose-500/20'
              : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border-rose-500/35'
          }`}
        >
          <Flame className="w-3.5 h-3.5 text-rose-400" />
          <span className="hidden xl:inline">Bordeaux &apos;26 Case Study</span>
          <span className="xl:hidden">Bordeaux &apos;26</span>
        </button>

        {/* Nighttime Hotspots Quick-Jump */}
        <div className="relative" ref={hotspotsRef}>
          <button
            type="button"
            onClick={() => setHotspotsOpen((v) => !v)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-orange-500/15 hover:bg-orange-500/25 text-orange-200 border border-orange-500/30 transition cursor-pointer"
          >
            <Flame className="w-3.5 h-3.5 text-orange-400" />
            <span className="hidden md:inline">Nighttime Hotspots</span>
            <span className="md:hidden">Hotspots</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-70" />
          </button>

          {hotspotsOpen && (
            <div className="absolute right-0 mt-1.5 w-80 bg-[#0f1628] border border-slate-700/80 rounded-lg shadow-2xl p-1.5 z-50">
              <div className="px-2.5 py-1.5 border-b border-slate-800 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Verified Nighttime Targets
                </span>
                <span className="text-[10px] text-orange-400 font-mono">L8/L9 Ascending</span>
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-slate-800/60 mt-1">
                {NIGHTTIME_HOTSPOTS.map((hs) => (
                  <button
                    key={hs.id}
                    type="button"
                    onClick={() => {
                      onSelectHotspot(hs);
                      setHotspotsOpen(false);
                    }}
                    className="w-full text-left px-2.5 py-2 hover:bg-slate-800/70 rounded transition flex items-start gap-2.5 cursor-pointer"
                  >
                    <MapPin
                      className="w-4 h-4 shrink-0 mt-0.5"
                      style={{ color: hs.accentColor }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {hs.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                          {hs.tag}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                        {hs.description}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Esri Basemap Switcher */}
        <div className="relative" ref={basemapsRef}>
          <button
            type="button"
            onClick={() => setBasemapsOpen((v) => !v)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700/80 transition cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden md:inline">{ESRI_BASEMAPS[basemap].shortName}</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-70" />
          </button>

          {basemapsOpen && (
            <div className="absolute right-0 mt-1.5 w-72 bg-[#0f1628] border border-slate-700/80 rounded-lg shadow-2xl p-1.5 z-50">
              <div className="px-2.5 py-1.5 border-b border-slate-800">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Esri Basemaps
                </span>
              </div>
              <div className="mt-1 space-y-0.5">
                {Object.values(ESRI_BASEMAPS).map((bm) => (
                  <button
                    key={bm.id}
                    type="button"
                    onClick={() => {
                      onSelectBasemap(bm.id);
                      setBasemapsOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded transition cursor-pointer ${
                      bm.id === basemap
                        ? 'bg-cyan-500/15 border border-cyan-500/40 text-cyan-100'
                        : 'hover:bg-slate-800/70 text-slate-200 border border-transparent'
                    }`}
                  >
                    <div className="text-xs font-semibold flex items-center justify-between">
                      <span>{bm.name}</span>
                      {bm.id === basemap && (
                        <span className="text-[10px] text-cyan-400 font-mono">ACTIVE</span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      {bm.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* HD Overview Toggle */}
        <button
          type="button"
          onClick={onToggleHd}
          title="Toggle HD 1900px COG Overview (streams ~5.8MB vs 1.6MB standard ~960px)"
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition cursor-pointer ${
            hdMode
              ? 'bg-violet-500/20 text-violet-200 border-violet-500/50'
              : 'bg-slate-800/90 hover:bg-slate-700 text-slate-300 border-slate-700/80'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-violet-400" />
          <span className="font-mono text-[11px]">HD</span>
        </button>

        {/* Juxtapose Day/Night Split-Screen Toggle */}
        <button
          type="button"
          onClick={onToggleSwipe}
          title="Juxtapose Nighttime Imagery with Esri Daytime Satellite, USGS Daytime Landsat, or Dual Spectral Presets"
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition cursor-pointer ${
            swipeEnabled
              ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60 shadow-sm shadow-cyan-500/20'
              : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 border-slate-700/80'
          }`}
        >
          <SplitSquareHorizontal className="w-3.5 h-3.5 text-cyan-400" />
          <span className="hidden sm:inline">Juxtapose</span>
        </button>

        {/* Export Modal Trigger */}
        <button
          type="button"
          onClick={onOpenExport}
          disabled={!activeScene}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed text-white transition shadow-sm shadow-cyan-900/40 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Export</span>
        </button>

        {/* Architecture & Competitors Info */}
        <button
          type="button"
          onClick={onOpenInfo}
          title="GitHub Competitors & Nighttime Architecture"
          className="p-1.5 rounded-md bg-slate-800/90 hover:bg-slate-700 text-slate-300 border border-slate-700/80 transition cursor-pointer"
        >
          <Info className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};

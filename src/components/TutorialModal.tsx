import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Info,
  Layers,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';

interface TutorialModalProps {
  open: boolean;
  onClose: () => void;
}

interface TutorialStep {
  title: string;
  subtitle: string;
  icon: React.ElementType;
  accent: string;
  summary: string;
  bullets: string[];
  tip: string;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: 'Map Navigation & Go to Place',
    subtitle: 'Move anywhere across the Landsat archive',
    icon: Compass,
    accent: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/40',
    summary:
      'Explore nighttime acquisitions globally using the top-right Go to Place search bar and bottom-right + / − zoom buttons.',
    bullets: [
      'Type any city, volcano, airport, or "lat, lon" pair into Go to Place (top-right) to jump straight there.',
      'Click Search Here (top-left) at any time to query Landsat Collection 2 Level-1 nighttime scenes in the current viewport.',
      'Use Hold to Peek (or hold Spacebar on desktop) to momentarily reveal the basemap underneath the thermal or SWIR imagery.',
    ],
    tip: 'On phones, tap the top-left flame pill to open the drawer and tap any pixel directly on the map to read values.',
  },
  {
    title: 'Highlights & STAC Search',
    subtitle: 'Zero-login access to USGS Collection 2 Level-1',
    icon: Sparkles,
    accent: 'text-amber-300 bg-amber-500/15 border-amber-500/40',
    summary:
      'Browse curated nighttime thermal/SWIR events or run custom spatiotemporal searches across Landsat 8 and Landsat 9 passes.',
    bullets: [
      'Select a Highlight under Search → Highlights (wildfires, conflict strikes, volcanic eruptions, urban heat, gas flares) to load it cleanly.',
      'Switch to Search → STAC Search to filter by date range, orbit mode (night-only, twilight, daytime), cloud cover, or WRS-2 Path/Row.',
      'Every scene streams calibrated Cloud-Optimised GeoTIFF overviews directly through USGS STAC without requiring an M2M account.',
    ],
    tip: 'Click Fit Scene in the top-left bar at any time to frame the entire active Landsat swath.',
  },
  {
    title: 'Visualise: Date: Single vs Date: Mosaic',
    subtitle: 'Step single passes or composite multi-pass windows',
    icon: Layers,
    accent: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/40',
    summary:
      'Like Copernicus Browser, Visualise lets you inspect an exact acquisition or stitch multiple overlapping passes together.',
    bullets: [
      'Date: Single steps one acquisition at a time (< YYYY-MM-DD >) using calibrated Planck Brightness Temperature (B10/B11), SWIR B7 Hotspots, or Fusion.',
      'Date: Mosaic switches to a From / To date window and composites up to 4 overlapping Landsat passes across neighboring tracks.',
      'Open Effects & Calibration to adjust colourmaps, min/max stretch (°C / DN), gamma, and highlight temperature threshold masks.',
    ],
    tip: 'Use SWIR B7 Hotspots (Transparent Overlay) over Dark OSM to pinpoint active fires and strikes right onto street grids.',
  },
  {
    title: 'Split-Screen Compare & Daytime Mosaics',
    subtitle: 'Match ascending night swaths against daytime optical',
    icon: ArrowLeftRight,
    accent: 'text-sky-300 bg-sky-500/15 border-sky-500/40',
    summary:
      'Compare nighttime thermal/SWIR anomalies side-by-side (or opacity-blended) against daytime Landsat optical imagery or Esri World Imagery.',
    bullets: [
      'Click Compare on the active scene to automatically match and composite descending daytime Landsat 8/9 passes covering >=95% of the night swath.',
      'Switch Comparison Source anytime between Nearest Day L8/9, Dual Spectral (same night scene, two spectral layers), and Esri Day Sat.',
      'Drag the vertical green curtain left/right (works via touch or mouse) or click Auto-Sweep.',
    ],
    tip: 'Toggle between Auto-Composite and Single Scene in the Compare panel if you only want one specific daytime date.',
  },
  {
    title: 'Live Pixel Inspector, POIs & AOI',
    subtitle: 'Radiometric measurements in °C, Kelvin & radiance',
    icon: Crosshair,
    accent: 'text-orange-300 bg-orange-500/15 border-orange-500/40',
    summary:
      'Inspect physically calibrated USGS Collection 2 radiometry directly in the browser.',
    bullets: [
      'Hover (desktop) or tap (mobile) anywhere on a loaded scene to inspect Brightness Temp (°C / K), TOA Radiance (Lλ), and Raw DN.',
      'Use the right-edge tool rail to drop persistent Temperature POI Pins or drag an Area of Interest (AOI) rectangle.',
      'Open Distribution Histogram to inspect regional pixel distributions, and toggle HD on the rail for higher-resolution COG overviews.',
    ],
    tip: 'Save bookmarked views to Pins in the sidebar to queue multiple events or compare dates side-by-side.',
  },
  {
    title: 'Shareable Copernicus URLs & Export',
    subtitle: 'Live permalink sync and scientific downloads',
    icon: Share2,
    accent: 'text-purple-300 bg-purple-500/15 border-purple-500/40',
    summary:
      'Every camera move, scene selection, layer change, dateMode, and time window stays synchronised in the browser URL.',
    bullets: [
      'Copy the browser URL—or click Share—to preserve lat, lng, zoom, themeId, layerId, dateMode, fromTime, toTime, panel, and sceneId.',
      'Click Download (right tool rail) to export 1600×1080 Annotated PNG snapshots or calibrated Float32 GeoTIFFs (cropped to your AOI if set).',
      'Download native full-resolution USGS COGs (s3://usgs-landsat) or copy the ready-to-run Python / STAC reproduction script.',
    ],
    tip: 'Opening any shared NightSight link restores the exact viewport, date mode, layer, and panel automatically.',
  },
];

export const TutorialModal: React.FC<TutorialModalProps> = ({ open, onClose }) => {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const step = TUTORIAL_STEPS[stepIdx];
  const Icon = step.icon;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TUTORIAL_STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="NightSight Tutorial"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-[#0f1628] border border-slate-700/90 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 bg-[#0b101d] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="p-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 shrink-0">
              <Info className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">
                NightSight Tutorial &amp; Guide
              </h2>
              <p className="text-[11px] font-mono text-slate-400">
                Step {stepIdx + 1} / {TUTORIAL_STEPS.length} • Landsat Nighttime Scene Browser
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tutorial"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Pills */}
        <div className="px-4 sm:px-5 py-2 bg-[#090d18] border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto">
          {TUTORIAL_STEPS.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              onClick={() => setStepIdx(idx)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap border transition cursor-pointer ${
                idx === stepIdx
                  ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                  : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {idx + 1}. {s.title.split(':')[0].split('&')[0].trim()}
            </button>
          ))}
        </div>

        {/* Step Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          <div className="flex items-start gap-3">
            <div className={`p-2.5 rounded-xl border shrink-0 ${step.accent}`}>
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white leading-snug">{step.title}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{step.subtitle}</p>
            </div>
          </div>

          <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">{step.summary}</p>

          <ul className="space-y-2">
            {step.bullets.map((line) => (
              <li
                key={line}
                className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-900/75 border border-slate-800/90 text-xs text-slate-300 leading-relaxed"
              >
                <span className="mt-1 w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span>{line}</span>
              </li>
            ))}
          </ul>

          <div className="p-2.5 rounded-lg bg-cyan-950/35 border border-cyan-500/30 text-[11.5px] text-cyan-200">
            <strong className="text-cyan-300">Tip:</strong> {step.tip}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 bg-[#0b101d] border-t border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-35 text-xs font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>

          <div className="flex items-center gap-1.5">
            {TUTORIAL_STEPS.map((s, idx) => (
              <span
                key={s.title}
                className={`w-2 h-2 rounded-full transition ${
                  idx === stepIdx ? 'bg-emerald-400 scale-110' : 'bg-slate-700'
                }`}
              />
            ))}
          </div>

          {isLast ? (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
            >
              Got it
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

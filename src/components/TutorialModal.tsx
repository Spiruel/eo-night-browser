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
  summary: string;
  bullets: string[];
  tip: string;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: 'Map Navigation & Go to Place',
    subtitle: 'Move anywhere across the Landsat archive',
    icon: Compass,
    summary:
      'Explore nighttime acquisitions globally using the top-right Go to Place search bar and bottom-right + / − zoom buttons.',
    bullets: [
      'Type any city, volcano, airport, or "lat, lon" pair into Go to Place (top-right) to jump straight there.',
      'Use Search current view in the sidebar (or the prompt after panning) to query Landsat Collection 2 Level-1 nighttime scenes.',
      'Hold Spacebar on desktop (or use the eye toggle on the right tool rail) to momentarily reveal the basemap underneath the thermal or SWIR imagery.',
    ],
    tip: 'On phones, tap the top-left menu button to open the drawer and tap any pixel directly on the map to read values.',
  },
  {
    title: 'Highlights & STAC Search',
    subtitle: 'Zero-login access to USGS Collection 2 Level-1',
    icon: Sparkles,
    summary:
      'Browse curated nighttime thermal/SWIR events or run custom spatiotemporal searches across Landsat 8 and Landsat 9 passes.',
    bullets: [
      'Select a Highlight under Search → Highlights (wildfires, conflict strikes, volcanic eruptions, urban heat, gas flares) to load it cleanly.',
      'Switch to Search → STAC Search to filter by date range, orbit mode (night-only, twilight, daytime), cloud cover, or WRS-2 Path/Row.',
      'Every scene streams calibrated Cloud-Optimised GeoTIFF overviews directly through USGS STAC without requiring an M2M account.',
    ],
    tip: 'Click Fit Scene on the right-edge tool rail at any time to frame the entire active Landsat swath.',
  },
  {
    title: 'Visualise: Date: Single vs Date: Mosaic',
    subtitle: 'Step single passes or composite multi-pass windows',
    icon: Layers,
    summary:
      'Like Copernicus Browser, Visualise lets you inspect an exact acquisition or stitch multiple overlapping passes together.',
    bullets: [
      'Date: Single steps one acquisition at a time (< YYYY-MM-DD >) using calibrated Planck Brightness Temperature (B10/B11), SWIR B7 Hotspots, or Fusion.',
      'Date: Mosaic switches to a From / To date window and composites up to 4 overlapping Landsat passes across neighbouring tracks.',
      'Open Effects & Calibration to adjust colourmaps, min/max stretch (°C / DN), gamma, and highlight temperature threshold masks.',
    ],
    tip: 'Use SWIR B7 Hotspots (Transparent Overlay) over Dark OSM to pinpoint active fires and strikes right onto street grids.',
  },
  {
    title: 'Split-Screen Compare & Daytime Mosaics',
    subtitle: 'Match ascending night swaths against daytime optical',
    icon: ArrowLeftRight,
    summary:
      'Compare nighttime thermal/SWIR anomalies side-by-side (or opacity-blended) against daytime Landsat optical imagery or Esri World Imagery.',
    bullets: [
      'Click Compare on the active scene to automatically match and composite descending daytime Landsat 8/9 passes covering >=95% of the night swath.',
      'Switch Comparison Source anytime between Nearest Day L8/9, Dual Spectral (same night scene, two spectral layers), and Esri Day Sat.',
      'Drag the vertical amber curtain left/right (works via touch or mouse) or click Auto-Sweep.',
    ],
    tip: 'Toggle between Auto-Composite and Single Scene in the Compare panel if you only want one specific daytime date.',
  },
  {
    title: 'Live Pixel Inspector, POIs & AOI',
    subtitle: 'Radiometric measurements in °C, Kelvin & radiance',
    icon: Crosshair,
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
    title: 'Shareable URLs & Export',
    subtitle: 'Live permalink sync and scientific downloads',
    icon: Share2,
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
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="NightSight Tutorial"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 bg-[#0c1016] border-b border-[#252f3d] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Info className="w-4 h-4 text-[#e59a24] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[13.5px] font-semibold text-[#eef2f6] truncate">
                NightSight Guide
              </h2>
              <p className="text-[11px] font-mono text-[#8c9aad]">
                {stepIdx + 1} / {TUTORIAL_STEPS.length} · Landsat Nighttime Scene Browser
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tutorial"
            className="p-1.5 rounded-[2px] text-[#8c9aad] hover:text-[#eef2f6] hover:bg-[#1f2937] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Tabs */}
        <div className="px-4 sm:px-5 bg-[#0e131a] border-b border-[#252f3d] flex items-center gap-0.5 overflow-x-auto">
          {TUTORIAL_STEPS.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              onClick={() => setStepIdx(idx)}
              className={`px-2.5 py-2 text-[11px] font-medium whitespace-nowrap border-b-2 transition cursor-pointer ${
                idx === stepIdx
                  ? 'border-[#e59a24] text-[#eef2f6]'
                  : 'border-transparent text-[#8c9aad] hover:text-[#d6dce6]'
              }`}
            >
              {idx + 1}. {s.title.split(':')[0].split('&')[0].trim()}
            </button>
          ))}
        </div>

        {/* Step Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-[2px] bg-[#18202b] border border-[#2b3646] text-[#e59a24] shrink-0">
              <Icon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold text-[#eef2f6] leading-snug">{step.title}</h3>
              <p className="text-xs text-[#8c9aad] mt-0.5">{step.subtitle}</p>
            </div>
          </div>

          <p className="text-[13px] text-[#d6dce6] leading-relaxed">{step.summary}</p>

          <ul className="divide-y divide-[#1c2430] border-y border-[#252f3d]">
            {step.bullets.map((line) => (
              <li
                key={line}
                className="flex items-start gap-2.5 py-2.5 text-[12.5px] text-[#b8c4d4] leading-relaxed"
              >
                <span className="mt-1.5 w-1.5 h-1.5 bg-[#e59a24] shrink-0" />
                <span>{line}</span>
              </li>
            ))}
          </ul>

          <div className="pl-3 py-1.5 border-l-2 border-[#e59a24] bg-[#0e131a] text-[12px] text-[#c5d0de]">
            <strong className="text-[#e59a24] font-semibold">Tip:</strong> {step.tip}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 bg-[#0c1016] border-t border-[#252f3d] flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            className="px-3 py-1.5 rounded-[2px] border border-[#2b3646] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-35 text-xs font-medium text-[#eef2f6] flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>

          <span className="text-[11px] font-mono text-[#8c9aad]">
            {stepIdx + 1} / {TUTORIAL_STEPS.length}
          </span>

          {isLast ? (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] text-xs font-semibold text-[#0a0d12] cursor-pointer"
            >
              Done
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))}
              className="px-3.5 py-1.5 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] text-xs font-semibold text-[#0a0d12] flex items-center gap-1 cursor-pointer"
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

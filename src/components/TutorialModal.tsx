import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

interface TutorialModalProps {
  open: boolean;
  onClose: () => void;
  onDontShowAgain: () => void;
  onRemindLater: () => void;
  onOpenFeedback?: () => void;
}

interface TutorialSlide {
  id: string;
  title: string;
  paragraphs: string[];
  linkLabel?: string;
  action?: 'feedback';
}

const TUTORIAL_SLIDES: TutorialSlide[] = [
  {
    id: 'about',
    title: 'Welcome to NightSight',
    paragraphs: [
      'NightSight is a zero-login nighttime Earth Observation browser for the USGS Landsat 8 and Landsat 9 Collection 2 Level-1 archive. It streams calibrated thermal infrared (TIRS 10.9 µm / 12.0 µm) and shortwave infrared (SWIR 2.2 µm) Cloud-Optimised GeoTIFFs directly in the browser.',
      'All scenes are reprojected from native UTM into Web Mercator for sub-pixel alignment against daytime optical imagery and base maps. Use the arrows below to walk through each tool, or open this guide anytime from the top-right info button.',
    ],
    linkLabel: 'Send Feedback or Report an Issue',
    action: 'feedback',
  },
  {
    id: 'visualise',
    title: 'Visualise',
    paragraphs: [
      'The Visualise tab controls how the active Landsat pass is rendered on the map. Switch between Date: Single to step through individual nighttime acquisitions one pass at a time, or Date: Mosaic to composite up to four overlapping passes across a From / To date range.',
      'Open Effects & Calibration to switch scientific colourmaps, adjust minimum and maximum brightness temperature (°C) or DN stretch bounds, tune gamma and opacity, toggle Catmull-Rom bicubic vs nearest-neighbour resampling, or apply an anomaly temperature threshold mask.',
    ],
  },
  {
    id: 'layers',
    title: 'Layers',
    paragraphs: [
      'Choose from calibrated spectral presets in the Visualise layer list: Thermal B10 and B11 Brightness Temperature (Planck-calibrated from MTL.json constants), Split-Window (B10 − B11), SWIR B7 Hotspots (a transparent high-temperature fire and flare overlay), SWIR + Thermal Fusion, and True Colour optical.',
      'Select Custom Band Maths / RGB Script to assign any combination of Landsat bands to RGB channels or compute normalised difference indices (A − B) / (A + B) on the fly.',
    ],
  },
  {
    id: 'highlights',
    title: 'Highlights',
    paragraphs: [
      'Open Search → Highlights to explore curated nighttime events across wildfires, conflict zones, active volcanoes, urban heat islands, and coastal gas flares. Filter the list by Theme at the top of the panel.',
      'Each highlight loads with its own calibrated spectral preset, basemap, opacity, and optional split-screen comparison. Click any row to load it, click its coordinates to re-centre, or click the compare icon to queue it.',
    ],
  },
  {
    id: 'compare',
    title: 'Compare',
    paragraphs: [
      'Compare lets you inspect a nighttime pass against daytime imagery using either a draggable Split curtain or an Opacity blend slider. Choose between Nearest Day L8/9, Dual Spectral (two nighttime presets on the same pass), or Esri Day Sat.',
      'Because ascending nighttime and descending daytime Landsat tracks cross at an angle, Auto-Composite automatically stitches adjacent daytime WRS-2 tiles from the nearest dates to cover the full nighttime swath.',
    ],
  },
  {
    id: 'pins',
    title: 'Pins',
    paragraphs: [
      'Use Pin in the Visualise toolbar (or Pin Current in the Pins tab) to bookmark the current scene, spectral layer, stretch range, and camera position in your browser.',
      'Saved pins can be renamed, re-opened in one click, or sent directly to the Compare queue with Compare all.',
    ],
  },
  {
    id: 'wms-wmts',
    title: 'WMS / WMTS Overlays',
    paragraphs: [
      'Just like Copernicus Browser, you can overlay external OGC WMS, WMTS, or XYZ tile services directly onto the map. Open the top-right Layers popover and expand External Overlays (WMS / WMTS).',
      'Paste a WMS endpoint URL (with a layer name, or click Fetch Layers to query GetCapabilities) or an XYZ / WMTS tile template containing {z}/{x}/{y}. Each added overlay can be toggled on or off and adjusted with its own opacity slider.',
    ],
  },
  {
    id: 'search',
    title: 'Search',
    paragraphs: [
      'Click Search this area in the top-left of the map (or open Search → STAC Search) to query the live USGS Landsat STAC catalog for your current viewport or drawn Area of Interest.',
      'Filter by satellite (Landsat 8 / 9), orbit mode (Night Only, Night + Twilight, Daytime, or All Passes), maximum sun elevation, cloud cover, date window, calendar months, collection tier, or WRS-2 Path and Row.',
    ],
  },
  {
    id: 'basemap-overlays',
    title: 'Basemap & Overlays',
    paragraphs: [
      'Open the top-right Layers button to switch between Esri World Imagery, Dark OSM, and Terrain basemaps, toggle place labels above or below satellite imagery, and control whether scene outlines show Active, All, or Hidden.',
      'Press and hold Spacebar on desktop (or use Hold: Peek inside the Layers popover) to momentarily reveal the basemap underneath the active thermal or SWIR layer.',
    ],
  },
  {
    id: 'aoi',
    title: 'Area of Interest (AOI)',
    paragraphs: [
      'Click the crop icon on the right-edge tool rail to drag a rectangular Area of Interest directly on the map.',
      'While an AOI is active, the distribution histogram computes statistics solely within your box, STAC searches restrict results to that region, and GeoTIFF exports automatically crop to the AOI extent.',
    ],
  },
  {
    id: 'download',
    title: 'Download & Share',
    paragraphs: [
      'Click the download icon on the right-edge tool rail to export 1600×1080 annotated PNG snapshots, calibrated 32-bit Float GeoTIFFs in native UTM projection, lossless 16-bit raw DN GeoTIFFs, STAC GeoJSON metadata, full-resolution USGS COGs, or a reproducible Python script.',
      'Every camera move, scene, preset, date mode, and panel state is synced live to the browser URL so you can copy and share exact views immediately.',
    ],
  },
];

export const TutorialModal: React.FC<TutorialModalProps> = ({
  open,
  onClose,
  onDontShowAgain,
  onRemindLater,
  onOpenFeedback,
}) => {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') {
        setStepIdx((i) => Math.min(TUTORIAL_SLIDES.length - 1, i + 1));
      }
      if (e.key === 'ArrowLeft') {
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const slide = TUTORIAL_SLIDES[stepIdx];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TUTORIAL_SLIDES.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="NightSight Tutorial"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[580px] bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        {/* Top Close Row */}
        <div className="px-5 pt-4 pb-2 flex items-start justify-between gap-3">
          <h2 className="text-[19px] font-semibold text-[#eef2f6] leading-snug">
            {slide.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tutorial"
            className="p-1 rounded-[2px] text-[#8c9aad] hover:text-[#eef2f6] hover:bg-[#1f2937] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Slide Body — clean Copernicus-style prose, no decorative bullet lists */}
        <div className="px-5 py-3 overflow-y-auto space-y-3 text-[13.5px] leading-relaxed text-[#c5d0de]">
          {slide.paragraphs.map((para, idx) => (
            <p key={idx}>{para}</p>
          ))}
          {slide.action === 'feedback' && onOpenFeedback && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFeedback();
                }}
                className="text-[12.5px] font-medium text-[#e59a24] hover:text-[#f0a830] underline underline-offset-2 cursor-pointer"
              >
                {slide.linkLabel}
              </button>
            </div>
          )}
        </div>

        {/* Copernicus-Style Footer: Don't show again | Remind me later  +  1 / 11  < > */}
        <div className="px-5 py-3.5 mt-2 border-t border-[#252f3d] bg-[#0c1016] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDontShowAgain}
              className="px-3 py-1.5 rounded-[2px] border border-[#2b3646] bg-[#18202b] hover:bg-[#202a38] text-[12px] font-medium text-[#eef2f6] cursor-pointer"
            >
              Don&apos;t show again
            </button>
            <button
              type="button"
              onClick={onRemindLater}
              className="px-3 py-1.5 rounded-[2px] border border-[#252f3d] bg-transparent hover:bg-[#18202b] text-[12px] font-medium text-[#9aa7b8] hover:text-[#eef2f6] cursor-pointer"
            >
              Remind me later
            </button>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <span className="text-[12px] font-mono text-[#8c9aad] mr-1">
              {stepIdx + 1} / {TUTORIAL_SLIDES.length}
            </span>
            <button
              type="button"
              disabled={isFirst}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              aria-label="Previous slide"
              className="w-8 h-8 flex items-center justify-center rounded-[2px] border border-[#2b3646] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-35 text-[#eef2f6] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            {isLast ? (
              <button
                type="button"
                onClick={onDontShowAgain}
                className="h-8 px-3 flex items-center justify-center rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] text-[12px] font-semibold text-[#0a0d12] cursor-pointer"
              >
                Finish
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setStepIdx((i) => Math.min(TUTORIAL_SLIDES.length - 1, i + 1))
                }
                aria-label="Next slide"
                className="w-8 h-8 flex items-center justify-center rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] text-[#0a0d12] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { UI_ICONS } from '../constants/uiIcons';

interface TutorialModalProps {
  open: boolean;
  onClose: () => void;
  onDontShowAgain: () => void;
  onRemindLater: () => void;
  onOpenFeedback?: () => void;
}

interface KeyItem {
  label: string;
  detail: string;
}

interface TutorialSlide {
  id: string;
  title: string;
  lead: string;
  items: KeyItem[];
  graphic: React.ReactNode;
  linkLabel?: string;
  action?: 'feedback';
}

const MiniTile: React.FC<{
  active?: boolean;
  children: React.ReactNode;
}> = ({ active, children }) => (
  <span
    className={`w-8 h-8 inline-flex items-center justify-center rounded-[2px] border text-[11px] font-mono ${
      active
        ? 'bg-[#e59a24] border-[#e59a24] text-[#0a0d12] font-semibold'
        : 'bg-[#11161d] border-[#283240] text-[#d6dce6]'
    }`}
  >
    {children}
  </span>
);

const TUTORIAL_SLIDES: TutorialSlide[] = [
  {
    id: 'about',
    title: 'Welcome to NightSight',
    lead: 'Zero-login nighttime Earth Observation browser for USGS Landsat 8 & 9 Collection 2 Level-1.',
    graphic: (
      <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#0c1016] border border-[#252f3d] rounded-[2px]">
        <div>
          <div className="text-[13px] font-bold tracking-[0.1em] text-[#eef2f6]">NIGHTSIGHT</div>
          <div className="text-[10px] text-[#8c9aad] mt-0.5">Landsat Nighttime Scene Browser</div>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[10px]">
          <span className="px-2 py-1 rounded-[2px] bg-[#18202b] border border-[#283240] text-[#e59a24]">
            TIRS 10.9 µm
          </span>
          <span className="px-2 py-1 rounded-[2px] bg-[#18202b] border border-[#283240] text-[#d6dce6]">
            SWIR 2.2 µm
          </span>
        </div>
      </div>
    ),
    items: [
      {
        label: 'Direct 30 m GPU Streaming',
        detail: 'Streams native Landsat 8/9 Cloud-Optimised GeoTIFF tiles via deck.gl-raster directly in WebGL2.',
      },
      {
        label: 'Sub-Pixel Alignment',
        detail: 'Reprojects native UTM and Polar Stereographic (EPSG:3031) swaths on the GPU to match base maps.',
      },
      {
        label: 'Re-open Anytime',
        detail: 'Click the top-right info button whenever you want to revisit this guide.',
      },
    ],
    linkLabel: 'Send Feedback or Report an Issue',
    action: 'feedback',
  },
  {
    id: 'visualise',
    title: 'Visualise',
    lead: 'Step individual nighttime passes or composite multi-pass date windows with live radiometric stretch.',
    graphic: (
      <div className="p-2.5 bg-[#0c1016] border border-[#252f3d] rounded-[2px] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="grid grid-cols-2 border border-[#252f3d] bg-[#11161d] text-[10.5px] font-medium w-36">
            <span className="py-1 text-center bg-[#e59a24]/15 text-[#e59a24] border-b border-[#e59a24]">
              Single
            </span>
            <span className="py-1 text-center text-[#8c9aad]">Timespan</span>
          </div>
          <span className="px-2 py-1 bg-[#18202b] border border-[#283240] rounded-[2px] text-[10px] font-medium text-[#e59a24]">
            Show latest date
          </span>
        </div>
        <div className="flex items-center justify-between px-2 py-1 bg-[#11161d] border border-[#252f3d] rounded-[2px] font-mono text-[10.5px] text-[#eef2f6]">
          <ChevronLeft className="w-3 h-3 text-[#8c9aad]" />
          <span>2026-07-24</span>
          <ChevronRight className="w-3 h-3 text-[#8c9aad]" />
        </div>
        <div className="flex items-center justify-between gap-2 px-2 py-1 bg-[#11161d] border border-[#252f3d] rounded-[2px] text-[10px]">
          <span className="text-[#8c9aad] shrink-0">Max Cloud</span>
          <div className="flex-1 h-1 bg-[#252f3d] rounded-[1px] overflow-hidden">
            <div className="h-full w-[30%] bg-[#e59a24]" />
          </div>
          <span className="font-mono text-[#e59a24] shrink-0">≤30%</span>
        </div>
        <div className="grid grid-cols-5 gap-1 text-[9.5px] text-[#9aa7b8]">
          {[
            { Icon: UI_ICONS.bookmark, label: 'Pin' },
            { Icon: UI_ICONS.effects, label: 'Effects' },
            { Icon: UI_ICONS.compare, label: 'Compare' },
            { Icon: UI_ICONS.visibility, label: 'Hide' },
            { Icon: UI_ICONS.share, label: 'Share' },
          ].map(({ Icon, label }) => (
            <div
              key={label}
              className="py-1 bg-[#11161d] border border-[#252f3d] rounded-[2px] flex flex-col items-center gap-0.5"
            >
              <Icon className="w-3 h-3 text-[#e59a24]" />
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    items: [
      {
        label: 'Single & Calendar',
        detail: 'Step individual passes, click the date to open the acquisition calendar, or click Show latest date.',
      },
      {
        label: 'Timespan & Max Cloud',
        detail: 'Composite up to four passes across a date window and filter passes with the Max Cloud slider.',
      },
      {
        label: 'Effects & Calibration',
        detail: 'Switch colourmaps, adjust °C / DN stretch, gamma, resampling, and anomaly threshold masks.',
      },
    ],
  },
  {
    id: 'layers',
    title: 'Layers',
    lead: 'Switch between calibrated thermal, SWIR hotspot, fusion, optical, and custom band maths presets.',
    graphic: (
      <div className="p-2.5 bg-[#0c1016] border border-[#252f3d] rounded-[2px] space-y-1.5">
        <div className="flex items-center justify-between px-2.5 py-1.5 bg-[#18202b] border border-[#e59a24]/70 rounded-[2px] text-[11px]">
          <span className="font-medium text-[#eef2f6]">SWIR + Thermal Fusion (B7-B6-B10)</span>
          <span className="font-mono text-[10px] text-[#e59a24]">RGB</span>
        </div>
        <div className="flex items-center justify-between px-2.5 py-1.5 bg-[#11161d] border border-[#252f3d] rounded-[2px] text-[11px]">
          <span className="text-[#c5d0de]">Thermal B10 (10.9 µm) Brightness Temp</span>
          <span className="font-mono text-[10px] text-[#8c9aad]">°C</span>
        </div>
        <div
          className="h-2 w-full rounded-[1px] border border-[#252f3d]"
          style={{
            background:
              'linear-gradient(to right, rgb(8,14,28) 0%, rgb(35,66,100) 45%, rgb(229,154,36) 80%, rgb(255,245,160) 100%)',
          }}
        />
      </div>
    ),
    items: [
      {
        label: 'Thermal B10 / B11',
        detail: 'Planck-calibrated Brightness Temperature (°C / K) from scene MTL.json constants.',
      },
      {
        label: 'SWIR B7 Hotspots',
        detail: 'Transparent 2.2 µm overlay isolating active fires, flares, and strikes over base maps.',
      },
      {
        label: 'Custom Band Maths',
        detail: 'Map any three Landsat bands to RGB or compute normalised indices (A − B) / (A + B).',
      },
    ],
  },
  {
    id: 'highlights',
    title: 'Highlights',
    lead: 'Explore curated nighttime events with pre-tuned spectral presets, basemaps, and comparisons.',
    graphic: (
      <div className="px-3 py-2 bg-[#0c1016] border border-[#252f3d] border-l-2 border-l-[#e59a24] rounded-[2px] flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-[#eef2f6] truncate">
            Bordeaux Wildfire — Peak Firestorm
          </div>
          <div className="text-[10.5px] text-[#8c9aad]">Gironde / Médoc, France</div>
          <div className="text-[10px] font-mono text-[#c5d0de] mt-0.5">2026-07-24</div>
        </div>
        <MiniTile>
          <UI_ICONS.compare className="w-3.5 h-3.5" />
        </MiniTile>
      </div>
    ),
    items: [
      {
        label: 'Filter by Theme',
        detail: 'Switch between Wildfires, Ukraine Conflict, Volcanic, Polar Night, Urban Heat, and Industrial.',
      },
      {
        label: 'Tailored Views',
        detail: 'Each highlight applies its own spectral layer, opacity, basemap, and optional split compare.',
      },
      {
        label: 'Return Home',
        detail: 'Click NIGHTSIGHT in the top-left header anytime to return to Highlights.',
      },
    ],
  },
  {
    id: 'compare',
    title: 'Compare',
    lead: 'Compare two nighttime dates, two spectral layers of the same pass, or night against daytime imagery.',
    graphic: (
      <div className="relative h-14 bg-[#0c1016] border border-[#252f3d] rounded-[2px] overflow-hidden">
        <div className="absolute top-0 left-0 h-[4px] w-[54%] bg-[#e59a24]" />
        <div className="absolute top-0 left-[54%] h-[4px] w-[46%] bg-[#7ea8be]" />
        <div className="absolute inset-0 flex items-center justify-between px-3 text-[10.5px] font-mono">
          <span className="px-1.5 py-0.5 bg-[#11161d] border border-[#283240] text-[#eef2f6]">
            ◀ NIGHT 2026-11-23
          </span>
          <span className="px-1.5 py-0.5 bg-[#11161d] border border-[#283240] text-[#d6dce6]">
            NIGHT 2026-10-14 / DAY ▶
          </span>
        </div>
        <div className="absolute top-0 bottom-0 left-[54%] -translate-x-1/2 flex items-center justify-center">
          <div className="w-[2px] h-full bg-[#e59a24]" />
          <span className="absolute w-5 h-7 rounded-[2px] bg-[#11161d] border border-[#e59a24] text-[#e59a24] flex items-center justify-center">
            <UI_ICONS.curtainGrip className="w-3 h-3" />
          </span>
        </div>
      </div>
    ),
    items: [
      {
        label: 'Night vs. Night (Dates)',
        detail: 'Click Compare on any second nighttime scene in Search Results, Highlights, or Pins to swipe before/after.',
      },
      {
        label: 'Dual Spectral & Daytime',
        detail: 'Switch to Dual Spectral (two bands of one pass), Nearest Day L8/9 Auto-Composite, or Esri Day Sat.',
      },
      {
        label: 'Split or Opacity',
        detail: 'Drag the amber curtain (mouse or touch) or blend via Opacity mode; top bars track each side independently.',
      },
    ],
  },
  {
    id: 'pins',
    title: 'Pins',
    lead: 'Bookmark exact scene, layer, stretch, and camera states locally in your browser.',
    graphic: (
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px]">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#e59a24] text-[#0a0d12] text-[11px] font-semibold">
          <UI_ICONS.bookmark className="w-3.5 h-3.5" />
          Pin Current
        </span>
        <div className="flex items-center gap-1.5">
          <MiniTile>
            <UI_ICONS.timeSeries className="w-3.5 h-3.5 text-[#e59a24]" />
          </MiniTile>
          <span className="px-2.5 py-1 rounded-[2px] bg-[#18202b] border border-[#283240] text-[11px] text-[#d6dce6]">
            Compare all
          </span>
        </div>
      </div>
    ),
    items: [
      {
        label: 'Save Views',
        detail: 'Click Pin in Visualise (or Pin Current in Pins) to store the exact band stretch and coordinates.',
      },
      {
        label: 'Time Series & Compare',
        detail: 'Launch multi-year Statistical Time Series directly on any Saved Pin, rename inline, or Compare all.',
      },
    ],
  },
  {
    id: 'wms-wmts',
    title: 'WMS / WMTS Overlays',
    lead: 'Add external OGC WMS, WMTS, or XYZ tile services directly onto the map.',
    graphic: (
      <div className="p-2.5 bg-[#0c1016] border border-[#252f3d] rounded-[2px] space-y-1.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold uppercase tracking-wider text-[#8c9aad]">
            Template URLs (Layers → + Add Layer)
          </span>
          <span className="px-1.5 py-0.5 rounded-[2px] bg-[#e59a24]/15 border border-[#e59a24] text-[#e59a24] font-mono text-[9.5px]">
            2× Pts
          </span>
        </div>
        <div className="space-y-1 font-mono text-[9.5px]">
          <div className="px-2 py-1 bg-[#11161d] border border-[#283240] text-[#d6dce6] overflow-x-auto whitespace-nowrap select-all">
            <span className="text-[#e59a24] mr-1.5">FIRMS WMS:</span>
            https://firms.modaps.eosdis.nasa.gov/mapserver/wms/fires/&lt;MAP_KEY&gt;/
          </div>
          <div className="px-2 py-1 bg-[#11161d] border border-[#283240] text-[#d6dce6] overflow-x-auto whitespace-nowrap select-all">
            <span className="text-[#e59a24] mr-1.5">Google XYZ:</span>
            https://mt0.google.com/vt/lyrs=p&amp;hl=en&amp;x=&#123;x&#125;&amp;y=&#123;y&#125;&amp;z=&#123;z&#125;
          </div>
        </div>
      </div>
    ),
    items: [
      {
        label: 'NASA FIRMS WMS',
        detail: 'Paste the FIRMS URL with your MAP_KEY, click Fetch for fire layers, and use 2× Pts (auto-enabled) for crisp close-zoom hotspots.',
      },
      {
        label: 'Google Maps XYZ',
        detail: 'Paste the Google Terrain/Hybrid XYZ template (http:// auto-upgrades to https://) to overlay roads, terrain, or labels.',
      },
      {
        label: 'Per-Layer Controls',
        detail: 'Toggle each overlay independently and adjust its opacity slider; layers persist locally.',
      },
    ],
  },
  {
    id: 'search',
    title: 'Search',
    lead: 'Query the live USGS Landsat Collection 2 STAC archive for any viewport or date window.',
    graphic: (
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px]">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] bg-[#11161d] border border-[#e59a24] text-[11.5px] font-medium text-[#eef2f6]">
          <UI_ICONS.search className="w-3.5 h-3.5 text-[#e59a24]" />
          Search this area
        </span>
        <div className="flex items-center gap-1 font-mono text-[10px] text-[#9aa7b8]">
          <span className="px-1.5 py-1 bg-[#18202b] border border-[#283240]">Night &lt;0°</span>
          <span className="px-1.5 py-1 bg-[#18202b] border border-[#283240]">L8 / L9</span>
        </div>
      </div>
    ),
    items: [
      {
        label: 'Search this area',
        detail: 'Always available in the top-left of the map; highlights in amber when you pan away.',
      },
      {
        label: 'STAC Filters',
        detail: 'Filter by orbit mode, sun elevation, cloud cover, date range, months, tier, or WRS-2 Path/Row.',
      },
    ],
  },
  {
    id: 'basemap-overlays',
    title: 'Basemap & Overlays',
    lead: 'Control base maps, place labels, scene outlines, and quick basemap peeking from the top-right bar.',
    graphic: (
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px]">
        <div className="flex items-center gap-1.5">
          <span className="px-2.5 h-8 inline-flex items-center gap-1.5 bg-[#11161d] border border-[#283240] rounded-[2px] text-[11px] text-[#8c9aad]">
            <UI_ICONS.search className="w-3.5 h-3.5" />
            Go to Place
          </span>
          <MiniTile active>
            <UI_ICONS.layers className="w-4 h-4" />
          </MiniTile>
          <MiniTile>
            <UI_ICONS.info className="w-4 h-4" />
          </MiniTile>
        </div>
        <div className="flex items-center gap-1">
          <MiniTile>
            <UI_ICONS.visibility className="w-4 h-4" />
          </MiniTile>
          <MiniTile>
            <UI_ICONS.fitScene className="w-4 h-4" />
          </MiniTile>
        </div>
      </div>
    ),
    items: [
      {
        label: 'Basemaps & Labels',
        detail: 'Switch between Esri World Imagery, Dark OSM, and Terrain, and toggle place labels above imagery.',
      },
      {
        label: 'Hold Spacebar to Peek',
        detail: 'Temporarily hide the thermal/SWIR raster to inspect the underlying basemap.',
      },
      {
        label: 'Scene Outlines',
        detail: 'Switch footprints between Active (default for highlights), All search results, or Hidden.',
      },
    ],
  },
  {
    id: 'aoi',
    title: 'Area of Interest & Tools',
    lead: 'Draw an AOI, measure distances, plot multi-year trends, build timelapses, or prepare USGS acquisition requests.',
    graphic: (
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px]">
        <div className="flex items-center gap-1 flex-wrap">
          <MiniTile active>
            <UI_ICONS.aoi className="w-4 h-4" />
          </MiniTile>
          <MiniTile>
            <UI_ICONS.pin className="w-4 h-4" />
          </MiniTile>
          <MiniTile>
            <UI_ICONS.measure className="w-4 h-4" />
          </MiniTile>
          <MiniTile>
            <UI_ICONS.histogram className="w-4 h-4" />
          </MiniTile>
          <MiniTile>
            <UI_ICONS.timeSeries className="w-4 h-4 text-[#e59a24]" />
          </MiniTile>
          <MiniTile>
            <UI_ICONS.timelapse className="w-4 h-4 text-[#e59a24]" />
          </MiniTile>
          <MiniTile>
            <UI_ICONS.requestAcq className="w-4 h-4 text-[#e59a24]" />
          </MiniTile>
        </div>
        <div className="hidden sm:flex items-end gap-0.5 h-7 px-2 py-1 bg-[#11161d] border border-[#283240] rounded-[2px] shrink-0">
          {[25, 45, 70, 95, 80, 55, 40, 65, 30].map((h, i) => (
            <span
              key={i}
              className={`w-1.5 ${i >= 2 && i <= 6 ? 'bg-[#e59a24]' : 'bg-[#364457]'}`}
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      </div>
    ),
    items: [
      {
        label: 'Draw & Measure',
        detail: 'Draw an AOI box (scopes histograms & GeoTIFF crops), drop °C/DN POI pins, or measure distance/area.',
      },
      {
        label: 'Time Series & Timelapse',
        detail: 'Plot 3M–5Y 30 m native trends or export animated WebM/MP4 timelapses over your AOI, POI, or Saved Pins.',
      },
      {
        label: 'USGS Acquisition Request',
        detail: 'Auto-detects Ascending (Nighttime) WRS-2 Path/Row and next L8/L9 overpass dates for USGS DAR form or email.',
      },
    ],
  },
  {
    id: 'download',
    title: 'Download & Share',
    lead: 'Export calibrated scientific rasters, publication snapshots, or share exact live permalinks.',
    graphic: (
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px]">
        <div className="flex items-center gap-1.5">
          <MiniTile active>
            <UI_ICONS.download className="w-4 h-4" />
          </MiniTile>
        </div>
        <div className="flex items-center gap-1 font-mono text-[10px]">
          <span className="px-1.5 py-1 bg-[#18202b] border border-[#283240] text-[#eef2f6]">PNG</span>
          <span className="px-1.5 py-1 bg-[#18202b] border border-[#e59a24]/60 text-[#e59a24]">Float32 .TIF</span>
          <span className="px-1.5 py-1 bg-[#18202b] border border-[#283240] text-[#d6dce6]">COGs</span>
          <span className="px-1.5 py-1 bg-[#18202b] border border-[#283240] text-[#d6dce6]">Python</span>
        </div>
      </div>
    ),
    items: [
      {
        label: 'Scientific Exports',
        detail: 'Download 1600×1080 annotated PNGs, calibrated Float32 °C or 16-bit raw DN GeoTIFFs, and STAC GeoJSON.',
      },
      {
        label: 'Full-Res COGs & Script',
        detail: 'Pull native 30m/100m USGS COGs directly or copy the reproducible Python calibration snippet.',
      },
      {
        label: 'Live URL Permalinks',
        detail: 'Once you interact with the map or controls, camera, scene, layer, and date sync into the URL for sharing.',
      },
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
        className="w-full max-w-[580px] h-[470px] max-h-[90dvh] bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="shrink-0 px-5 pt-4 pb-2 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold text-[#eef2f6] leading-snug">
              {slide.title}
            </h2>
            <p className="text-[12.5px] text-[#9aa7b8] mt-1 leading-snug">
              {slide.lead}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Close (Esc)"
            aria-label="Close tutorial"
            className="p-1 rounded-[2px] text-[#8c9aad] hover:text-[#eef2f6] hover:bg-[#1f2937] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Visual UI Schematic + Scannable Two-Column Key Items */}
        <div className="flex-1 min-h-0 px-5 py-3 overflow-y-auto space-y-3.5">
          {slide.graphic}

          <div className="divide-y divide-[#1c2430] border-t border-[#252f3d]">
            {slide.items.map((item) => (
              <div
                key={item.label}
                className="py-2.5 grid grid-cols-1 sm:grid-cols-[148px_1fr] gap-1 sm:gap-3 text-[12.5px] leading-snug"
              >
                <span className="font-semibold text-[#eef2f6]">{item.label}</span>
                <span className="text-[#b8c4d4]">{item.detail}</span>
              </div>
            ))}
          </div>

          {slide.action === 'feedback' && onOpenFeedback && (
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFeedback();
                }}
                className="text-[12px] font-medium text-[#e59a24] hover:text-[#f0a830] underline underline-offset-2 cursor-pointer"
              >
                {slide.linkLabel}
              </button>
            </div>
          )}
        </div>

        {/* Footer: Don't show again | Remind me later  +  1 / 11  < > */}
        <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-[#252f3d] bg-[#0c1016] flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDontShowAgain}
              className="h-8 px-2.5 sm:px-3 rounded-[2px] border border-[#2b3646] bg-[#18202b] hover:bg-[#202a38] text-[12px] font-medium text-[#eef2f6] whitespace-nowrap cursor-pointer"
            >
              Don&apos;t show again
            </button>
            <button
              type="button"
              onClick={onRemindLater}
              className="h-8 px-2.5 sm:px-3 rounded-[2px] border border-[#252f3d] bg-transparent hover:bg-[#18202b] text-[12px] font-medium text-[#9aa7b8] hover:text-[#eef2f6] whitespace-nowrap cursor-pointer"
            >
              Remind me later
            </button>
          </div>

          <div className="flex items-center gap-2 ml-auto shrink-0">
            <span className="w-14 shrink-0 whitespace-nowrap text-right tabular-nums text-[12px] font-mono text-[#8c9aad] mr-0.5">
              {stepIdx + 1} / {TUTORIAL_SLIDES.length}
            </span>
            <button
              type="button"
              disabled={isFirst}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              title="Previous slide (Left Arrow)"
              aria-label="Previous slide"
              className="w-8 h-8 shrink-0 flex items-center justify-center rounded-[2px] border border-[#2b3646] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-35 text-[#eef2f6] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            {isLast ? (
              <button
                type="button"
                onClick={onDontShowAgain}
                title="Finish tutorial and don't show again"
                className="w-[72px] h-8 shrink-0 whitespace-nowrap flex items-center justify-center rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] text-[12px] font-semibold text-[#0a0d12] cursor-pointer"
              >
                Finish
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setStepIdx((i) => Math.min(TUTORIAL_SLIDES.length - 1, i + 1))
                }
                title="Next slide (Right Arrow)"
                aria-label="Next slide"
                className="w-[72px] h-8 shrink-0 whitespace-nowrap flex items-center justify-center gap-0.5 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] text-[12px] font-semibold text-[#0a0d12] cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

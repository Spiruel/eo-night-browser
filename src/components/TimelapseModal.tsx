import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Image as ImageIcon,
  Pause,
  Play,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  ColormapName,
  MapCameraState,
  PinnedMarker,
  SavedPin,
  StacItem,
  VisualizationPresetId,
} from '../types/landsat';
import {
  fetchBandOverview,
  fetchSceneMtl,
  searchLandsatScenes,
} from '../services/stacService';
import { fetchNativeCogWindow } from '../services/deckRasterPipeline';
import { aoiBboxToPixelBounds } from '../utils/projection';
import { dnToCelsius } from '../utils/calibration';
import { getColormapLut } from '../utils/colormaps';

interface TimelapseModalProps {
  open: boolean;
  onClose: () => void;
  aoiBbox: [number, number, number, number] | null;
  pinnedMarkers: PinnedMarker[];
  savedPins: SavedPin[];
  mapCamera: MapCameraState;
  activeScene: StacItem | null;
  activePreset: VisualizationPresetId;
  activeColormap: ColormapName;
  onSelectScene: (item: StacItem) => void;
}

type TimelapseMetric = 'swir-b7' | 'thermal-b10';
type TimelapseSpan = '3m' | '6m' | '1y' | '2y';

interface TimelapseFrame {
  dateStr: string;
  scene: StacItem;
  platform: string;
  wrs: string;
  peakLabel: string;
  isNative30m: boolean;
  dataUrl: string;
}

const SPAN_DAYS: Record<TimelapseSpan, number> = {
  '3m': 92,
  '6m': 183,
  '1y': 366,
  '2y': 731,
};

function pointBbox(
  lng: number,
  lat: number,
  halfDegLat: number
): [number, number, number, number] {
  const dLng = halfDegLat / Math.max(0.25, Math.cos((lat * Math.PI) / 180));
  return [lng - dLng, lat - halfDegLat, lng + dLng, lat + halfDegLat];
}

function renderFrameCanvas(params: {
  data: Uint16Array;
  width: number;
  height: number;
  metric: TimelapseMetric;
  colormap: ColormapName;
  calFn: ((dn: number) => number) | null;
  dateStr: string;
  platform: string;
  wrs: string;
  isNative30m: boolean;
}): { dataUrl: string; peakLabel: string } {
  const { data, width, height, metric, colormap, calFn, dateStr, platform, wrs, isNative30m } = params;
  const lut = getColormapLut(colormap);
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;
  const sctx = srcCanvas.getContext('2d')!;
  const img = sctx.createImageData(width, height);
  const rgba = img.data;

  let lo = Infinity;
  let hi = -Infinity;
  const vals = new Float32Array(width * height);
  vals.fill(NaN);

  for (let i = 0; i < width * height; i++) {
    const dn = data[i];
    if (dn === 0) continue;
    const v = metric === 'swir-b7' ? dn : calFn ? calFn(dn) : NaN;
    if (!Number.isFinite(v)) continue;
    vals[i] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }

  const minStretch = metric === 'swir-b7' ? 4950 : Number.isFinite(lo) ? lo : 0;
  const maxStretch =
    metric === 'swir-b7'
      ? Math.max(8500, Number.isFinite(hi) ? hi : 12000)
      : Number.isFinite(hi) && hi > minStretch
        ? hi
        : minStretch + 20;
  const span = Math.max(0.001, maxStretch - minStretch);

  for (let i = 0; i < width * height; i++) {
    const v = vals[i];
    const p = i * 4;
    if (!Number.isFinite(v)) {
      rgba[p] = 10;
      rgba[p + 1] = 13;
      rgba[p + 2] = 18;
      rgba[p + 3] = 255;
      continue;
    }
    const rawNorm = Math.max(0, Math.min(1, (v - minStretch) / span));
    const norm = metric === 'swir-b7' ? Math.pow(rawNorm, 0.45) : rawNorm;
    const cIdx = Math.min(255, Math.max(0, Math.round(norm * 255))) * 3;
    rgba[p] = lut[cIdx];
    rgba[p + 1] = lut[cIdx + 1];
    rgba[p + 2] = lut[cIdx + 2];
    rgba[p + 3] = 255;
  }
  sctx.putImageData(img, 0, 0);

  const OUT = 540;
  const FOOTER = 44;
  const out = document.createElement('canvas');
  out.width = OUT;
  out.height = OUT + FOOTER;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#0a0d12';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(srcCanvas, 0, 0, OUT, OUT);

  // Crisp burned-in Copernicus-style telemetry bar
  ctx.fillStyle = '#0c1016';
  ctx.fillRect(0, OUT, OUT, FOOTER);
  ctx.strokeStyle = '#252f3d';
  ctx.beginPath();
  ctx.moveTo(0, OUT + 0.5);
  ctx.lineTo(OUT, OUT + 0.5);
  ctx.stroke();

  const peakLabel =
    metric === 'swir-b7'
      ? Number.isFinite(hi)
        ? `Peak ${Math.round(hi).toLocaleString()} DN`
        : '—'
      : Number.isFinite(hi)
        ? `Max ${hi.toFixed(1)} °C`
        : '—';

  ctx.fillStyle = '#eef2f6';
  ctx.font = '600 13px "IBM Plex Mono", monospace';
  ctx.fillText(dateStr, 14, OUT + 26);

  ctx.fillStyle = '#8c9aad';
  ctx.font = '12px "IBM Plex Mono", monospace';
  ctx.fillText(`${platform}  WRS ${wrs}${isNative30m ? '  30m' : ''}`, 114, OUT + 26);

  ctx.fillStyle = '#e59a24';
  ctx.textAlign = 'right';
  ctx.font = '600 12.5px "IBM Plex Mono", monospace';
  ctx.fillText(peakLabel, OUT - 14, OUT + 26);
  ctx.textAlign = 'left';

  return { dataUrl: out.toDataURL('image/png'), peakLabel };
}

export const TimelapseModal: React.FC<TimelapseModalProps> = ({
  open,
  onClose,
  aoiBbox,
  pinnedMarkers,
  savedPins,
  mapCamera,
  activeScene,
  activePreset,
  activeColormap,
  onSelectScene,
}) => {
  const [metric, setMetric] = useState<TimelapseMetric>(() =>
    activePreset === 'swir-b7-osint' ||
    activePreset === 'swir-fire' ||
    activePreset === 'swir-thermal-fusion'
      ? 'swir-b7'
      : 'thermal-b10'
  );
  const [span, setSpan] = useState<TimelapseSpan>('1y');
  const [fps, setFps] = useState<number>(2);
  const [frames, setFrames] = useState<TimelapseFrame[]>([]);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const runSeqRef = useRef(0);

  const region = useMemo(() => {
    if (aoiBbox) {
      return {
        bbox: aoiBbox,
        label: `Drawn AOI (${((aoiBbox[1] + aoiBbox[3]) / 2).toFixed(3)}°, ${((aoiBbox[0] + aoiBbox[2]) / 2).toFixed(3)}°)`,
      };
    }
    if (pinnedMarkers.length > 0) {
      const p = pinnedMarkers[pinnedMarkers.length - 1];
      return {
        bbox: pointBbox(p.lng, p.lat, 0.045),
        label: `POI Pin #${pinnedMarkers.length} ±5 km`,
      };
    }
    if (savedPins.length > 0 && activeScene) {
      const m = savedPins.find((p) => p.scene.id === activeScene.id);
      if (m) {
        return {
          bbox: pointBbox(m.center[0], m.center[1], 0.045),
          label: `Pin: ${m.title}`,
        };
      }
    }
    return {
      bbox: pointBbox(mapCamera.lng, mapCamera.lat, 0.055),
      label: `Map Centre ±6 km (${mapCamera.lat.toFixed(3)}°, ${mapCamera.lng.toFixed(3)}°)`,
    };
  }, [aoiBbox, pinnedMarkers, savedPins, activeScene, mapCamera]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const buildTimelapse = async (
    targetMetric: TimelapseMetric,
    targetSpan: TimelapseSpan
  ) => {
    const seq = ++runSeqRef.current;
    setLoading(true);
    setError(null);
    setFrames([]);
    setFrameIdx(0);
    setProgress({ done: 0, total: 0 });

    try {
      const anchorMs = activeScene
        ? Date.parse(activeScene.properties.datetime)
        : Date.now();
      const nowMs = Date.now();
      const spanMs = SPAN_DAYS[targetSpan] * 86_400_000;
      const endMs = Math.min(nowMs, Math.max(anchorMs + 30 * 86_400_000, anchorMs));
      const startMs = endMs - spanMs;

      const chunkCount = targetSpan === '2y' ? 2 : 1;
      const chunkMs = spanMs / chunkCount;
      const resList = await Promise.all(
        Array.from({ length: chunkCount }, (_, ci) =>
          searchLandsatScenes(region.bbox, {
            orbitMode: 'night-only',
            maxSunElevation: 0,
            maxCloudCover: 100,
            startDate: new Date(startMs + ci * chunkMs).toISOString().slice(0, 10),
            endDate: new Date(
              ci === chunkCount - 1 ? endMs : startMs + (ci + 1) * chunkMs
            )
              .toISOString()
              .slice(0, 10),
            selectedMonths: [],
            platforms: ['LANDSAT_8', 'LANDSAT_9'],
            collectionCategory: 'all',
            wrsPath: '',
            wrsRow: '',
            sortBy: 'newest',
            limit: 60,
          })
        )
      );
      if (runSeqRef.current !== seq) return;

      const bandKey = targetMetric === 'swir-b7' ? 'swir22' : 'lwir11';
      const byDay = new Map<string, StacItem>();
      for (const r of resList) {
        for (const f of r.features ?? []) {
          if (!f.assets?.[bandKey]) continue;
          const day = f.properties.datetime.slice(0, 10);
          if (!byDay.has(day)) byDay.set(day, f);
        }
      }

      let sorted = Array.from(byDay.values()).sort((a, b) =>
        a.properties.datetime.localeCompare(b.properties.datetime)
      );
      const maxFrames = 14;
      if (sorted.length > maxFrames) {
        const picked: StacItem[] = [];
        for (let i = 0; i < maxFrames; i++) {
          picked.push(sorted[Math.round((i / (maxFrames - 1)) * (sorted.length - 1))]);
        }
        sorted = picked;
      }

      if (sorted.length === 0) {
        setError('No nighttime Landsat 8/9 passes found in this window.');
        setLoading(false);
        return;
      }

      setProgress({ done: 0, total: sorted.length });
      const cmap: ColormapName =
        targetMetric === 'swir-b7'
          ? 'ember-glow'
          : activeColormap === 'ember-glow'
            ? 'inferno'
            : activeColormap;

      const built: TimelapseFrame[] = [];
      for (let i = 0; i < sorted.length; i += 4) {
        if (runSeqRef.current !== seq) return;
        const batch = sorted.slice(i, i + 4);
        const results = await Promise.all(
          batch.map(async (scene): Promise<TimelapseFrame | null> => {
            try {
              const [win, mtl] = await Promise.all([
                fetchNativeCogWindow(scene, bandKey, region.bbox, 512).catch(() => null),
                targetMetric === 'thermal-b10'
                  ? fetchSceneMtl(scene)
                  : Promise.resolve(null),
              ]);
              let data: Uint16Array;
              let width: number;
              let height: number;
              let isNative30m = false;

              if (win && win.data.length > 0) {
                data = win.data;
                width = win.width;
                height = win.height;
                isNative30m = win.isNative30m;
              } else {
                const ov = await fetchBandOverview(scene, bandKey, false);
                const pb = aoiBboxToPixelBounds(region.bbox, scene, ov.width, ov.height);
                if (!pb) return null;
                width = pb.maxCol - pb.minCol + 1;
                height = pb.maxRow - pb.minRow + 1;
                data = new Uint16Array(width * height);
                for (let r = 0; r < height; r++) {
                  const srcOff = (pb.minRow + r) * ov.width + pb.minCol;
                  data.set(ov.data.subarray(srcOff, srcOff + width), r * width);
                }
              }

              const dateStr = scene.properties.datetime.slice(0, 10);
              const platform = scene.properties.platform === 'LANDSAT_9' ? 'L9' : 'L8';
              const wrs = `${scene.properties['landsat:wrs_path']}/${scene.properties['landsat:wrs_row']}`;
              const rendered = renderFrameCanvas({
                data,
                width,
                height,
                metric: targetMetric,
                colormap: cmap,
                calFn: mtl ? (dn) => dnToCelsius(dn, 10, mtl) : null,
                dateStr,
                platform,
                wrs,
                isNative30m,
              });
              return {
                dateStr,
                scene,
                platform,
                wrs,
                peakLabel: rendered.peakLabel,
                isNative30m,
                dataUrl: rendered.dataUrl,
              };
            } catch {
              return null;
            }
          })
        );
        if (runSeqRef.current !== seq) return;
        for (const f of results) if (f) built.push(f);
        built.sort((a, b) => a.dateStr.localeCompare(b.dateStr));
        setFrames([...built]);
        setProgress({ done: Math.min(sorted.length, i + batch.length), total: sorted.length });
      }
    } catch (err) {
      if (runSeqRef.current !== seq) return;
      setError(err instanceof Error ? err.message : 'Timelapse generation failed');
    } finally {
      if (runSeqRef.current === seq) setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void buildTimelapse(metric, span);
    return () => {
      runSeqRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, metric, span, region.label]);

  useEffect(() => {
    if (!open || !playing || frames.length <= 1) return;
    const id = window.setInterval(() => {
      setFrameIdx((idx) => (idx + 1) % frames.length);
    }, Math.round(1000 / fps));
    return () => window.clearInterval(id);
  }, [open, playing, frames.length, fps]);

  const supportedVideoFormat = useMemo(() => {
    if (typeof MediaRecorder === 'undefined') return null;
    if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) {
      return { mime: 'video/webm;codecs=vp9', ext: 'webm', label: 'Export WebM' };
    }
    if (MediaRecorder.isTypeSupported('video/webm')) {
      return { mime: 'video/webm', ext: 'webm', label: 'Export WebM' };
    }
    if (MediaRecorder.isTypeSupported('video/mp4')) {
      return { mime: 'video/mp4', ext: 'mp4', label: 'Export MP4' };
    }
    return null;
  }, []);

  const handleExportVideo = async () => {
    if (frames.length === 0 || recording || !supportedVideoFormat) return;
    setRecording(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 540;
      canvas.height = 584;
      const ctx = canvas.getContext('2d')!;
      const stream = canvas.captureStream(fps);
      const rec = new MediaRecorder(stream, {
        mimeType: supportedVideoFormat.mime,
        videoBitsPerSecond: 3_500_000,
      });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      const done = new Promise<Blob>((resolve) => {
        rec.onstop = () => resolve(new Blob(chunks, { type: supportedVideoFormat.mime }));
      });
      rec.start();

      const delayMs = Math.round(1000 / fps);
      for (const fr of frames) {
        const img = new Image();
        img.src = fr.dataUrl;
        await img.decode();
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        await new Promise((r) => setTimeout(r, delayMs));
      }
      rec.stop();
      const blob = await done;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nightsight-timelapse-${metric}-${span}.${supportedVideoFormat.ext}`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setRecording(false);
    }
  };

  if (!open) return null;

  const current = frames[Math.min(frameIdx, Math.max(0, frames.length - 1))] ?? null;
  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="NightSight Timelapse"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[600px] bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
      >
        <div className="px-4 py-3 bg-[#0c1016] border-b border-[#252f3d] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-[#eef2f6]">
              Animated Timelapse
            </h2>
            <p className="text-[11px] font-mono text-[#8c9aad] truncate mt-0.5">
              {region.label}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleExportVideo()}
              disabled={frames.length === 0 || recording || !supportedVideoFormat}
              title={
                supportedVideoFormat
                  ? `Export animated timelapse (${supportedVideoFormat.ext.toUpperCase()})`
                  : 'Video recording is not supported in this browser; use Frame PNG below'
              }
              className="px-2.5 py-1 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] disabled:opacity-40 text-[#0a0d12] text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {recording
                  ? 'Encoding…'
                  : supportedVideoFormat
                    ? supportedVideoFormat.label
                    : 'Use Frame PNG'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void buildTimelapse(metric, span)}
              disabled={loading}
              title="Rebuild timelapse frames"
              aria-label="Refresh timelapse"
              className="p-1.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-40 border border-[#2b3646] text-[#d6dce6] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#e59a24]' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              aria-label="Close timelapse"
              className="p-1.5 rounded-[2px] text-[#8c9aad] hover:text-[#eef2f6] hover:bg-[#1f2937] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="h-[3px] w-full bg-[#0c1016] overflow-hidden">
          <div
            className={`h-full bg-[#e59a24] transition-[width] duration-200 ${
              loading ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ width: `${loading ? Math.max(10, pct) : 100}%` }}
          />
        </div>

        <div className="px-4 py-2 bg-[#0e131a] border-b border-[#252f3d] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="grid grid-cols-2 border border-[#252f3d] bg-[#0c1016] font-medium">
            <button
              type="button"
              onClick={() => setMetric('swir-b7')}
              className={`px-2.5 py-1 border-r border-[#252f3d] cursor-pointer ${
                metric === 'swir-b7'
                  ? 'bg-[#18202b] text-[#e59a24]'
                  : 'text-[#8c9aad] hover:text-[#eef2f6]'
              }`}
            >
              SWIR B7 Flares
            </button>
            <button
              type="button"
              onClick={() => setMetric('thermal-b10')}
              className={`px-2.5 py-1 cursor-pointer ${
                metric === 'thermal-b10'
                  ? 'bg-[#18202b] text-[#e59a24]'
                  : 'text-[#8c9aad] hover:text-[#eef2f6]'
              }`}
            >
              Thermal B10
            </button>
          </div>

          <div className="flex items-center gap-1 font-mono">
            {(['3m', '6m', '1y', '2y'] as TimelapseSpan[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setSpan(k)}
                className={`px-2 py-1 rounded-[2px] border uppercase cursor-pointer ${
                  span === k
                    ? 'bg-[#e59a24]/15 border-[#e59a24]/70 text-[#e59a24] font-semibold'
                    : 'bg-[#0c1016] border-[#252f3d] text-[#8c9aad] hover:text-[#eef2f6]'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-3">
          {error && (
            <div className="p-3 rounded-[2px] bg-[#2a1517] border border-[#d9534f]/50 text-[#f3b3b1] text-xs">
              {error}
            </div>
          )}

          <div className="bg-[#0a0d12] border border-[#252f3d] rounded-[2px] overflow-hidden flex items-center justify-center min-h-[300px]">
            {current ? (
              <img
                src={current.dataUrl}
                alt={`Timelapse frame ${current.dateStr}`}
                className="w-full max-w-[440px] h-auto block"
              />
            ) : (
              <span className="text-xs font-mono text-[#667589]">
                {loading
                  ? `Streaming 30 m COG frames (${progress.done}/${progress.total || '…'})…`
                  : 'No frames available'}
              </span>
            )}
          </div>

          {/* Playback & Scrubber Bar */}
          {frames.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  title={playing ? 'Pause playback' : 'Play timelapse'}
                  aria-label={playing ? 'Pause timelapse' : 'Play timelapse'}
                  className="p-1.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#283240] text-[#e59a24] cursor-pointer"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setFrameIdx((i) => (i - 1 + frames.length) % frames.length);
                  }}
                  title="Previous frame"
                  aria-label="Previous frame"
                  className="p-1.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#283240] text-[#d6dce6] cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, frames.length - 1)}
                  value={Math.min(frameIdx, Math.max(0, frames.length - 1))}
                  onChange={(e) => {
                    setPlaying(false);
                    setFrameIdx(Number(e.target.value));
                  }}
                  className="flex-1 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setFrameIdx((i) => (i + 1) % frames.length);
                  }}
                  title="Next frame"
                  aria-label="Next frame"
                  className="p-1.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#283240] text-[#d6dce6] cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                  aria-label="Playback speed"
                  className="bg-[#0c1016] border border-[#283240] rounded-[2px] px-1.5 py-1 text-[11px] font-mono text-[#eef2f6]"
                >
                  {[1, 2, 4, 6].map((v) => (
                    <option key={v} value={v}>
                      {v} fps
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-[#8c9aad]">
                <span>
                  Frame {Math.min(frameIdx + 1, frames.length)} / {frames.length}
                </span>
                <div className="flex items-center gap-2">
                  {current && (
                    <>
                      <a
                        href={current.dataUrl}
                        download={`nightsight-${current.dateStr}.png`}
                        className="text-[#9aa7b8] hover:text-[#eef2f6] inline-flex items-center gap-1"
                      >
                        <ImageIcon className="w-3 h-3" />
                        <span>Frame PNG</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectScene(current.scene);
                          onClose();
                        }}
                        className="text-[#e59a24] hover:underline cursor-pointer"
                      >
                        Load {current.dateStr} →
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import type {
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

interface TimeSeriesModalProps {
  open: boolean;
  onClose: () => void;
  aoiBbox: [number, number, number, number] | null;
  pinnedMarkers: PinnedMarker[];
  savedPins: SavedPin[];
  initialPinId?: string | null;
  mapCamera: MapCameraState;
  activeScene: StacItem | null;
  activePreset: VisualizationPresetId;
  onSelectScene: (item: StacItem) => void;
}

interface TargetRegionOption {
  id: string;
  label: string;
  shortLabel: string;
  bbox: [number, number, number, number];
  anchorMs?: number;
}

function pointBbox(
  lng: number,
  lat: number,
  halfDegLat: number
): [number, number, number, number] {
  const dLng = halfDegLat / Math.max(0.25, Math.cos((lat * Math.PI) / 180));
  return [lng - dLng, lat - halfDegLat, lng + dLng, lat + halfDegLat];
}

type SeriesMetric = 'swir-flare' | 'thermal-b10';
type TimeSpanKey = '3m' | '6m' | '1y' | '2y' | '5y';

export interface TimeSeriesPoint {
  dateStr: string;
  datetime: string;
  scene: StacItem;
  platform: string;
  wrs: string;
  min: number;
  mean: number;
  p95: number;
  max: number;
  flarePixels: number;
  validPixels: number;
}

const SPAN_DAYS: Record<TimeSpanKey, number> = {
  '3m': 92,
  '6m': 183,
  '1y': 366,
  '2y': 731,
  '5y': 1826,
};

function buildTargetOptions(
  aoiBbox: [number, number, number, number] | null,
  pinnedMarkers: PinnedMarker[],
  savedPins: SavedPin[],
  mapCamera: MapCameraState
): TargetRegionOption[] {
  const opts: TargetRegionOption[] = [];
  if (aoiBbox) {
    const lat = (aoiBbox[1] + aoiBbox[3]) / 2;
    const lng = (aoiBbox[0] + aoiBbox[2]) / 2;
    opts.push({
      id: 'aoi',
      shortLabel: 'Drawn AOI',
      label: `Drawn AOI (${lat.toFixed(3)}°, ${lng.toFixed(3)}°)`,
      bbox: aoiBbox,
    });
  }
  for (let i = pinnedMarkers.length - 1; i >= 0; i--) {
    const p = pinnedMarkers[i];
    opts.push({
      id: `poi:${p.id}`,
      shortLabel: `POI Pin #${i + 1}`,
      label: `POI Pin #${i + 1} (${p.lat.toFixed(4)}°, ${p.lng.toFixed(4)}°)`,
      bbox: pointBbox(p.lng, p.lat, 0.012),
    });
  }
  for (const pin of savedPins) {
    const [lng, lat] = pin.center;
    const anchor = Date.parse(pin.scene.properties.datetime);
    opts.push({
      id: `pin:${pin.id}`,
      shortLabel: `Pin: ${pin.title}`,
      label: `Pin: ${pin.title} (${lat.toFixed(4)}°, ${lng.toFixed(4)}°)`,
      bbox: pointBbox(lng, lat, 0.018),
      anchorMs: Number.isFinite(anchor) ? anchor : undefined,
    });
  }
  opts.push({
    id: 'center',
    shortLabel: 'Map Centre (±2.8 km)',
    label: `Map Centre ±2.8 km (${mapCamera.lat.toFixed(4)}°, ${mapCamera.lng.toFixed(4)}°)`,
    bbox: pointBbox(mapCamera.lng, mapCamera.lat, 0.025),
  });
  return opts;
}

export const TimeSeriesModal: React.FC<TimeSeriesModalProps> = ({
  open,
  onClose,
  aoiBbox,
  pinnedMarkers,
  savedPins,
  initialPinId = null,
  mapCamera,
  activeScene,
  activePreset,
  onSelectScene,
}) => {
  const [metric, setMetric] = useState<SeriesMetric>(() =>
    activePreset === 'swir-b7-osint' ||
    activePreset === 'swir-fire' ||
    activePreset === 'swir-thermal-fusion'
      ? 'swir-flare'
      : 'thermal-b10'
  );
  const [span, setSpan] = useState<TimeSpanKey>('1y');
  const [selectedTargetId, setSelectedTargetId] = useState<string>('center');
  const [points, setPoints] = useState<TimeSeriesPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
    available: number;
    native30m: boolean;
  }>({
    done: 0,
    total: 0,
    available: 0,
    native30m: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const runSeqRef = useRef(0);

  const targetOptions = useMemo(
    () => buildTargetOptions(aoiBbox, pinnedMarkers, savedPins, mapCamera),
    [aoiBbox, pinnedMarkers, savedPins, mapCamera]
  );

  // Pick smart default target whenever the modal opens or initialPinId changes
  useEffect(() => {
    if (!open) return;
    if (initialPinId && targetOptions.some((o) => o.id === `pin:${initialPinId}`)) {
      setSelectedTargetId(`pin:${initialPinId}`);
      return;
    }
    if (aoiBbox) {
      setSelectedTargetId('aoi');
      return;
    }
    if (pinnedMarkers.length > 0) {
      setSelectedTargetId(`poi:${pinnedMarkers[pinnedMarkers.length - 1].id}`);
      return;
    }
    if (activeScene) {
      const matchedPin = savedPins.find((p) => p.scene.id === activeScene.id);
      if (matchedPin) {
        setSelectedTargetId(`pin:${matchedPin.id}`);
        return;
      }
    }
    setSelectedTargetId('center');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPinId]);

  const region = useMemo(
    () =>
      targetOptions.find((o) => o.id === selectedTargetId) ??
      targetOptions[0],
    [targetOptions, selectedTargetId]
  );

  // Sync default metric when opening
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const runAnalysis = async (
    targetMetric: SeriesMetric,
    targetSpan: TimeSpanKey
  ) => {
    const seq = ++runSeqRef.current;
    setLoading(true);
    setError(null);
    setPoints([]);
    setHoverIdx(null);
    setProgress({ done: 0, total: 0, available: 0, native30m: false });

    try {
      const anchorMs =
        region.anchorMs ??
        (activeScene
          ? Date.parse(activeScene.properties.datetime)
          : Date.now());
      const nowMs = Date.now();
      const spanMs = SPAN_DAYS[targetSpan] * 86_400_000;
      // Window ends at max(anchor + 30d, now) capped at today, or centered around historical anchor
      const endMs = Math.min(nowMs, Math.max(anchorMs + 30 * 86_400_000, anchorMs));
      const startMs = endMs - spanMs;
      const startDate = new Date(startMs).toISOString().slice(0, 10);
      const endDate = new Date(endMs).toISOString().slice(0, 10);

      // Partition multi-year ranges into yearly chunks so STAC page limits never truncate older years
      const chunkCount = targetSpan === '5y' ? 5 : targetSpan === '2y' ? 2 : 1;
      const chunkMs = spanMs / chunkCount;
      const chunkQueries = Array.from({ length: chunkCount }, (_, ci) => {
        const cStart = new Date(startMs + ci * chunkMs).toISOString().slice(0, 10);
        const cEnd = new Date(
          ci === chunkCount - 1 ? endMs : startMs + (ci + 1) * chunkMs
        )
          .toISOString()
          .slice(0, 10);
        return searchLandsatScenes(region.bbox, {
          orbitMode: 'night-only',
          maxSunElevation: 0,
          maxCloudCover: 100,
          startDate: cStart,
          endDate: cEnd,
          selectedMonths: [],
          platforms: ['LANDSAT_8', 'LANDSAT_9'],
          collectionCategory: 'all',
          wrsPath: '',
          wrsRow: '',
          sortBy: 'newest',
          limit: 80,
        });
      });

      const chunkResponses = await Promise.all(chunkQueries);
      if (runSeqRef.current !== seq) return;

      const bandKey = targetMetric === 'swir-flare' ? 'swir22' : 'lwir11';
      // Deduplicate by UTC day across all chunks
      const byDay = new Map<string, StacItem>();
      for (const res of chunkResponses) {
        for (const feat of res.features ?? []) {
          if (!feat.assets?.[bandKey]) continue;
          const day = feat.properties.datetime.slice(0, 10);
          if (!byDay.has(day)) byDay.set(day, feat);
        }
      }

      let sorted = Array.from(byDay.values()).sort((a, b) =>
        a.properties.datetime.localeCompare(b.properties.datetime)
      );
      const totalAvailableDays = sorted.length;

      // Sample evenly across the entire discovered span (up to 24 passes for <=1Y, 32 for 2Y/5Y)
      const maxSamples = targetSpan === '2y' || targetSpan === '5y' ? 32 : 24;
      if (sorted.length > maxSamples) {
        const picked: StacItem[] = [];
        for (let i = 0; i < maxSamples; i++) {
          const idx = Math.round((i / (maxSamples - 1)) * (sorted.length - 1));
          picked.push(sorted[idx]);
        }
        sorted = picked;
      }

      if (sorted.length === 0) {
        setError(
          `No nighttime Landsat 8/9 passes found between ${startDate} and ${endDate} for this area. Try a wider time window.`
        );
        setLoading(false);
        return;
      }

      setProgress({
        done: 0,
        total: sorted.length,
        available: totalAvailableDays,
        native30m: false,
      });
      const collected: TimeSeriesPoint[] = [];
      let anyNative30m = false;
      const BATCH_SIZE = 6;

      for (let i = 0; i < sorted.length; i += BATCH_SIZE) {
        if (runSeqRef.current !== seq) return;
        const chunk = sorted.slice(i, i + BATCH_SIZE);
        const batchResults = await Promise.all(
          chunk.map(async (scene): Promise<TimeSeriesPoint | null> => {
            try {
              const [nativeWin, mtl] = await Promise.all([
                fetchNativeCogWindow(scene, bandKey, region.bbox, 512).catch(() => null),
                targetMetric === 'thermal-b10'
                  ? fetchSceneMtl(scene)
                  : Promise.resolve(null),
              ]);

              const vals: number[] = [];
              let flarePixels = 0;

              if (nativeWin && nativeWin.data.length > 0) {
                if (nativeWin.isNative30m) anyNative30m = true;
                const arr = nativeWin.data;
                for (let k = 0; k < arr.length; k++) {
                  const dn = arr[k];
                  if (dn === 0) continue;
                  if (targetMetric === 'swir-flare') {
                    vals.push(dn);
                    if (dn >= 6000) flarePixels += 1;
                  } else if (mtl) {
                    const tempC = dnToCelsius(dn, 10, mtl);
                    if (Number.isFinite(tempC) && tempC > -95 && tempC < 250) {
                      vals.push(tempC);
                    }
                  }
                }
              } else {
                const ov = await fetchBandOverview(scene, bandKey, false);
                const pxBounds = aoiBboxToPixelBounds(
                  region.bbox,
                  scene,
                  ov.width,
                  ov.height
                );
                if (!pxBounds) return null;

                for (let r = pxBounds.minRow; r <= pxBounds.maxRow; r++) {
                  const rowOff = r * ov.width;
                  for (let c = pxBounds.minCol; c <= pxBounds.maxCol; c++) {
                    const dn = ov.data[rowOff + c];
                    if (dn === 0) continue;
                    if (targetMetric === 'swir-flare') {
                      vals.push(dn);
                      if (dn >= 6000) flarePixels += 1;
                    } else if (mtl) {
                      const tempC = dnToCelsius(dn, 10, mtl);
                      if (Number.isFinite(tempC) && tempC > -95 && tempC < 250) {
                        vals.push(tempC);
                      }
                    }
                  }
                }
              }

              if (vals.length === 0) return null;
              vals.sort((a, b) => a - b);
              let sum = 0;
              for (let k = 0; k < vals.length; k++) sum += vals[k];
              const min = vals[0];
              const max = vals[vals.length - 1];
              const mean = sum / vals.length;
              const p95 = vals[Math.floor((vals.length - 1) * 0.95)];
              const wrs = `${scene.properties['landsat:wrs_path']}/${scene.properties['landsat:wrs_row']}`;
              return {
                dateStr: scene.properties.datetime.slice(0, 10),
                datetime: scene.properties.datetime,
                scene,
                platform:
                  scene.properties.platform === 'LANDSAT_9' ? 'L9' : 'L8',
                wrs,
                min,
                mean,
                p95,
                max,
                flarePixels,
                validPixels: vals.length,
              };
            } catch {
              return null;
            }
          })
        );

        if (runSeqRef.current !== seq) return;
        for (const pt of batchResults) {
          if (pt) collected.push(pt);
        }
        collected.sort((a, b) => a.datetime.localeCompare(b.datetime));
        setPoints([...collected]);
        setProgress({
          done: Math.min(sorted.length, i + chunk.length),
          total: sorted.length,
          available: totalAvailableDays,
          native30m: anyNative30m,
        });
      }

      if (collected.length === 0) {
        setError('Passes were found, but none contained valid pixels inside the selected region.');
      }
    } catch (err) {
      if (runSeqRef.current !== seq) return;
      setError(
        err instanceof Error ? err.message : 'Time series query failed'
      );
    } finally {
      if (runSeqRef.current === seq) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!open) return;
    void runAnalysis(metric, span);
    return () => {
      runSeqRef.current += 1;
    };
  }, [open, metric, span, region.label]);

  if (!open) return null;

  const isSwir = metric === 'swir-flare';
  const unit = isSwir ? 'DN' : '°C';
  const primaryVal = (p: TimeSeriesPoint) => (isSwir ? p.max : p.mean);

  const summary = (() => {
    if (points.length === 0) return null;
    const peak = Math.max(...points.map((p) => p.max));
    const avg =
      points.reduce((acc, p) => acc + primaryVal(p), 0) / points.length;
    const activeFlarePasses = points.filter((p) => p.flarePixels > 0).length;
    const minVal = Math.min(...points.map((p) => p.min));
    return { peak, avg, activeFlarePasses, minVal };
  })();

  const handleExportCsv = () => {
    if (points.length === 0) return;
    const header = [
      'date_utc',
      'scene_id',
      'satellite',
      'wrs_path_row',
      `min_${unit}`,
      `mean_${unit}`,
      `p95_${unit}`,
      `max_${unit}`,
      'flare_pixels_ge_6000dn',
      'valid_pixels',
    ].join(',');
    const rows = points.map((p) =>
      [
        p.datetime,
        p.scene.id,
        p.platform,
        p.wrs,
        p.min.toFixed(2),
        p.mean.toFixed(2),
        p.p95.toFixed(2),
        p.max.toFixed(2),
        p.flarePixels,
        p.validPixels,
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nightsight-timeseries-${metric}-${span}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Chart geometry
  const W = 540;
  const H = 190;
  const PAD_L = 48;
  const PAD_R = 16;
  const PAD_T = 14;
  const PAD_B = 26;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const yDomain = (() => {
    if (points.length === 0) return [0, 100];
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of points) {
      lo = Math.min(lo, isSwir ? p.mean : p.min);
      hi = Math.max(hi, p.max);
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 100];
    const pad = Math.max(1, (hi - lo) * 0.12);
    return [isSwir ? Math.max(0, lo - pad * 0.3) : lo - pad, hi + pad];
  })();

  const xOf = (idx: number) =>
    points.length <= 1
      ? PAD_L + plotW / 2
      : PAD_L + (idx / (points.length - 1)) * plotW;
  const yOf = (v: number) => {
    const [lo, hi] = yDomain;
    const t = hi > lo ? (v - lo) / (hi - lo) : 0.5;
    return PAD_T + plotH * (1 - Math.max(0, Math.min(1, t)));
  };

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(primaryVal(p)).toFixed(1)}`)
    .join(' ');

  const bandAreaPath =
    points.length >= 2
      ? [
          ...points.map(
            (p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.max).toFixed(1)}`
          ),
          ...[...points]
            .reverse()
            .map(
              (p, revI) =>
                `L ${xOf(points.length - 1 - revI).toFixed(1)} ${yOf(isSwir ? p.mean : p.min).toFixed(1)}`
            ),
          'Z',
        ].join(' ')
      : '';

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;
  const progressPct =
    progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Statistical Time Series"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[660px] bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
      >
        {/* Header */}
        <div className="px-4 py-3 bg-[#0c1016] border-b border-[#252f3d] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-[#eef2f6]">
              Statistical Time Series
            </h2>
            <p className="text-[11px] font-mono text-[#8c9aad] truncate mt-0.5">
              {region.label}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={points.length === 0}
              className="px-2.5 py-1 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-40 border border-[#2b3646] text-[11px] font-medium text-[#d6dce6] flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#e59a24]" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => void runAnalysis(metric, span)}
              disabled={loading}
              title="Re-fetch time series samples"
              aria-label="Refresh time series"
              className="p-1.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] disabled:opacity-40 border border-[#2b3646] text-[#d6dce6] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#e59a24]' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              aria-label="Close time series"
              className="p-1.5 rounded-[2px] text-[#8c9aad] hover:text-[#eef2f6] hover:bg-[#1f2937] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Determinate progress bar */}
        <div className="h-[3px] w-full bg-[#0c1016] overflow-hidden">
          <div
            className={`h-full bg-[#e59a24] transition-[width] duration-200 ${
              loading ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ width: `${loading ? Math.max(10, progressPct) : 100}%` }}
          />
        </div>

        {/* Target Pin / AOI Selector (shown whenever AOI, POI markers, or Saved Pins exist) */}
        {targetOptions.length > 1 && (
          <div className="px-4 py-2 bg-[#0c1016] border-b border-[#1c2430] flex items-center gap-2 text-[11px]">
            <label
              htmlFor="ts-target-select"
              className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#8c9aad] shrink-0"
            >
              Target
            </label>
            <select
              id="ts-target-select"
              value={region.id}
              onChange={(e) => setSelectedTargetId(e.target.value)}
              className="flex-1 min-w-0 bg-[#11161d] border border-[#283240] rounded-[2px] px-2 py-1 text-[11px] font-mono text-[#eef2f6] focus:outline-none focus:border-[#e59a24] cursor-pointer"
            >
              {targetOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Controls Bar: Metric + Time Window */}
        <div className="px-4 py-2.5 bg-[#0e131a] border-b border-[#252f3d] flex flex-wrap items-center justify-between gap-2">
          <div className="grid grid-cols-2 border border-[#252f3d] bg-[#0c1016] text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setMetric('swir-flare')}
              className={`px-2.5 py-1.5 transition-colors cursor-pointer ${
                metric === 'swir-flare'
                  ? 'bg-[#e59a24]/15 text-[#e59a24] border-b border-[#e59a24]'
                  : 'text-[#8c9aad] hover:text-[#eef2f6]'
              }`}
            >
              SWIR B7 Flares (DN)
            </button>
            <button
              type="button"
              onClick={() => setMetric('thermal-b10')}
              className={`px-2.5 py-1.5 border-l border-[#252f3d] transition-colors cursor-pointer ${
                metric === 'thermal-b10'
                  ? 'bg-[#e59a24]/15 text-[#e59a24] border-b border-[#e59a24]'
                  : 'text-[#8c9aad] hover:text-[#eef2f6]'
              }`}
            >
              Thermal B10 (°C)
            </button>
          </div>

          <div className="flex items-center gap-1 font-mono text-[11px]">
            {(['3m', '6m', '1y', '2y', '5y'] as TimeSpanKey[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setSpan(k)}
                className={`px-2 py-1 rounded-[2px] border uppercase transition-colors cursor-pointer ${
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

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-3">
          {error && (
            <div className="p-3 rounded-[2px] bg-[#2a1517] border border-[#d9534f]/50 text-[#f3b3b1] text-xs">
              {error}
            </div>
          )}

          {/* SVG Time Series Chart */}
          <div className="bg-[#0a0d12] border border-[#252f3d] rounded-[2px] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#9aa7b8]">
                {isSwir
                  ? 'Peak SWIR B7 Radiance (DN) with Mean–Max range'
                  : 'Mean Brightness Temp (°C) with Min–Max range'}
              </span>
              <span className="font-mono text-[#8c9aad]">
                {loading && progress.total > 0
                  ? `Sampling ${progress.done} / ${progress.total} passes`
                  : hovered
                    ? `${hovered.dateStr} (${hovered.platform})  Max ${hovered.max.toFixed(isSwir ? 0 : 1)} ${unit}`
                    : `${
                        progress.available > points.length
                          ? `${points.length} of ${progress.available}`
                          : `${points.length}`
                      } passes${progress.native30m ? ' (30 m)' : ''}`}
              </span>
            </div>

            {points.length > 0 ? (
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-[190px] select-none"
                onMouseLeave={() => setHoverIdx(null)}
              >
                {/* Horizontal gridlines & Y ticks */}
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const v = yDomain[0] + (yDomain[1] - yDomain[0]) * t;
                  const y = yOf(v);
                  return (
                    <g key={t}>
                      <line
                        x1={PAD_L}
                        x2={W - PAD_R}
                        y1={y}
                        y2={y}
                        stroke="#1c2430"
                        strokeWidth="1"
                      />
                      <text
                        x={PAD_L - 6}
                        y={y + 3}
                        textAnchor="end"
                        fill="#667589"
                        fontSize="9.5"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {isSwir ? Math.round(v) : v.toFixed(1)}
                      </text>
                    </g>
                  );
                })}

                {/* Flare threshold reference line (6,000 DN) */}
                {isSwir && yDomain[1] >= 6000 && yDomain[0] <= 6000 && (
                  <line
                    x1={PAD_L}
                    x2={W - PAD_R}
                    y1={yOf(6000)}
                    y2={yOf(6000)}
                    stroke="#d9534f"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    opacity="0.7"
                  />
                )}

                {/* Shaded range band */}
                {bandAreaPath && (
                  <path d={bandAreaPath} fill="#e59a24" fillOpacity="0.12" />
                )}

                {/* Primary series line */}
                {points.length >= 2 && (
                  <path
                    d={linePath}
                    fill="none"
                    stroke="#e59a24"
                    strokeWidth="2"
                  />
                )}

                {/* X-axis date labels (first, middle, last) */}
                {Array.from(
                  new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])
                ).map((idx) => {
                  const pt = points[idx];
                  if (!pt) return null;
                  return (
                    <text
                      key={idx}
                      x={xOf(idx)}
                      y={H - 6}
                      textAnchor={
                        idx === 0
                          ? 'start'
                          : idx === points.length - 1
                            ? 'end'
                            : 'middle'
                      }
                      fill="#8c9aad"
                      fontSize="9.5"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {pt.dateStr}
                    </text>
                  );
                })}

                {/* Data points (click to jump to scene) */}
                {points.map((pt, i) => {
                  const cx = xOf(i);
                  const cy = yOf(primaryVal(pt));
                  const isHov = hoverIdx === i;
                  return (
                    <g
                      key={pt.scene.id}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoverIdx(i)}
                      onClick={() => {
                        onSelectScene(pt.scene);
                        onClose();
                      }}
                    >
                      <circle cx={cx} cy={cy} r={10} fill="transparent" />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isHov ? 4.5 : 3}
                        fill={isHov ? '#eef2f6' : '#e59a24'}
                        stroke="#0a0d12"
                        strokeWidth="1.5"
                      />
                    </g>
                  );
                })}
              </svg>
            ) : (
              <div className="h-[190px] flex items-center justify-center text-xs text-[#667589] font-mono">
                {loading
                  ? 'Querying USGS STAC and sampling COG overviews…'
                  : 'No data points in selected window'}
              </div>
            )}
          </div>

          {/* Summary Stat Strip */}
          {summary && (
            <div className="grid grid-cols-4 border border-[#252f3d] divide-x divide-[#252f3d] bg-[#0c1016] text-[11px] font-mono">
              <div className="px-2.5 py-2">
                <div className="text-[9.5px] text-[#667589]">PASSES</div>
                <div className="text-[#eef2f6] font-semibold mt-0.5">
                  {points.length}
                </div>
              </div>
              <div className="px-2.5 py-2">
                <div className="text-[9.5px] text-[#667589]">PEAK</div>
                <div className="text-[#e59a24] font-semibold mt-0.5">
                  {isSwir ? Math.round(summary.peak).toLocaleString() : summary.peak.toFixed(1)} {unit}
                </div>
              </div>
              <div className="px-2.5 py-2">
                <div className="text-[9.5px] text-[#667589]">MEAN</div>
                <div className="text-[#d6dce6] font-semibold mt-0.5">
                  {isSwir ? Math.round(summary.avg).toLocaleString() : summary.avg.toFixed(1)} {unit}
                </div>
              </div>
              <div className="px-2.5 py-2">
                <div className="text-[9.5px] text-[#667589]">
                  {isSwir ? 'FLARE PASSES' : 'MIN'}
                </div>
                <div className="text-[#eef2f6] font-semibold mt-0.5">
                  {isSwir
                    ? `${summary.activeFlarePasses} / ${points.length}`
                    : `${summary.minVal.toFixed(1)} ${unit}`}
                </div>
              </div>
            </div>
          )}

          {/* Compact Pass Table (click any row to load scene) */}
          {points.length > 0 && (
            <div className="border border-[#252f3d] bg-[#0c1016] max-h-40 overflow-y-auto">
              <table className="w-full text-left font-mono text-[10.5px]">
                <thead className="sticky top-0 bg-[#11161d] border-b border-[#252f3d] text-[#8c9aad]">
                  <tr>
                    <th className="px-2.5 py-1.5 font-medium">Date</th>
                    <th className="px-2 py-1.5 font-medium">Sat</th>
                    <th className="px-2 py-1.5 font-medium">WRS</th>
                    <th className="px-2 py-1.5 font-medium text-right">Mean</th>
                    <th className="px-2 py-1.5 font-medium text-right">Max</th>
                    {isSwir && (
                      <th className="px-2.5 py-1.5 font-medium text-right">
                        Flare px
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1c2430]">
                  {[...points].reverse().map((pt) => (
                    <tr
                      key={pt.scene.id}
                      onClick={() => {
                        onSelectScene(pt.scene);
                        onClose();
                      }}
                      className="hover:bg-[#18202b] cursor-pointer text-[#d6dce6]"
                    >
                      <td className="px-2.5 py-1.5 text-[#eef2f6]">{pt.dateStr}</td>
                      <td className="px-2 py-1.5 text-[#8c9aad]">{pt.platform}</td>
                      <td className="px-2 py-1.5 text-[#8c9aad]">{pt.wrs}</td>
                      <td className="px-2 py-1.5 text-right">
                        {isSwir ? Math.round(pt.mean).toLocaleString() : pt.mean.toFixed(1)}
                      </td>
                      <td className="px-2 py-1.5 text-right text-[#e59a24] font-semibold">
                        {isSwir ? Math.round(pt.max).toLocaleString() : pt.max.toFixed(1)}
                      </td>
                      {isSwir && (
                        <td className="px-2.5 py-1.5 text-right">
                          {pt.flarePixels}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

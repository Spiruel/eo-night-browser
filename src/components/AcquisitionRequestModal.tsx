import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Mail,
  X,
} from 'lucide-react';
import type { MapCameraState, StacItem } from '../types/landsat';
import { searchLandsatScenes } from '../services/stacService';
import { UI_ICONS } from '../constants/uiIcons';

const CalendarPlusIcon = UI_ICONS.requestAcq;
const USGS_DAR_URL = 'https://landsat.usgs.gov/landsat-data-acquisition-request';
const USGS_CALENDAR_URL = 'https://landsat.usgs.gov/landsat_acq#acquisitionCalendar';
const USGS_EMAIL = 'custserv@usgs.gov';

interface DiscoveredWrsTile {
  path: string;
  row: string;
  key: string;
  count: number;
  lastL8Date?: string;
  lastL9Date?: string;
  nextOverpasses: { date: string; sensor: 'L8' | 'L9' }[];
}

interface AcquisitionRequestModalProps {
  open: boolean;
  onClose: () => void;
  aoiBbox: [number, number, number, number] | null;
  mapCamera: MapCameraState;
  activeScene: StacItem | null;
}

function padWrs(val: string | number | undefined): string {
  const digits = String(val ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.padStart(3, '0').slice(-3);
}

function addDaysIso(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function computeNextOverpasses(
  lastL8Date?: string,
  lastL9Date?: string,
  fromDateIso?: string,
  count = 4
): { date: string; sensor: 'L8' | 'L9' }[] {
  const minMs = fromDateIso
    ? Date.parse(`${fromDateIso}T00:00:00Z`)
    : Date.now();
  const cycleMs = 16 * 86400 * 1000;
  const halfCycleMs = 8 * 86400 * 1000;
  const out: { date: string; sensor: 'L8' | 'L9'; ms: number }[] = [];

  const l8Base = lastL8Date
    ? Date.parse(`${lastL8Date.slice(0, 10)}T00:00:00Z`)
    : lastL9Date
      ? Date.parse(`${lastL9Date.slice(0, 10)}T00:00:00Z`) + halfCycleMs
      : NaN;
  const l9Base = lastL9Date
    ? Date.parse(`${lastL9Date.slice(0, 10)}T00:00:00Z`)
    : lastL8Date
      ? Date.parse(`${lastL8Date.slice(0, 10)}T00:00:00Z`) + halfCycleMs
      : NaN;

  const pushSeries = (baseMs: number, sensor: 'L8' | 'L9') => {
    if (!Number.isFinite(baseMs)) return;
    const steps = Math.max(0, Math.ceil((minMs - baseMs) / cycleMs));
    for (let k = 0; k < count; k++) {
      const ms = baseMs + (steps + k) * cycleMs;
      out.push({
        date: new Date(ms).toISOString().slice(0, 10),
        sensor,
        ms,
      });
    }
  };

  pushSeries(l8Base, 'L8');
  pushSeries(l9Base, 'L9');
  out.sort((a, b) => a.ms - b.ms);
  return out.slice(0, count).map(({ date, sensor }) => ({ date, sensor }));
}

export const AcquisitionRequestModal: React.FC<AcquisitionRequestModalProps> = ({
  open,
  onClose,
  aoiBbox,
  mapCamera,
  activeScene,
}) => {
  const today = useMemo(() => new Date(), []);
  const minDateFrom = useMemo(() => addDaysIso(today, 7), [today]);
  const defaultDateFrom = useMemo(() => addDaysIso(today, 14), [today]);
  const defaultDateTo = useMemo(() => addDaysIso(today, 104), [today]);

  const [targetSource, setTargetSource] = useState<'aoi' | 'scene' | 'center'>('scene');
  const [discovering, setDiscovering] = useState(false);
  const [discoverNote, setDiscoverNote] = useState<string | null>(null);
  const [tiles, setTiles] = useState<DiscoveredWrsTile[]>([]);

  const [sensorL9, setSensorL9] = useState(true);
  const [sensorL8, setSensorL8] = useState(true);
  const [node, setNode] = useState<'Ascending (Nighttime)' | 'Descending (Daytime)'>(
    'Ascending (Nighttime)'
  );
  const [wrsPath, setWrsPath] = useState('');
  const [wrsRow, setWrsRow] = useState('');
  const [dateFrom, setDateFrom] = useState(defaultDateFrom);
  const [dateTo, setDateTo] = useState(defaultDateTo);
  const [cloudCover, setCloudCover] = useState('20%');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (aoiBbox) setTargetSource('aoi');
    else if (activeScene) setTargetSource('scene');
    else setTargetSource('center');
  }, [open, aoiBbox, activeScene]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const activeBbox = useMemo<[number, number, number, number]>(() => {
    if (targetSource === 'aoi' && aoiBbox) return aoiBbox;
    if (targetSource === 'scene' && activeScene?.bbox) return activeScene.bbox;
    return [mapCamera.lng - 0.15, mapCamera.lat - 0.15, mapCamera.lng + 0.15, mapCamera.lat + 0.15];
  }, [targetSource, aoiBbox, activeScene, mapCamera.lng, mapCamera.lat]);

  const targetCenter = useMemo<[number, number]>(() => {
    return [
      (activeBbox[0] + activeBbox[2]) / 2,
      (activeBbox[1] + activeBbox[3]) / 2,
    ];
  }, [activeBbox]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const run = async () => {
      setDiscovering(true);
      setDiscoverNote(null);

      const byTile = new Map<
        string,
        { path: string; row: string; count: number; lastL8Date?: string; lastL9Date?: string }
      >();

      const addItem = (item: StacItem) => {
        const p = padWrs(item.properties['landsat:wrs_path']);
        const r = padWrs(item.properties['landsat:wrs_row']);
        if (!p || !r) return;
        const key = `${p}/${r}`;
        const existing = byTile.get(key) ?? { path: p, row: r, count: 0 };
        existing.count += 1;
        const dt = item.properties.datetime?.slice(0, 10);
        const plat = (item.properties.platform ?? '').toUpperCase();
        if (dt) {
          if (plat.includes('9') && (!existing.lastL9Date || dt > existing.lastL9Date)) {
            existing.lastL9Date = dt;
          } else if (plat.includes('8') && (!existing.lastL8Date || dt > existing.lastL8Date)) {
            existing.lastL8Date = dt;
          }
        }
        byTile.set(key, existing);
      };

      if (targetSource === 'scene' && activeScene) {
        addItem(activeScene);
      }

      try {
        const endIso = new Date().toISOString().slice(0, 10);
        const startIso = addDaysIso(new Date(), -730);
        const resp = await searchLandsatScenes(activeBbox, {
          startDate: startIso,
          endDate: endIso,
          selectedMonths: [],
          orbitMode: node === 'Ascending (Nighttime)' ? 'night-only' : 'day-only',
          maxSunElevation: 0,
          platforms: ['LANDSAT_8', 'LANDSAT_9'],
          collectionCategory: 'all',
          maxCloudCover: 100,
          wrsPath: '',
          wrsRow: '',
          sortBy: 'newest',
          limit: 40,
        });
        if (cancelled) return;
        for (const item of resp.features ?? []) {
          addItem(item);
        }
      } catch {
        // Keep seeded tile if present
      }

      if (cancelled) return;

      const sorted: DiscoveredWrsTile[] = Array.from(byTile.entries())
        .map(([key, t]) => ({
          ...t,
          key,
          nextOverpasses: computeNextOverpasses(t.lastL8Date, t.lastL9Date, dateFrom, 4),
        }))
        .sort((a, b) => b.count - a.count);

      setTiles(sorted);
      if (sorted.length > 0) {
        setWrsPath(sorted[0].path);
        setWrsRow(sorted[0].row);
        setDiscoverNote(
          sorted.length === 1
            ? `Auto-detected WRS-2 ${sorted[0].path}/${sorted[0].row} from ${sorted[0].count} recent pass${sorted[0].count === 1 ? '' : 'es'}.`
            : `Auto-detected ${sorted.length} overlapping WRS-2 tiles — pick one for the webform or export CSV for email.`
        );
      } else {
        setDiscoverNote(
          'No archived nighttime passes found here in the last 2 years. Use the WRS-2 Calendar link to look up the ascending Path/Row.'
        );
      }
      setDiscovering(false);
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [open, activeBbox, targetSource, activeScene, node]);

  const maxDateTo = useMemo(() => {
    const ms = Date.parse(`${dateFrom}T00:00:00Z`);
    if (!Number.isFinite(ms)) return addDaysIso(today, 365);
    return addDaysIso(new Date(ms), 365);
  }, [dateFrom, today]);

  useEffect(() => {
    if (dateTo < dateFrom) setDateTo(dateFrom);
    else if (dateTo > maxDateTo) setDateTo(maxDateTo);
  }, [dateFrom, dateTo, maxDateTo]);

  const selectedTile = useMemo(
    () => tiles.find((t) => t.path === padWrs(wrsPath) && t.row === padWrs(wrsRow)) ?? null,
    [tiles, wrsPath, wrsRow]
  );

  const sensorSummary = useMemo(() => {
    const list: string[] = [];
    if (sensorL9) list.push('Landsat 9');
    if (sensorL8) list.push('Landsat 8');
    return list.length > 0 ? list.join(' & ') : 'Landsat 8 & Landsat 9';
  }, [sensorL8, sensorL9]);

  const formattedSummary = useMemo(() => {
    const [w, s, e, n] = activeBbox;
    const lines = [
      `Landsat Data Acquisition Request`,
      `Landsat Sensor: ${sensorSummary}`,
      `Acquisition Node: ${node}`,
      `WRS-2 Path: ${padWrs(wrsPath) || '(enter 3-digit path)'}`,
      `WRS-2 Row: ${padWrs(wrsRow) || '(enter 3-digit row)'}`,
      `Date From: ${dateFrom}`,
      `Date To: ${dateTo}`,
      `Acceptable Cloud Cover: ${cloudCover}`,
      `Target Centre: ${targetCenter[1].toFixed(4)}°N, ${targetCenter[0].toFixed(4)}°E`,
      `BBox (W, S, E, N): ${w.toFixed(4)}, ${s.toFixed(4)}, ${e.toFixed(4)}, ${n.toFixed(4)}`,
    ];
    if (tiles.length > 1) {
      lines.push(`All Intersecting WRS-2: ${tiles.map((t) => `${t.path}/${t.row}`).join(', ')}`);
    }
    return lines.join('\n');
  }, [
    sensorSummary,
    node,
    wrsPath,
    wrsRow,
    dateFrom,
    dateTo,
    cloudCover,
    targetCenter,
    activeBbox,
    tiles,
  ]);

  const mailtoHref = useMemo(() => {
    const subj = `Landsat Data Acquisition Request — ${node} WRS-2 ${padWrs(wrsPath) || 'TBD'}/${padWrs(wrsRow) || 'TBD'} (${dateFrom} to ${dateTo})`;
    return `mailto:${USGS_EMAIL}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(formattedSummary)}`;
  }, [node, wrsPath, wrsRow, dateFrom, dateTo, formattedSummary]);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadCsv = () => {
    const rows =
      tiles.length > 0
        ? tiles.map((t) => `${t.path},${t.row},${node},${sensorSummary},${dateFrom},${dateTo}`)
        : [`${padWrs(wrsPath)},${padWrs(wrsRow)},${node},${sensorSummary},${dateFrom},${dateTo}`];
    const csv = ['Path,Row,AcquisitionNode,Sensor,DateFrom,DateTo', ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `usgs-dar-wrs2-${dateFrom}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="USGS Data Acquisition Request Assistant"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[560px] max-h-[90dvh] bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl overflow-hidden flex flex-col text-[#eef2f6]"
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 bg-[#0c1016] border-b border-[#252f3d] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarPlusIcon className="w-4 h-4 text-[#e59a24] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[13.5px] font-semibold leading-tight truncate">
                USGS Data Acquisition Request
              </h2>
              <p className="text-[11px] text-[#8c9aad] leading-tight mt-0.5 truncate">
                Auto-detects Ascending (Nighttime) WRS-2 Path/Row &amp; overpass dates
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Close (Esc)"
            aria-label="Close acquisition request assistant"
            className="p-1 rounded-[2px] text-[#8c9aad] hover:text-[#eef2f6] hover:bg-[#1f2937] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-3 text-[12px]">
          {/* Target Scope Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1c2430]">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#8c9aad]">
              Target Area
            </span>
            <div className="flex items-center gap-1">
              {aoiBbox && (
                <button
                  type="button"
                  onClick={() => setTargetSource('aoi')}
                  className={`px-2 py-1 rounded-[2px] border text-[11px] font-medium cursor-pointer ${
                    targetSource === 'aoi'
                      ? 'bg-[#e59a24]/15 border-[#e59a24] text-[#e59a24]'
                      : 'bg-[#0c1016] border-[#252f3d] text-[#9aa7b8] hover:text-[#eef2f6]'
                  }`}
                >
                  Drawn AOI
                </button>
              )}
              {activeScene && (
                <button
                  type="button"
                  onClick={() => setTargetSource('scene')}
                  className={`px-2 py-1 rounded-[2px] border text-[11px] font-medium cursor-pointer ${
                    targetSource === 'scene'
                      ? 'bg-[#e59a24]/15 border-[#e59a24] text-[#e59a24]'
                      : 'bg-[#0c1016] border-[#252f3d] text-[#9aa7b8] hover:text-[#eef2f6]'
                  }`}
                >
                  Active Scene
                </button>
              )}
              <button
                type="button"
                onClick={() => setTargetSource('center')}
                className={`px-2 py-1 rounded-[2px] border text-[11px] font-medium cursor-pointer ${
                  targetSource === 'center'
                    ? 'bg-[#e59a24]/15 border-[#e59a24] text-[#e59a24]'
                    : 'bg-[#0c1016] border-[#252f3d] text-[#9aa7b8] hover:text-[#eef2f6]'
                }`}
              >
                Map Centre
              </button>
            </div>
          </div>

          {/* Discovery Status & WRS-2 Chips */}
          <div className="p-2.5 bg-[#0c1016] border border-[#252f3d] rounded-[2px] space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[#9aa7b8] flex items-center gap-1.5">
                {discovering && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#e59a24]" />}
                <span>
                  {discovering
                    ? 'Querying USGS STAC for WRS-2 Path/Row…'
                    : discoverNote}
                </span>
              </span>
              <a
                href={USGS_CALENDAR_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[10.5px] text-[#e59a24] hover:underline whitespace-nowrap shrink-0"
              >
                WRS-2 Calendar ↗
              </a>
            </div>

            {tiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tiles.map((t) => {
                  const active = t.path === padWrs(wrsPath) && t.row === padWrs(wrsRow);
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => {
                        setWrsPath(t.path);
                        setWrsRow(t.row);
                      }}
                      className={`px-2 py-1 rounded-[2px] border font-mono text-[11px] cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#e59a24]/15 border-[#e59a24] text-[#e59a24]'
                          : 'bg-[#11161d] border-[#283240] text-[#d6dce6] hover:border-[#364457]'
                      }`}
                    >
                      P{t.path} / R{t.row}
                    </button>
                  );
                })}
              </div>
            )}

            {selectedTile && selectedTile.nextOverpasses.length > 0 && (
              <div className="text-[10.5px] font-mono text-[#8c9aad] pt-1 border-t border-[#1c2430] flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="text-[#9aa7b8] font-sans">Predicted passes:</span>
                {selectedTile.nextOverpasses.map((op) => (
                  <span key={`${op.sensor}-${op.date}`} className="text-[#d6dce6]">
                    {op.date} <span className="text-[#e59a24]">{op.sensor}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Sensor & Acquisition Node */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                Landsat Sensor
              </label>
              <div className="flex items-center gap-3 h-8 px-2.5 bg-[#0c1016] border border-[#252f3d] rounded-[2px]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sensorL9}
                    onChange={(e) => setSensorL9(e.target.checked)}
                    className="accent-[#e59a24] cursor-pointer"
                  />
                  <span>Landsat 9</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sensorL8}
                    onChange={(e) => setSensorL8(e.target.checked)}
                    className="accent-[#e59a24] cursor-pointer"
                  />
                  <span>Landsat 8</span>
                </label>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                Acquisition Node
              </label>
              <select
                value={node}
                onChange={(e) =>
                  setNode(e.target.value as 'Ascending (Nighttime)' | 'Descending (Daytime)')
                }
                className="w-full h-8 px-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px] text-[12px] text-[#eef2f6] focus:outline-none focus:border-[#e59a24]"
              >
                <option value="Ascending (Nighttime)">Ascending (Nighttime)</option>
                <option value="Descending (Daytime)">Descending (Daytime)</option>
              </select>
            </div>
          </div>

          {/* Path / Row with 1-click Copy */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                WRS-2 Path (3-digit)
              </label>
              <div className="flex gap-1">
                <input
                  type="text"
                  maxLength={3}
                  value={wrsPath}
                  onChange={(e) => setWrsPath(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="e.g. 124"
                  className="flex-1 min-w-0 h-8 px-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px] font-mono text-[12px] text-[#eef2f6] focus:outline-none focus:border-[#e59a24]"
                />
                <button
                  type="button"
                  onClick={() => void copyValue('path', padWrs(wrsPath))}
                  disabled={!wrsPath}
                  title="Copy 3-digit Path"
                  className="w-8 h-8 shrink-0 flex items-center justify-center rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#2b3646] text-[#d6dce6] disabled:opacity-40 cursor-pointer"
                >
                  {copiedKey === 'path' ? (
                    <Check className="w-3.5 h-3.5 text-[#e59a24]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                WRS-2 Row (3-digit)
              </label>
              <div className="flex gap-1">
                <input
                  type="text"
                  maxLength={3}
                  value={wrsRow}
                  onChange={(e) => setWrsRow(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="e.g. 205"
                  className="flex-1 min-w-0 h-8 px-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px] font-mono text-[12px] text-[#eef2f6] focus:outline-none focus:border-[#e59a24]"
                />
                <button
                  type="button"
                  onClick={() => void copyValue('row', padWrs(wrsRow))}
                  disabled={!wrsRow}
                  title="Copy 3-digit Row"
                  className="w-8 h-8 shrink-0 flex items-center justify-center rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#2b3646] text-[#d6dce6] disabled:opacity-40 cursor-pointer"
                >
                  {copiedKey === 'row' ? (
                    <Check className="w-3.5 h-3.5 text-[#e59a24]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Date From / Date To / Acceptable Cloud Cover */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                Date From (≥7d)
              </label>
              <input
                type="date"
                min={minDateFrom}
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full h-8 px-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px] font-mono text-[11.5px] text-[#eef2f6] focus:outline-none focus:border-[#e59a24]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                Date To (≤1 yr)
              </label>
              <input
                type="date"
                min={dateFrom}
                max={maxDateTo}
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full h-8 px-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px] font-mono text-[11.5px] text-[#eef2f6] focus:outline-none focus:border-[#e59a24]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#8c9aad]">
                Max Cloud Cover
              </label>
              <select
                value={cloudCover}
                onChange={(e) => setCloudCover(e.target.value)}
                className="w-full h-8 px-2 bg-[#0c1016] border border-[#252f3d] rounded-[2px] font-mono text-[11.5px] text-[#eef2f6] focus:outline-none focus:border-[#e59a24]"
              >
                {['10%', '20%', '30%', '40%', '50%', '60%', '70%', '80%', '90%', '100%'].map(
                  (pct) => (
                    <option key={pct} value={pct}>
                      {pct}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>
        </div>

        {/* Footer: Copy All | CSV | Visible Clickable USGS Email | Open USGS Form */}
        <div className="shrink-0 px-4 py-3 bg-[#0c1016] border-t border-[#252f3d] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void copyValue('all', formattedSummary)}
              title="Copy Path, Row, dates, and coordinates"
              className="h-8 px-2.5 rounded-[2px] border border-[#2b3646] bg-[#18202b] hover:bg-[#202a38] text-[11.5px] font-medium text-[#eef2f6] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {copiedKey === 'all' ? (
                <Check className="w-3.5 h-3.5 text-[#e59a24]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'all' ? 'Copied' : 'Copy'}</span>
            </button>
            {tiles.length > 1 && (
              <button
                type="button"
                onClick={handleDownloadCsv}
                title="Download CSV of all intersecting WRS-2 Path/Rows to attach to USGS email"
                className="h-8 px-2.5 rounded-[2px] border border-[#2b3646] bg-[#18202b] hover:bg-[#202a38] text-[11.5px] font-medium text-[#d6dce6] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV ({tiles.length})</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <a
              href={mailtoHref}
              title="Open pre-filled email draft to USGS Customer Services"
              className="h-8 px-2.5 rounded-[2px] border border-[#2b3646] bg-[#18202b] hover:bg-[#202a38] text-[11.5px] font-mono text-[#eef2f6] flex items-center gap-1.5 whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5 text-[#e59a24] shrink-0" />
              <span>{USGS_EMAIL}</span>
            </a>
            <a
              href={USGS_DAR_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="Open the official USGS Landsat Data Acquisition Request webform"
              className="h-8 px-3 rounded-[2px] bg-[#e59a24] hover:bg-[#f0a830] text-[11.5px] font-semibold text-[#0a0d12] flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>USGS Form</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

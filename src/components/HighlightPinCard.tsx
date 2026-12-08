import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flame,
  Pencil,
  Sun,
  Moon,
  Trash2,
  X,
} from 'lucide-react';
import { UI_ICONS } from '../constants/uiIcons';
import type { VisualizationPresetId } from '../types/landsat';
import { VISUALIZATION_PRESETS } from '../constants/basemaps';

export interface HighlightPinCardProps {
  id: string;
  title: string;
  subtitle?: string;
  dateStr: string;
  preset: VisualizationPresetId;
  orbitMode?: 'night' | 'day';
  center: [number, number];
  zoom: number;
  sceneId: string;
  sensorFamily?: 'landsat' | 'sentinel2';
  compareSensorFamily?: 'landsat' | 'sentinel2';
  telemetry?: string;
  description: string;
  thumbnailUrl?: string;
  active?: boolean;
  isPinnedCompare?: boolean;
  editable?: boolean;
  onSelect: () => void;
  onZoomTo: () => void;
  onAddToCompare: () => void;
  onOpenTimeSeries?: () => void;
  onRemove?: () => void;
  onRename?: (newTitle: string) => void;
}

export const HighlightPinCard: React.FC<HighlightPinCardProps> = ({
  title,
  subtitle,
  dateStr,
  preset,
  orbitMode = 'night',
  center,
  sceneId,
  sensorFamily,
  compareSensorFamily,
  telemetry,
  description,
  thumbnailUrl,
  active = false,
  isPinnedCompare = false,
  editable = false,
  onSelect,
  onZoomTo,
  onAddToCompare,
  onOpenTimeSeries,
  onRemove,
  onRename,
}) => {
  const TimeSeriesIcon = UI_ICONS.timeSeries;
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);
  const rowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (active && rowRef.current) {
      rowRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [active]);

  const presetMeta = VISUALIZATION_PRESETS[preset];
  const isS2 = sensorFamily === 'sentinel2' || sceneId.startsWith('S2A_') || sceneId.startsWith('S2B_');
  const isCrossSensor =
    (sensorFamily === 'landsat' && compareSensorFamily === 'sentinel2') ||
    (sensorFamily === 'sentinel2' && compareSensorFamily === 'landsat');

  const handleSaveRename = (e: React.FormEvent) => {
    e.stopPropagation();
    const trimmed = draftTitle.trim();
    if (trimmed && onRename) {
      onRename(trimmed);
    }
    setEditing(false);
  };

  return (
    <div
      ref={rowRef}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group border-b border-[#1c2430] transition-colors cursor-pointer select-none ${
        active
          ? 'bg-[#18202b] border-l-2 border-l-[#e59a24]'
          : 'bg-transparent border-l-2 border-l-transparent hover:bg-[#161d27]'
      }`}
    >
      <div className="px-3 py-2.5 flex gap-2.5">
        {/* Copernicus PinPreviewImage */}
        <div className="relative w-[60px] h-[60px] shrink-0 rounded-[2px] overflow-hidden border border-[#252f3d] bg-[#0a0d12] flex items-center justify-center">
          {thumbnailUrl ? (
            <img
              src={thumbnailUrl}
              alt={title}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-1 text-[#667589]">
              {orbitMode === 'day' ? (
                <Sun className="w-4 h-4 text-[#7ea8be]" />
              ) : (
                <Flame className="w-4 h-4 text-[#e59a24]" />
              )}
              <span className="text-[9px] font-mono uppercase tracking-tight text-[#8c9aad]">
                {orbitMode === 'day' ? 'DAY' : 'NIGHT'}
              </span>
            </div>
          )}
          <span
            title={
              isCrossSensor
                ? 'Cross-Sensor Split: Landsat vs ESA Sentinel-2A'
                : isS2
                  ? 'Nighttime ESA Sentinel-2A (10–20 m)'
                  : orbitMode === 'day'
                    ? 'Daytime Landsat'
                    : 'Nighttime Landsat'
            }
            className={`absolute bottom-0.5 left-0.5 px-1 py-0.5 rounded-[1px] text-[8px] font-semibold uppercase flex items-center gap-0.5 ${
              isS2
                ? 'bg-[#0c1016]/90 text-[#2dd4bf]'
                : orbitMode === 'day'
                  ? 'bg-[#0c1016]/90 text-[#7ea8be]'
                  : 'bg-[#0c1016]/90 text-[#e59a24]'
            }`}
          >
            {orbitMode === 'day' ? (
              <Sun className="w-2.5 h-2.5" />
            ) : (
              <Moon className="w-2.5 h-2.5" />
            )}
            {isS2 && <span className="font-mono text-[7.5px]">S2</span>}
          </span>
        </div>

        {/* Highlight / Pin Body */}
        <div className="min-w-0 flex-1 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              {editing ? (
                <form
                  onSubmit={handleSaveRename}
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-1 flex-1 min-w-0"
                >
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    autoFocus
                    className="w-full bg-[#0a0d12] border border-[#e59a24] rounded-[2px] px-1.5 py-0.5 text-xs text-[#eef2f6] outline-none"
                  />
                  <button
                    type="submit"
                    className="p-1 rounded-[2px] bg-[#e59a24] text-[#0a0d12] hover:bg-[#f0a830]"
                    title="Save name"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDraftTitle(title);
                      setEditing(false);
                    }}
                    className="p-1 rounded-[2px] bg-[#1c2430] text-[#9aa7b8] hover:text-[#eef2f6]"
                    title="Cancel"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </form>
              ) : (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <h4 className="text-[13px] font-semibold text-[#eef2f6] leading-snug truncate">
                      {title}
                    </h4>
                    {editable && onRename && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDraftTitle(title);
                          setEditing(true);
                        }}
                        title="Rename pin"
                        className="opacity-75 md:opacity-0 md:group-hover:opacity-100 text-[#8c9aad] hover:text-[#eef2f6] transition-opacity p-0.5"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  {subtitle && (
                    <div className="text-[11px] text-[#8c9aad] truncate mt-0.5">
                      {subtitle}
                    </div>
                  )}
                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                    {isCrossSensor ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-[2px] text-[9px] font-mono font-semibold uppercase tracking-tight bg-[#13252a] border border-[#2dd4bf]/50 text-[#2dd4bf]">
                        <span className="text-[#e59a24]">L8/9</span>
                        <span className="text-[#667589]">↔</span>
                        <span>S2A · SPLIT</span>
                      </span>
                    ) : isS2 ? (
                      <span className="inline-flex items-center px-1.5 py-0.2 rounded-[2px] text-[9px] font-mono font-semibold uppercase tracking-tight bg-[#112427] border border-[#2dd4bf]/50 text-[#2dd4bf]">
                        SENTINEL-2A · 10m
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-1.5 py-0.2 rounded-[2px] text-[9px] font-mono font-medium uppercase tracking-tight bg-[#1c1a14] border border-[#e59a24]/30 text-[#e59a24]/90">
                        LANDSAT · 30m
                      </span>
                    )}
                    <span className="text-[10.5px] text-[#c5d0de] truncate">
                      {presetMeta?.shortLabel ?? presetMeta?.label ?? preset}
                    </span>
                  </div>
                </div>
              )}

              {/* Right action icons: Time Series, Add to compare & optional Remove */}
              <div className="flex items-center gap-1 shrink-0">
                {onOpenTimeSeries && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenTimeSeries();
                    }}
                    title="Statistical Time Series"
                    aria-label={`Time series for ${title}`}
                    className="p-1 rounded-[2px] border bg-[#0c1016] border-[#252f3d] text-[#8c9aad] hover:text-[#e59a24] hover:border-[#e59a24]/60 transition-colors cursor-pointer"
                  >
                    <TimeSeriesIcon className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddToCompare();
                  }}
                  title="Add to compare"
                  aria-label={`Add ${title} to compare`}
                  className={`p-1 rounded-[2px] border transition-colors ${
                    isPinnedCompare
                      ? 'bg-[#e59a24]/15 border-[#e59a24]/60 text-[#e59a24]'
                      : 'bg-[#0c1016] border-[#252f3d] text-[#8c9aad] hover:text-[#eef2f6] hover:border-[#364457]'
                  }`}
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </button>
                {onRemove && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove();
                    }}
                    title="Remove pin"
                    aria-label={`Remove ${title}`}
                    className="p-1 rounded-[2px] border bg-[#0c1016] border-[#252f3d] text-[#8c9aad] hover:text-[#d9534f] hover:border-[#d9534f]/50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Date + Lat/Lon Zoom + Description Accordion */}
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#8c9aad]">
            <span className="font-mono text-[#c5d0de] whitespace-nowrap">
              {dateStr}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onZoomTo();
                }}
                title="Zoom to location"
                className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#9aa7b8] hover:text-[#e59a24] transition-colors whitespace-nowrap"
              >
                <Crosshair className="w-3 h-3 shrink-0" />
                <span>
                  {center[1].toFixed(2)}, {center[0].toFixed(2)}
                </span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded((prev) => !prev);
                }}
                title={expanded ? 'Hide description' : 'Show description'}
                aria-label={expanded ? 'Hide description' : 'Show description'}
                className="p-0.5 rounded-[2px] hover:bg-[#202a38] text-[#8c9aad] hover:text-[#eef2f6] transition-colors"
              >
                {expanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Expandable Description Section */}
      {expanded && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="px-3 pb-3 pt-2 border-t border-[#1c2430] bg-[#0e131a] space-y-1.5 cursor-default"
        >
          {telemetry && (
            <div className="text-[11px] font-mono text-[#e59a24] border-l-2 border-[#e59a24] pl-2 py-0.5">
              {telemetry}
            </div>
          )}
          <p className="text-[12px] leading-relaxed text-[#b8c4d4]">
            {description}
          </p>
          <div className="text-[10.5px] font-mono text-[#667589] truncate">
            {sceneId}
          </div>
        </div>
      )}
    </div>
  );
};

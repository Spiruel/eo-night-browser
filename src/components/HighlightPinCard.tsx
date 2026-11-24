import React, { useState } from 'react';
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
  telemetry?: string;
  description: string;
  thumbnailUrl?: string;
  active?: boolean;
  isPinnedCompare?: boolean;
  editable?: boolean;
  onSelect: () => void;
  onZoomTo: () => void;
  onAddToCompare: () => void;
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
  telemetry,
  description,
  thumbnailUrl,
  active = false,
  isPinnedCompare = false,
  editable = false,
  onSelect,
  onZoomTo,
  onAddToCompare,
  onRemove,
  onRename,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);

  const presetMeta = VISUALIZATION_PRESETS[preset];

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
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group rounded-lg border transition-all cursor-pointer select-none ${
        active
          ? 'bg-emerald-950/35 border-emerald-500/60 shadow-[0_0_0_1px_rgba(16,185,129,0.2)]'
          : 'bg-[#121925]/90 border-slate-800 hover:border-slate-700 hover:bg-[#161f2e]'
      }`}
    >
      <div className="p-2 flex gap-2">
        {/* Copernicus PinPreviewImage */}
        <div className="relative w-[60px] h-[60px] shrink-0 rounded-md overflow-hidden border border-slate-800 bg-[#0b1018] flex items-center justify-center">
          {thumbnailUrl ? (
            <img
              src={thumbnailUrl}
              alt={title}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-1 text-slate-500">
              {orbitMode === 'day' ? (
                <Sun className="w-4 h-4 text-sky-400" />
              ) : (
                <Flame className="w-4 h-4 text-amber-400/80" />
              )}
              <span className="text-[9px] font-mono uppercase tracking-tighter text-slate-400">
                {orbitMode === 'day' ? 'DAY' : 'NIGHT'}
              </span>
            </div>
          )}
          <span
            title={orbitMode === 'day' ? 'Daytime Landsat' : 'Nighttime Landsat'}
            className={`absolute bottom-1 left-1 px-1 py-0.2 rounded text-[8px] font-semibold uppercase tracking-wide flex items-center gap-0.5 ${
              orbitMode === 'day'
                ? 'bg-sky-950/90 text-sky-300 border border-sky-700/50'
                : 'bg-slate-950/90 text-amber-300 border border-amber-700/40'
            }`}
          >
            {orbitMode === 'day' ? (
              <Sun className="w-2.5 h-2.5" />
            ) : (
              <Moon className="w-2.5 h-2.5" />
            )}
          </span>
        </div>

        {/* Highlight / Pin Body */}
        <div className="min-w-0 flex-1 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-1.5">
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
                    className="w-full bg-slate-950 border border-emerald-500/60 rounded px-1.5 py-0.5 text-xs text-slate-100 outline-none"
                  />
                  <button
                    type="submit"
                    className="p-0.5 rounded bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/40"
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
                    className="p-0.5 rounded bg-slate-800 text-slate-400 hover:text-slate-200"
                    title="Cancel"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </form>
              ) : (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <h4 className="text-[12.5px] font-semibold text-slate-100 leading-tight truncate">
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
                        className="opacity-75 md:opacity-0 md:group-hover:opacity-100 text-slate-400 hover:text-slate-200 transition-opacity p-0.5"
                      >
                        <Pencil className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                  <div className="text-[10.5px] text-slate-400 truncate mt-0.5">
                    {subtitle ? `${subtitle} • ` : ''}
                    <span className="text-emerald-400/90">
                      {presetMeta?.shortLabel ?? presetMeta?.label ?? preset}
                    </span>
                  </div>
                </div>
              )}

              {/* Right action icons: Add to compare & optional Remove */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddToCompare();
                  }}
                  title="Add to compare"
                  aria-label={`Add ${title} to compare`}
                  className={`p-1 rounded border transition-colors ${
                    isPinnedCompare
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-emerald-300 hover:border-emerald-500/40'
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
                    className="p-1 rounded border bg-slate-900/80 border-slate-800 text-slate-400 hover:text-rose-300 hover:border-rose-500/40 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Copernicus Date + Lat/Lon Zoom + Description Accordion */}
          <div className="mt-1.5 flex items-center justify-between gap-1.5 text-[10px] text-slate-400">
            <span className="font-mono text-slate-300 whitespace-nowrap">
              {dateStr}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onZoomTo();
                }}
                title="Zoom to location"
                className="inline-flex items-center gap-1 text-slate-300 hover:text-emerald-300 transition-colors whitespace-nowrap"
              >
                <Crosshair className="w-3 h-3 text-emerald-400/80 shrink-0" />
                <span>
                  {center[1].toFixed(2)}, {center[0].toFixed(2)} | Zoom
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
                className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 transition-colors"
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
          className="px-2.5 pb-2.5 pt-1.5 border-t border-slate-800/80 space-y-1.5 cursor-default"
        >
          {telemetry && (
            <div className="text-[10px] font-mono text-amber-300/95 bg-amber-950/25 border border-amber-500/20 rounded px-2 py-1">
              {telemetry}
            </div>
          )}
          <p className="text-[11px] leading-relaxed text-slate-300">
            {description}
          </p>
          <div className="text-[10px] font-mono text-slate-500 truncate">
            {sceneId}
          </div>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import {
  Flame,
  X,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Clock,
  Activity,
} from 'lucide-react';
import {
  BORDEAUX_CASE_STUDY,
  type CaseStudyStage,
} from '../constants/bordeauxCaseStudy';

interface CaseStudyPanelProps {
  open: boolean;
  activeStageId: string;
  loadingStage: boolean;
  onSelectStage: (stage: CaseStudyStage) => void;
  onFocusFireAoiAndMask: () => void;
  onClose: () => void;
}

export const CaseStudyPanel: React.FC<CaseStudyPanelProps> = ({
  open,
  activeStageId,
  loadingStage,
  onSelectStage,
  onFocusFireAoiAndMask,
  onClose,
}) => {
  if (!open) return null;

  const stages = BORDEAUX_CASE_STUDY.stages;
  const activeIdx = Math.max(
    0,
    stages.findIndex((s) => s.id === activeStageId)
  );
  const activeStage = stages[activeIdx] ?? stages[0];

  const hasPrev = activeIdx > 0;
  const hasNext = activeIdx < stages.length - 1;

  return (
    <div className="absolute bottom-11 left-3 z-20 w-[460px] max-w-[calc(100%-320px)] bg-[#0b101d]/95 border border-rose-500/45 backdrop-blur-xl rounded-xl shadow-2xl overflow-hidden text-xs">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-gradient-to-r from-rose-950/60 via-slate-900 to-[#0b101d] border-b border-slate-800 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] font-bold uppercase tracking-wider">
              <Flame className="w-3 h-3 text-rose-400" />
              Case Study
            </span>
            <h3 className="font-bold text-white text-xs truncate">
              {BORDEAUX_CASE_STUDY.title}
            </h3>
          </div>
          <p className="text-[10px] text-slate-400 mt-0.5 truncate font-mono">
            {BORDEAUX_CASE_STUDY.location}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onFocusFireAoiAndMask}
            title="Set AOI Box over Médoc fire perimeter & highlight thermal anomalies ≥ 32 °C"
            className="flex items-center gap-1 px-2 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold transition cursor-pointer"
          >
            <Crosshair className="w-3 h-3 text-cyan-400" />
            <span>Focus AOI + Mask</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Case Study Dock"
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Key Sensor Summary Metrics */}
      <div className="grid grid-cols-3 gap-1.5 px-3.5 py-2 bg-slate-950/60 border-b border-slate-800/80">
        {BORDEAUX_CASE_STUDY.summaryMetrics.map((m) => (
          <div
            key={m.label}
            className="rounded bg-slate-900/80 border border-slate-800/80 px-2 py-1"
          >
            <div className="text-[9px] uppercase tracking-wider text-slate-400">{m.label}</div>
            <div className={`text-[11px] font-mono font-bold ${m.accent}`}>{m.value}</div>
          </div>
        ))}
      </div>

      {/* 4-Stage Timeline Selector */}
      <div className="px-3.5 pt-2.5 pb-3 space-y-2.5">
        <div className="grid grid-cols-4 gap-1.5">
          {stages.map((st) => {
            const isSelected = st.id === activeStage.id;
            return (
              <button
                key={st.id}
                type="button"
                disabled={loadingStage}
                onClick={() => onSelectStage(st)}
                className={`text-left px-2 py-1.5 rounded-lg border transition cursor-pointer disabled:opacity-60 ${
                  isSelected
                    ? 'bg-rose-500/20 border-rose-400/70 text-white shadow-sm shadow-rose-950/50'
                    : 'bg-slate-900/70 border-slate-800 hover:border-slate-700 text-slate-300'
                }`}
              >
                <div className="text-[9px] font-mono text-slate-400">
                  {st.stepNumber}. {st.dateLabel.split(' • ')[0]}
                </div>
                <div className="text-[10px] font-semibold truncate mt-0.5">{st.title}</div>
              </button>
            );
          })}
        </div>

        {/* Active Stage Narrative & Telemetry */}
        <div className="rounded-lg bg-slate-900/75 border border-slate-800 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Clock className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="font-semibold text-white text-[11px] truncate">
                {activeStage.subtitle}
              </span>
            </div>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950 text-amber-300 border border-slate-800 shrink-0">
              {loadingStage ? 'Loading…' : activeStage.badge}
            </span>
          </div>

          <p className="text-[11px] text-slate-300 leading-snug">{activeStage.narrative}</p>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
            <div className="flex items-center gap-1 text-[10px] font-mono text-cyan-300 truncate">
              <Activity className="w-3 h-3 shrink-0 text-cyan-400" />
              <span className="truncate">{activeStage.telemetry}</span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={!hasPrev || loadingStage}
                onClick={() => hasPrev && onSelectStage(stages[activeIdx - 1])}
                className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 text-[10px] cursor-pointer"
              >
                <ChevronLeft className="w-3 h-3" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={!hasNext || loadingStage}
                onClick={() => hasNext && onSelectStage(stages[activeIdx + 1])}
                className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white text-[10px] font-semibold cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

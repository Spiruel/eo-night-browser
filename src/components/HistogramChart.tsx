import React from 'react';
import type { RasterStats } from '../types/landsat';

interface HistogramChartProps {
  stats: RasterStats | null;
  minVal: number;
  maxVal: number;
  thresholdEnabled: boolean;
  thresholdTempC: number;
}

export const HistogramChart: React.FC<HistogramChartProps> = ({
  stats,
  minVal,
  maxVal,
  thresholdEnabled,
  thresholdTempC,
}) => {
  if (!stats || stats.validCount === 0) {
    return (
      <div className="h-28 rounded-lg bg-slate-900/70 border border-slate-800 flex items-center justify-center text-xs text-slate-500">
        No valid pixels in current region
      </div>
    );
  }

  const maxCount = Math.max(...stats.bins, 1);
  const span = stats.max - stats.min > 1e-6 ? stats.max - stats.min : 1;

  const toPct = (v: number) => Math.max(0, Math.min(100, ((v - stats.min) / span) * 100));
  const winLeft = toPct(minVal);
  const winRight = toPct(maxVal);
  const meanPct = toPct(stats.mean);
  const threshPct = thresholdEnabled ? toPct(thresholdTempC) : null;

  return (
    <div className="space-y-2">
      <div className="relative h-24 rounded-lg bg-[#080d1a] border border-slate-800/90 p-2 overflow-hidden">
        {/* Stretch window highlight */}
        <div
          className="absolute top-0 bottom-0 bg-cyan-500/10 border-x border-cyan-500/30 pointer-events-none"
          style={{
            left: `${Math.min(winLeft, winRight)}%`,
            width: `${Math.max(2, Math.abs(winRight - winLeft))}%`,
          }}
        />

        {/* SVG Bars */}
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="w-full h-full">
          {stats.bins.map((count, i) => {
            const h = (count / maxCount) * 38;
            const binMid = (stats.binEdges[i] + stats.binEdges[i + 1]) / 2;
            const isAboveThresh = thresholdEnabled && binMid >= thresholdTempC;
            const inWindow = binMid >= minVal && binMid <= maxVal;
            const fill = isAboveThresh
              ? '#22d3ee'
              : inWindow
                ? '#f97316'
                : '#334155';
            const barW = 100 / stats.bins.length;
            return (
              <rect
                key={i}
                x={i * barW + 0.2}
                y={40 - h}
                width={Math.max(0.5, barW - 0.4)}
                height={h}
                fill={fill}
                opacity={inWindow || isAboveThresh ? 0.92 : 0.5}
              />
            );
          })}
        </svg>

        {/* Mean Marker */}
        <div
          className="absolute top-0 bottom-0 w-px bg-amber-300/70 pointer-events-none"
          style={{ left: `${meanPct}%` }}
          title={`Mean: ${stats.mean.toFixed(2)} ${stats.unit}`}
        />

        {/* Threshold Marker */}
        {threshPct !== null && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-cyan-300 pointer-events-none"
            style={{ left: `${threshPct}%` }}
            title={`Threshold: ${thresholdTempC.toFixed(1)} °C`}
          />
        )}
      </div>

      {/* Min / Mean / Max Labels */}
      <div className="grid grid-cols-4 gap-1.5 text-[10px] font-mono">
        <div className="bg-slate-900/80 border border-slate-800/80 rounded px-1.5 py-1">
          <div className="text-slate-500">MIN</div>
          <div className="text-slate-200 font-semibold">
            {stats.min.toFixed(1)} {stats.unit}
          </div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800/80 rounded px-1.5 py-1">
          <div className="text-slate-500">MEAN</div>
          <div className="text-amber-300 font-semibold">
            {stats.mean.toFixed(1)} {stats.unit}
          </div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800/80 rounded px-1.5 py-1">
          <div className="text-slate-500">P95</div>
          <div className="text-orange-300 font-semibold">
            {stats.p95.toFixed(1)} {stats.unit}
          </div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800/80 rounded px-1.5 py-1">
          <div className="text-slate-500">MAX</div>
          <div className="text-rose-300 font-semibold">
            {stats.max.toFixed(1)} {stats.unit}
          </div>
        </div>
      </div>
    </div>
  );
};

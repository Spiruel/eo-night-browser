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
      <div className="h-28 rounded-[2px] bg-[#0e0e10] border border-[#2a2a2e] flex items-center justify-center text-xs text-[#6a6761]">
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
      <div className="relative h-24 rounded-[2px] bg-[#0b0b0c] border border-[#2a2a2e] p-2 overflow-hidden">
        {/* Stretch window highlight */}
        <div
          className="absolute top-0 bottom-0 bg-[#5fe3c0]/10 border-x border-[#5fe3c0]/35 pointer-events-none"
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
              ? '#f2f0eb'
              : inWindow
                ? '#5fe3c0'
                : '#44444b';
            const barW = 100 / stats.bins.length;
            return (
              <rect
                key={i}
                x={i * barW + 0.2}
                y={40 - h}
                width={Math.max(0.5, barW - 0.4)}
                height={h}
                fill={fill}
                opacity={inWindow || isAboveThresh ? 0.92 : 0.55}
              />
            );
          })}
        </svg>

        {/* Mean Marker */}
        <div
          className="absolute top-0 bottom-0 w-px bg-[#f2f0eb]/70 pointer-events-none"
          style={{ left: `${meanPct}%` }}
          title={`Mean: ${stats.mean.toFixed(2)} ${stats.unit}`}
        />

        {/* Threshold Marker */}
        {threshPct !== null && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[#5fe3c0] pointer-events-none"
            style={{ left: `${threshPct}%` }}
            title={`Threshold: ${thresholdTempC.toFixed(1)} °C`}
          />
        )}
      </div>

      {/* Min / Mean / P95 / Max Strip */}
      <div className="grid grid-cols-4 border border-[#2a2a2e] divide-x divide-[#2a2a2e] bg-[#0e0e10] text-[10.5px] font-mono">
        <div className="px-2 py-1.5">
          <div className="text-[9.5px] text-[#6a6761]">MIN</div>
          <div className="text-[#dcd9d3] font-medium">
            {stats.min.toFixed(1)}
          </div>
        </div>
        <div className="px-2 py-1.5">
          <div className="text-[9.5px] text-[#6a6761]">MEAN</div>
          <div className="text-[#f2f0eb] font-semibold">
            {stats.mean.toFixed(1)}
          </div>
        </div>
        <div className="px-2 py-1.5">
          <div className="text-[9.5px] text-[#6a6761]">P95</div>
          <div className="text-[#5fe3c0] font-semibold">
            {stats.p95.toFixed(1)}
          </div>
        </div>
        <div className="px-2 py-1.5">
          <div className="text-[9.5px] text-[#6a6761]">MAX</div>
          <div className="text-[#f2f0eb] font-semibold">
            {stats.max.toFixed(1)}
          </div>
        </div>
      </div>
    </div>
  );
};

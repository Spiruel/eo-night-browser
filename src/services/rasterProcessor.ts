import type {
  BandKey,
  ColormapName,
  CustomMathConfig,
  MtlCalibration,
  RasterOverview,
  RasterStats,
  RenderedSceneOutput,
  StacItem,
  ThresholdMaskConfig,
  UpsamplingMode,
  VisualizationPresetId,
} from '../types/landsat';
import { buildCelsiusLut } from '../utils/calibration';
import { getColormapLut, parseHexColor } from '../utils/colormaps';
import {
  aoiBboxToPixelBounds,
  getOverviewPixelAreaKm2,
  getSceneCornerCoordinates,
  getWebMercatorWarpMesh,
} from '../utils/projection';

interface CubicAxisTable {
  idx: Int32Array;
  weights: Float32Array;
  nearest: Int32Array;
}

function sampleBandRange(band: Uint16Array | Float32Array): { p2: number; p98: number } {
  const step = Math.max(1, Math.floor(band.length / 12000));
  const samples: number[] = [];
  for (let i = 0; i < band.length; i += step) {
    const v = band[i];
    if (v > 0) samples.push(v);
  }
  if (samples.length === 0) return { p2: 0, p98: 65535 };
  samples.sort((a, b) => a - b);
  const p2 = samples[Math.floor((samples.length - 1) * 0.02)];
  const p98 = samples[Math.floor((samples.length - 1) * 0.98)];
  return { p2, p98: Math.max(p2 + 1, p98) };
}

function buildCubicAxisTable(srcLen: number, outLen: number): CubicAxisTable {
  const idx = new Int32Array(outLen * 4);
  const weights = new Float32Array(outLen * 4);
  const nearest = new Int32Array(outLen);
  const maxSrc = srcLen - 1;

  for (let i = 0; i < outLen; i++) {
    const srcCoord = ((i + 0.5) / outLen) * srcLen - 0.5;
    const base = Math.floor(srcCoord);
    const t = srcCoord - base;
    const t2 = t * t;
    const t3 = t2 * t;
    const off = i * 4;

    idx[off] = Math.min(maxSrc, Math.max(0, base - 1));
    idx[off + 1] = Math.min(maxSrc, Math.max(0, base));
    idx[off + 2] = Math.min(maxSrc, Math.max(0, base + 1));
    idx[off + 3] = Math.min(maxSrc, Math.max(0, base + 2));

    // Catmull-Rom spline (a = -0.5) matching Sentinel Hub / Copernicus BICUBIC kernel
    weights[off] = -0.5 * t3 + t2 - 0.5 * t;
    weights[off + 1] = 1.5 * t3 - 2.5 * t2 + 1.0;
    weights[off + 2] = -1.5 * t3 + 2.0 * t2 + 0.5 * t;
    weights[off + 3] = 0.5 * t3 - 0.5 * t2;

    nearest[i] = Math.min(maxSrc, Math.max(0, Math.round(srcCoord)));
  }

  return { idx, weights, nearest };
}

function upsampleBandGrid(
  band: RasterOverview,
  outW: number,
  outH: number,
  mode: UpsamplingMode
): Uint16Array {
  const srcW = band.width;
  const srcH = band.height;
  const data =
    band.data instanceof Uint16Array ? band.data : new Uint16Array(band.data);

  if (srcW === outW && srcH === outH) {
    return data;
  }

  const total = outW * outH;
  const out = new Uint16Array(total);

  if (mode === 'nearest') {
    const xMap = new Int32Array(outW);
    for (let x = 0; x < outW; x++) {
      xMap[x] = Math.min(srcW - 1, Math.floor((x / outW) * srcW));
    }
    for (let y = 0; y < outH; y++) {
      const srcRow = Math.min(srcH - 1, Math.floor((y / outH) * srcH)) * srcW;
      const dstRow = y * outW;
      for (let x = 0; x < outW; x++) {
        out[dstRow + x] = data[srcRow + xMap[x]];
      }
    }
    return out;
  }

  const xTab = buildCubicAxisTable(srcW, outW);
  const yTab = buildCubicAxisTable(srcH, outH);

  for (let y = 0; y < outH; y++) {
    const yOff = y * 4;
    const r0 = yTab.idx[yOff] * srcW;
    const r1 = yTab.idx[yOff + 1] * srcW;
    const r2 = yTab.idx[yOff + 2] * srcW;
    const r3 = yTab.idx[yOff + 3] * srcW;
    const wy0 = yTab.weights[yOff];
    const wy1 = yTab.weights[yOff + 1];
    const wy2 = yTab.weights[yOff + 2];
    const wy3 = yTab.weights[yOff + 3];
    const nearRow = yTab.nearest[y] * srcW;
    const dstRow = y * outW;

    for (let x = 0; x < outW; x++) {
      const centerDn = data[nearRow + xTab.nearest[x]];
      if (centerDn === 0) continue; // preserve transparent nodata border cleanly

      const xOff = x * 4;
      const x0 = xTab.idx[xOff];
      const x1 = xTab.idx[xOff + 1];
      const x2 = xTab.idx[xOff + 2];
      const x3 = xTab.idx[xOff + 3];
      const wx0 = xTab.weights[xOff];
      const wx1 = xTab.weights[xOff + 1];
      const wx2 = xTab.weights[xOff + 2];
      const wx3 = xTab.weights[xOff + 3];

      const v0 =
        wx0 * (data[r0 + x0] || centerDn) +
        wx1 * (data[r0 + x1] || centerDn) +
        wx2 * (data[r0 + x2] || centerDn) +
        wx3 * (data[r0 + x3] || centerDn);
      const v1 =
        wx0 * (data[r1 + x0] || centerDn) +
        wx1 * (data[r1 + x1] || centerDn) +
        wx2 * (data[r1 + x2] || centerDn) +
        wx3 * (data[r1 + x3] || centerDn);
      const v2 =
        wx0 * (data[r2 + x0] || centerDn) +
        wx1 * (data[r2 + x1] || centerDn) +
        wx2 * (data[r2 + x2] || centerDn) +
        wx3 * (data[r2 + x3] || centerDn);
      const v3 =
        wx0 * (data[r3 + x0] || centerDn) +
        wx1 * (data[r3 + x1] || centerDn) +
        wx2 * (data[r3 + x2] || centerDn) +
        wx3 * (data[r3 + x3] || centerDn);

      const val = wy0 * v0 + wy1 * v1 + wy2 * v2 + wy3 * v3;
      out[dstRow + x] = val <= 1 ? 1 : val >= 65535 ? 65535 : Math.round(val);
    }
  }

  return out;
}

function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

export function computeStats(
  valuesGrid: Float32Array,
  width: number,
  height: number,
  item: StacItem,
  unit: string,
  aoiBbox: [number, number, number, number] | null,
  thresholdC: number | null
): RasterStats {
  const bounds = aoiBbox
    ? aoiBboxToPixelBounds(aoiBbox, item, width, height)
    : { minCol: 0, maxCol: width - 1, minRow: 0, maxRow: height - 1 };

  const minCol = bounds ? bounds.minCol : 0;
  const maxCol = bounds ? bounds.maxCol : width - 1;
  const minRow = bounds ? bounds.minRow : 0;
  const maxRow = bounds ? bounds.maxRow : height - 1;

  // Subsample stride only for quantile sorting if huge; exact counts for min/max/mean/anomaly
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let sumSq = 0;
  let validCount = 0;
  let anomalyCount = 0;

  const sampleCap = 60_000;
  const regionPixels = (maxCol - minCol + 1) * (maxRow - minRow + 1);
  const sampleStep = Math.max(1, Math.floor(regionPixels / sampleCap));
  const samples: number[] = [];

  let iterIdx = 0;
  for (let r = minRow; r <= maxRow; r++) {
    const rowOff = r * width;
    for (let c = minCol; c <= maxCol; c++) {
      const val = valuesGrid[rowOff + c];
      if (!Number.isFinite(val)) continue;
      if (val < min) min = val;
      if (val > max) max = val;
      sum += val;
      sumSq += val * val;
      validCount++;
      if (thresholdC !== null && val >= thresholdC) {
        anomalyCount++;
      }
      if (iterIdx % sampleStep === 0) {
        samples.push(val);
      }
      iterIdx++;
    }
  }

  const numBins = 48;
  const emptyStats: RasterStats = {
    min: 0,
    max: 0,
    mean: 0,
    median: 0,
    p2: 0,
    p5: 0,
    p95: 0,
    p98: 0,
    stdDev: 0,
    validCount: 0,
    anomalyCount: 0,
    totalAreaKm2: 0,
    anomalyAreaKm2: 0,
    bins: new Array(numBins).fill(0),
    binEdges: new Array(numBins + 1).fill(0),
    unit,
  };

  if (validCount === 0 || !Number.isFinite(min) || !Number.isFinite(max)) {
    return emptyStats;
  }

  const mean = sum / validCount;
  const variance = Math.max(0, sumSq / validCount - mean * mean);
  const stdDev = Math.sqrt(variance);

  samples.sort((a, b) => a - b);
  const q = (p: number) => {
    if (samples.length === 0) return mean;
    const idx = Math.min(samples.length - 1, Math.max(0, Math.floor(p * (samples.length - 1))));
    return samples[idx];
  };

  const p2 = q(0.02);
  const p5 = q(0.05);
  const median = q(0.5);
  const p95 = q(0.95);
  const p98 = q(0.98);

  const span = max - min > 1e-6 ? max - min : 1;
  const bins = new Array<number>(numBins).fill(0);
  const binEdges = new Array<number>(numBins + 1);
  for (let b = 0; b <= numBins; b++) {
    binEdges[b] = min + (span * b) / numBins;
  }

  for (let r = minRow; r <= maxRow; r++) {
    const rowOff = r * width;
    for (let c = minCol; c <= maxCol; c++) {
      const val = valuesGrid[rowOff + c];
      if (!Number.isFinite(val)) continue;
      const bIdx = Math.min(numBins - 1, Math.max(0, Math.floor(((val - min) / span) * numBins)));
      bins[bIdx]++;
    }
  }

  const pxAreaKm2 = getOverviewPixelAreaKm2(item, width, height);

  return {
    min,
    max,
    mean,
    median,
    p2,
    p5,
    p95,
    p98,
    stdDev,
    validCount,
    anomalyCount,
    totalAreaKm2: validCount * pxAreaKm2,
    anomalyAreaKm2: anomalyCount * pxAreaKm2,
    bins,
    binEdges,
    unit,
  };
}

function upsampleFloatBandGrid(
  band: RasterOverview,
  outW: number,
  outH: number
): Float32Array {
  const srcW = band.width;
  const srcH = band.height;
  const data =
    band.data instanceof Float32Array ? band.data : new Float32Array(band.data);
  if (srcW === outW && srcH === outH) return data;

  const out = new Float32Array(outW * outH);
  const xMap = new Int32Array(outW);
  for (let x = 0; x < outW; x++) {
    xMap[x] = Math.min(srcW - 1, Math.floor((x / outW) * srcW));
  }
  for (let y = 0; y < outH; y++) {
    const srcRow = Math.min(srcH - 1, Math.floor((y / outH) * srcH)) * srcW;
    const dstRow = y * outW;
    for (let x = 0; x < outW; x++) {
      out[dstRow + x] = data[srcRow + xMap[x]];
    }
  }
  return out;
}

export function getRecommendedRangeForPreset(
  stats: RasterStats,
  preset: VisualizationPresetId
): [number, number] {
  if (preset === 's2-night-lights') return [0.068, 0.45];
  if (preset === 's2-true-color-rgb') return [0.055, 0.45];
  if (preset === 's2-swir-rgb') return [0.012, 1.4];
  if (preset === 's2-swir-flares') return [0.012, 1.2];
  if (preset === 's2-night-fusion') return [0.068, 0.45];
  if (preset === 's2-nir-urban') return [0.048, 0.65];
  if (stats.validCount === 0) return [0, 30];
  if (preset === 'thermal-b10' || preset === 'thermal-b11') {
    const lo = Math.floor(stats.p2 * 10) / 10;
    const hi = Math.ceil(Math.max(stats.p98, lo + 2) * 10) / 10;
    return [lo, hi];
  }
  if (preset === 'split-window') {
    const lo = Math.floor(stats.p2 * 10) / 10;
    const hi = Math.ceil(Math.max(stats.p98, lo + 1) * 10) / 10;
    return [lo, hi];
  }
  if (preset === 'swir-b7-osint') {
    const floor = 5038;
    const ceil = Math.max(6200, Math.round(Math.min(stats.max * 0.52, 8500)));
    return [floor, ceil];
  }
  if (preset === 'swir-fire') {
    // At night, OLI SWIR dark offset sits at ~5000 DN (p99 ~5003-5038); flares/lava spike 5150-65535
    const floor = 5020;
    const ceil = Math.max(5800, Math.round(Math.min(stats.max, 18000)));
    return [floor, ceil];
  }
  if (preset === 'swir-thermal-fusion') {
    const lo = Math.floor(stats.p2 * 10) / 10;
    const hi = Math.ceil(Math.max(stats.p98, lo + 4) * 10) / 10;
    return [lo, hi];
  }
  if (preset === 'true-color') {
    return [Math.round(stats.p2), Math.round(Math.max(stats.p98, stats.p2 + 1000))];
  }
  // custom-math
  return [Number(stats.p2.toFixed(2)), Number(Math.max(stats.p98, stats.p2 + 0.1).toFixed(2))];
}

export interface TrueColorBalance {
  minR: number;
  minG: number;
  minB: number;
  spanR: number;
  spanG: number;
  spanB: number;
  refSunSin: number;
}

export function computeTrueColorBalance(
  rBand: Uint16Array | Float32Array,
  gBand: Uint16Array | Float32Array,
  bBand: Uint16Array | Float32Array,
  minVal: number,
  maxVal: number,
  sunElevationDeg = 35
): TrueColorBalance {
  const rr = sampleBandRange(rBand);
  const rg = sampleBandRange(gBand);
  const rb = sampleBandRange(bBand);
  const safeSpan = Math.max(1e-5, maxVal - minVal);
  const p2Mean = (rr.p2 + rg.p2 + rb.p2) / 3;
  const meanSpan = Math.max(
    1,
    (rr.p98 - rr.p2 + (rg.p98 - rg.p2) + (rb.p98 - rb.p2)) / 3
  );
  const channelScale = (span: number) =>
    Math.max(0.75, Math.min(1.35, span / meanSpan)) * safeSpan;

  return {
    minR: minVal + (rr.p2 - p2Mean),
    minG: minVal + (rg.p2 - p2Mean),
    minB: minVal + (rb.p2 - p2Mean),
    spanR: Math.max(1, channelScale(rr.p98 - rr.p2)),
    spanG: Math.max(1, channelScale(rg.p98 - rg.p2)),
    spanB: Math.max(1, channelScale(rb.p98 - rb.p2)),
    refSunSin: Math.max(0.15, Math.sin((sunElevationDeg * Math.PI) / 180)),
  };
}

/**
 * Computes a shared True Colour balance across multi-tile daytime mosaics using
 * the darkest tile's 2nd percentile so dark ocean water is preserved alongside bright terrain.
 */
export function computeMultiTileTrueColorBalance(
  tiles: Array<{
    rBand: Uint16Array | Float32Array;
    gBand: Uint16Array | Float32Array;
    bBand: Uint16Array | Float32Array;
    sunElevationDeg?: number;
  }>,
  fallbackMin: number,
  fallbackMax: number
): TrueColorBalance | undefined {
  if (tiles.length === 0) return undefined;
  const refSunSin = Math.max(
    0.15,
    Math.sin(((tiles[0].sunElevationDeg ?? 35) * Math.PI) / 180)
  );
  let minP2 = Infinity;
  let maxP98 = -Infinity;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumSpanR = 0;
  let sumSpanG = 0;
  let sumSpanB = 0;

  for (const t of tiles) {
    const sunSin = Math.max(
      0.15,
      Math.sin(((t.sunElevationDeg ?? 35) * Math.PI) / 180)
    );
    const scale = refSunSin / sunSin;
    const adj = (v: number) => 5000 + (v - 5000) * scale;
    const rr = sampleBandRange(t.rBand);
    const rg = sampleBandRange(t.gBand);
    const rb = sampleBandRange(t.bBand);
    const rP2 = adj(rr.p2);
    const gP2 = adj(rg.p2);
    const bP2 = adj(rb.p2);
    const rP98 = adj(rr.p98);
    const gP98 = adj(rg.p98);
    const bP98 = adj(rb.p98);
    const p2Mean = (rP2 + gP2 + bP2) / 3;
    const p98Mean = (rP98 + gP98 + bP98) / 3;
    if (p2Mean < minP2) minP2 = p2Mean;
    if (p98Mean > maxP98) maxP98 = p98Mean;
    sumR += rP2 - p2Mean;
    sumG += gP2 - p2Mean;
    sumB += bP2 - p2Mean;
    sumSpanR += Math.max(1, rP98 - rP2);
    sumSpanG += Math.max(1, gP98 - gP2);
    sumSpanB += Math.max(1, bP98 - bP2);
  }

  const n = tiles.length;
  const lo = Number.isFinite(minP2) ? minP2 : fallbackMin;
  const hi = Number.isFinite(maxP98) && maxP98 > lo ? maxP98 : fallbackMax;
  const safeSpan = Math.max(1, hi - lo);
  const avgSpanR = sumSpanR / n;
  const avgSpanG = sumSpanG / n;
  const avgSpanB = sumSpanB / n;
  const meanSpan = Math.max(1, (avgSpanR + avgSpanG + avgSpanB) / 3);
  const channelScale = (span: number) =>
    Math.max(0.75, Math.min(1.35, span / meanSpan)) * safeSpan;

  return {
    minR: lo + sumR / n,
    minG: lo + sumG / n,
    minB: lo + sumB / n,
    spanR: Math.max(1, channelScale(avgSpanR)),
    spanG: Math.max(1, channelScale(avgSpanG)),
    spanB: Math.max(1, channelScale(avgSpanB)),
    refSunSin,
  };
}

export interface RenderParams {
  item: StacItem;
  bands: Partial<Record<BandKey, RasterOverview>>;
  calibration: MtlCalibration;
  preset: VisualizationPresetId;
  colormap: ColormapName;
  minVal: number;
  maxVal: number;
  gamma: number;
  thresholdMask: ThresholdMaskConfig;
  customMath: CustomMathConfig;
  aoiBbox: [number, number, number, number] | null;
  upsampling?: UpsamplingMode;
  trueColorBalance?: TrueColorBalance;
  skipMapWarp?: boolean;
}

function warpRgbaToWebMercator(
  srcRgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  item: StacItem,
  upsampling: UpsamplingMode
): {
  dataUrl: string;
  coordinates: [[number, number], [number, number], [number, number], [number, number]];
} | null {
  const mesh = getWebMercatorWarpMesh(item);
  if (!mesh) return null;

  const aspect = mesh.mercHeight / Math.max(1, mesh.mercWidth);
  let outW = srcW;
  let outH = Math.max(1, Math.round(outW * aspect));
  const maxDim = Math.max(srcW, srcH, 2048);
  if (outH > maxDim) {
    outH = maxDim;
    outW = Math.max(1, Math.round(outH / Math.max(1e-5, aspect)));
  }

  const warpCanvas = document.createElement('canvas');
  warpCanvas.width = outW;
  warpCanvas.height = outH;
  const warpCtx = warpCanvas.getContext('2d');
  if (!warpCtx) return null;

  const warpImg = warpCtx.createImageData(outW, outH);
  const dst = warpImg.data;
  const G = mesh.gridSize;
  const stride = G + 1;
  const meshU = mesh.meshU;
  const meshV = mesh.meshV;
  const isNearest = upsampling === 'nearest';

  for (let y = 0; y < outH; y++) {
    const fy = (y + 0.5) / outH;
    const gyF = fy * G;
    const gy0 = Math.min(G - 1, Math.floor(gyF));
    const ty = gyF - gy0;
    const ty1 = 1 - ty;
    const row0 = gy0 * stride;
    const row1 = row0 + stride;
    const dstRow = y * outW * 4;

    for (let x = 0; x < outW; x++) {
      const fx = (x + 0.5) / outW;
      const gxF = fx * G;
      const gx0 = Math.min(G - 1, Math.floor(gxF));
      const tx = gxF - gx0;

      const w00 = (1 - tx) * ty1;
      const w10 = tx * ty1;
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      const i00 = row0 + gx0;
      const i10 = i00 + 1;
      const i01 = row1 + gx0;
      const i11 = i01 + 1;

      const u = meshU[i00] * w00 + meshU[i10] * w10 + meshU[i01] * w01 + meshU[i11] * w11;
      const v = meshV[i00] * w00 + meshV[i10] * w10 + meshV[i01] * w01 + meshV[i11] * w11;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;

      const dOff = dstRow + x * 4;

      if (isNearest) {
        const sx = Math.min(srcW - 1, Math.max(0, Math.floor(u * srcW)));
        const sy = Math.min(srcH - 1, Math.max(0, Math.floor(v * srcH)));
        const sOff = (sy * srcW + sx) * 4;
        dst[dOff] = srcRgba[sOff];
        dst[dOff + 1] = srcRgba[sOff + 1];
        dst[dOff + 2] = srcRgba[sOff + 2];
        dst[dOff + 3] = srcRgba[sOff + 3];
        continue;
      }

      // Premultiplied-alpha bilinear preserves bright SWIR hotspots & transparent nodata edges
      const sxF = u * srcW - 0.5;
      const syF = v * srcH - 0.5;
      const sx0 = Math.min(srcW - 1, Math.max(0, Math.floor(sxF)));
      const sy0 = Math.min(srcH - 1, Math.max(0, Math.floor(syF)));
      const sx1 = Math.min(srcW - 1, sx0 + 1);
      const sy1 = Math.min(srcH - 1, sy0 + 1);
      const wx = Math.min(1, Math.max(0, sxF - sx0));
      const wy = Math.min(1, Math.max(0, syF - sy0));

      const k00 = (1 - wx) * (1 - wy);
      const k10 = wx * (1 - wy);
      const k01 = (1 - wx) * wy;
      const k11 = wx * wy;

      const p00 = (sy0 * srcW + sx0) * 4;
      const p10 = (sy0 * srcW + sx1) * 4;
      const p01 = (sy1 * srcW + sx0) * 4;
      const p11 = (sy1 * srcW + sx1) * 4;

      const a00 = srcRgba[p00 + 3];
      const a10 = srcRgba[p10 + 3];
      const a01 = srcRgba[p01 + 3];
      const a11 = srcRgba[p11 + 3];
      const aSum = a00 * k00 + a10 * k10 + a01 * k01 + a11 * k11;
      if (aSum < 1) continue;

      const wk00 = k00 * a00;
      const wk10 = k10 * a10;
      const wk01 = k01 * a01;
      const wk11 = k11 * a11;

      dst[dOff] = Math.round(
        (srcRgba[p00] * wk00 +
          srcRgba[p10] * wk10 +
          srcRgba[p01] * wk01 +
          srcRgba[p11] * wk11) /
          aSum
      );
      dst[dOff + 1] = Math.round(
        (srcRgba[p00 + 1] * wk00 +
          srcRgba[p10 + 1] * wk10 +
          srcRgba[p01 + 1] * wk01 +
          srcRgba[p11 + 1] * wk11) /
          aSum
      );
      dst[dOff + 2] = Math.round(
        (srcRgba[p00 + 2] * wk00 +
          srcRgba[p10 + 2] * wk10 +
          srcRgba[p01 + 2] * wk01 +
          srcRgba[p11 + 2] * wk11) /
          aSum
      );
      dst[dOff + 3] = Math.round(aSum);
    }
  }

  warpCtx.putImageData(warpImg, 0, 0);
  return {
    dataUrl: warpCanvas.toDataURL('image/png'),
    coordinates: mesh.coordinates,
  };
}

export function renderSceneToCanvas(params: RenderParams): RenderedSceneOutput | null {
  const {
    item,
    bands,
    calibration,
    preset,
    colormap,
    minVal,
    maxVal,
    gamma,
    thresholdMask,
    customMath,
    aoiBbox,
    upsampling = 'bicubic',
    trueColorBalance,
    skipMapWarp = false,
  } = params;

  const presetBandKeys: BandKey[] =
    preset === 'thermal-b10'
      ? ['lwir11']
      : preset === 'thermal-b11'
        ? ['lwir12']
        : preset === 'split-window'
          ? ['lwir11', 'lwir12']
          : preset === 'swir-b7-osint'
            ? ['swir22']
            : preset === 'swir-fire'
              ? ['swir22', 'swir16', 'nir08']
            : preset === 'swir-thermal-fusion'
              ? ['swir22', 'swir16', 'lwir11']
              : preset === 'true-color'
                ? ['red', 'green', 'blue']
                : preset === 's2-night-lights'
                  ? ['green']
                  : preset === 's2-true-color-rgb'
                    ? ['red', 'green', 'blue']
                    : preset === 's2-swir-rgb'
                      ? ['swir22', 'swir16', 'nir08']
                      : preset === 's2-swir-flares'
                        ? ['swir22']
                        : preset === 's2-night-fusion'
                          ? ['green', 'swir22']
                          : preset === 's2-nir-urban'
                            ? ['nir08']
                      : customMath.mode === 'rgb'
                        ? [customMath.rBand, customMath.gBand, customMath.bBand]
                        : [customMath.indexA, customMath.indexB];

  const activeBands = presetBandKeys
    .map((k) => bands[k])
    .filter((b): b is RasterOverview => Boolean(b));
  if (activeBands.length === 0) return null;

  // Pick reference dimensions ONLY from active preset bands (prevents stale high-res cached SWIR/optical bands from distorting thermal canvas stride)
  let primary = activeBands[0];
  for (const b of activeBands) {
    if (b.width * b.height > primary.width * primary.height) {
      primary = b;
    }
  }

  // In Bicubic mode, apply 2x radiometric Catmull-Rom upsampling on standard IFD-3 overviews (< 1400px) matching Copernicus Browser
  const upscaleFactor = upsampling === 'bicubic' && primary.width < 1400 ? 2 : 1;
  const width = primary.width * upscaleFactor;
  const height = primary.height * upscaleFactor;
  const totalPixels = width * height;

  const resampled: Partial<Record<BandKey, Uint16Array>> = {};
  const resampledFloat: Partial<Record<BandKey, Float32Array>> = {};
  const getGrid = (key: BandKey): Uint16Array | null => {
    if (resampled[key]) return resampled[key] ?? null;
    const raw = bands[key];
    if (!raw) return null;
    const grid = upsampleBandGrid(raw, width, height, upsampling);
    resampled[key] = grid;
    return grid;
  };
  const getFloatGrid = (key: BandKey): Float32Array | null => {
    if (resampledFloat[key]) return resampledFloat[key] ?? null;
    const raw = bands[key];
    if (!raw) return null;
    const grid = upsampleFloatBandGrid(raw, width, height);
    resampledFloat[key] = grid;
    return grid;
  };

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(width, height);
  const rgba = imgData.data;

  const lut = getColormapLut(colormap);
  const [maskR, maskG, maskB] = parseHexColor(thresholdMask.highlightColor);
  const safeSpan = Math.abs(maxVal - minVal) > 1e-6 ? maxVal - minVal : 1;
  const invGamma = 1 / Math.max(0.2, gamma);

  const valuesGrid = new Float32Array(totalPixels);
  valuesGrid.fill(NaN);

  const primaryRawDn = new Uint16Array(totalPixels);
  let unit = '°C';
  let thresholdValueForStats: number | null = thresholdMask.enabled ? thresholdMask.minTempC : null;

  if (preset === 'thermal-b10' || preset === 'thermal-b11') {
    const key: BandKey = preset === 'thermal-b10' ? 'lwir11' : 'lwir12';
    const grid = getGrid(key);
    if (!grid) return null;
    const bandNum: 10 | 11 = preset === 'thermal-b10' ? 10 : 11;
    const tempLut = buildCelsiusLut(bandNum, calibration);

    for (let i = 0; i < totalPixels; i++) {
      const dn = grid[i];
      primaryRawDn[i] = dn;
      if (dn === 0) continue; // alpha stays 0
      const tempC = tempLut[dn];
      if (!Number.isFinite(tempC)) continue;
      valuesGrid[i] = tempC;

      const pIdx = i * 4;
      if (thresholdMask.enabled && tempC >= thresholdMask.minTempC) {
        rgba[pIdx] = maskR;
        rgba[pIdx + 1] = maskG;
        rgba[pIdx + 2] = maskB;
        rgba[pIdx + 3] = 255;
      } else {
        const norm = Math.pow(clamp01((tempC - minVal) / safeSpan), invGamma);
        const cIdx = Math.min(255, Math.max(0, Math.round(norm * 255))) * 3;
        rgba[pIdx] = lut[cIdx];
        rgba[pIdx + 1] = lut[cIdx + 1];
        rgba[pIdx + 2] = lut[cIdx + 2];
        rgba[pIdx + 3] = 255;
      }
    }
  } else if (preset === 'split-window') {
    const b10 = getGrid('lwir11');
    const b11 = getGrid('lwir12');
    if (!b10 || !b11) return null;
    unit = 'Δ°C';
    thresholdValueForStats = null;

    const lut10 = buildCelsiusLut(10, calibration);
    const lut11 = buildCelsiusLut(11, calibration);

    for (let i = 0; i < totalPixels; i++) {
      const dn10 = b10[i];
      const dn11 = b11[i];
      primaryRawDn[i] = dn10;
      if (dn10 === 0 || dn11 === 0) continue;
      const t10 = lut10[dn10];
      const t11 = lut11[dn11];
      if (!Number.isFinite(t10) || !Number.isFinite(t11)) continue;
      const diff = t10 - t11;
      valuesGrid[i] = diff;

      const norm = Math.pow(clamp01((diff - minVal) / safeSpan), invGamma);
      const cIdx = Math.min(255, Math.max(0, Math.round(norm * 255))) * 3;
      const pIdx = i * 4;
      rgba[pIdx] = lut[cIdx];
      rgba[pIdx + 1] = lut[cIdx + 1];
      rgba[pIdx + 2] = lut[cIdx + 2];
      rgba[pIdx + 3] = 255;
    }
  } else if (preset === 'swir-b7-osint') {
    const b7 = getGrid('swir22');
    if (!b7) return null;
    unit = 'DN';
    thresholdValueForStats = null;

    for (let i = 0; i < totalPixels; i++) {
      const dn = b7[i];
      primaryRawDn[i] = dn;
      if (dn === 0) continue;
      valuesGrid[i] = dn;

      const rawNorm = (dn - minVal) / safeSpan;
      if (rawNorm <= 0) continue; // keep alpha=0 so Dark OSM streets & labels shine through cleanly

      const alpha = Math.min(255, Math.round(Math.pow(clamp01(rawNorm / 0.06), 0.55) * 255));
      if (alpha === 0) continue;

      const colorNorm = Math.pow(clamp01(rawNorm), 0.42 * invGamma);
      const cIdx = Math.min(255, Math.max(0, Math.round(colorNorm * 255))) * 3;
      const pIdx = i * 4;
      rgba[pIdx] = lut[cIdx];
      rgba[pIdx + 1] = lut[cIdx + 1];
      rgba[pIdx + 2] = lut[cIdx + 2];
      rgba[pIdx + 3] = alpha;
    }
  } else if (preset === 'swir-fire') {
    const b7 = getGrid('swir22');
    const b6 = getGrid('swir16');
    const b5 = getGrid('nir08');
    if (!b7 || !b6 || !b5) return null;
    unit = 'DN';
    thresholdValueForStats = null;

    for (let i = 0; i < totalPixels; i++) {
      const dn7 = b7[i];
      const dn6 = b6[i];
      const dn5 = b5[i];
      primaryRawDn[i] = dn7;
      if (dn7 === 0 && dn6 === 0 && dn5 === 0) continue;

      const maxDn = Math.max(dn7, dn6);
      valuesGrid[i] = maxDn;

      const r = Math.round(Math.pow(clamp01((dn7 - minVal) / safeSpan), invGamma) * 255);
      const g = Math.round(Math.pow(clamp01((dn6 - minVal) / safeSpan), invGamma) * 255);
      const b = Math.round(Math.pow(clamp01((dn5 - minVal) / safeSpan), invGamma) * 255);

      const pIdx = i * 4;
      // Slight floor boost so active scene bounds remain discernible over basemap
      rgba[pIdx] = Math.max(6, r);
      rgba[pIdx + 1] = Math.max(8, g);
      rgba[pIdx + 2] = Math.max(14, b);
      rgba[pIdx + 3] = 255;
    }
  } else if (preset === 'swir-thermal-fusion') {
    const b7 = getGrid('swir22');
    const b6 = getGrid('swir16');
    const b10 = getGrid('lwir11');
    if (!b7 || !b6 || !b10) return null;
    unit = '°C';

    const tempLut = buildCelsiusLut(10, calibration);

    for (let i = 0; i < totalPixels; i++) {
      const dn10 = b10[i];
      const dn7 = b7[i];
      const dn6 = b6[i];
      primaryRawDn[i] = dn10;
      if (dn10 === 0) continue;

      const tempC = tempLut[dn10];
      if (!Number.isFinite(tempC)) continue;
      valuesGrid[i] = tempC;

      const pIdx = i * 4;
      if (thresholdMask.enabled && tempC >= thresholdMask.minTempC) {
        rgba[pIdx] = maskR;
        rgba[pIdx + 1] = maskG;
        rgba[pIdx + 2] = maskB;
        rgba[pIdx + 3] = 255;
        continue;
      }

      // Ambient thermal mapped to deep slate-indigo/teal terrain background
      const tNorm = Math.pow(clamp01((tempC - minVal) / safeSpan), invGamma);
      const baseR = 8 + tNorm * 55;
      const baseG = 14 + tNorm * 105;
      const baseB = 28 + tNorm * 145;

      // SWIR intense heat anomalies (> 5060 DN above OLI 5000 dark offset) blaze orange/yellow/white
      const swir7Boost = Math.pow(clamp01((dn7 - 5060) / 6500), 0.55);
      const swir6Boost = Math.pow(clamp01((dn6 - 5060) / 6500), 0.55);
      const fireIntensity = Math.max(swir7Boost, swir6Boost);

      if (fireIntensity > 0.03) {
        rgba[pIdx] = Math.min(255, Math.round(baseR * (1 - fireIntensity) + 255 * fireIntensity));
        rgba[pIdx + 1] = Math.min(
          255,
          Math.round(baseG * (1 - fireIntensity) + (90 + 165 * swir6Boost) * fireIntensity)
        );
        rgba[pIdx + 2] = Math.min(
          255,
          Math.round(baseB * (1 - fireIntensity) + 220 * swir6Boost * swir6Boost)
        );
      } else {
        rgba[pIdx] = Math.round(baseR);
        rgba[pIdx + 1] = Math.round(baseG);
        rgba[pIdx + 2] = Math.round(baseB);
      }
      rgba[pIdx + 3] = 255;
    }
  } else if (preset === 'true-color') {
    const rBand = getGrid('red');
    const gBand = getGrid('green');
    const bBand = getGrid('blue');
    if (!rBand || !gBand || !bBand) return null;
    unit = 'DN';
    thresholdValueForStats = null;

    // Use shared cross-tile TOA balance when compositing multiple Landsat swaths, or local Rayleigh balance otherwise
    const bal =
      trueColorBalance ??
      computeTrueColorBalance(
        rBand,
        gBand,
        bBand,
        minVal,
        maxVal,
        item.properties['view:sun_elevation'] ?? 35
      );
    const tileSunSin = Math.max(
      0.15,
      Math.sin(((item.properties['view:sun_elevation'] ?? 35) * Math.PI) / 180)
    );
    const sunScale = trueColorBalance ? bal.refSunSin / tileSunSin : 1;

    for (let i = 0; i < totalPixels; i++) {
      const dnR = rBand[i];
      const dnG = gBand[i];
      const dnB = bBand[i];
      primaryRawDn[i] = dnR;
      if (dnR === 0 && dnG === 0 && dnB === 0) continue;

      const eqR = sunScale === 1 ? dnR : 5000 + (dnR - 5000) * sunScale;
      const eqG = sunScale === 1 ? dnG : 5000 + (dnG - 5000) * sunScale;
      const eqB = sunScale === 1 ? dnB : 5000 + (dnB - 5000) * sunScale;
      valuesGrid[i] = (eqR + eqG + eqB) / 3;

      const pIdx = i * 4;
      rgba[pIdx] = Math.round(Math.pow(clamp01((eqR - bal.minR) / bal.spanR), invGamma) * 255);
      rgba[pIdx + 1] = Math.round(Math.pow(clamp01((eqG - bal.minG) / bal.spanG), invGamma) * 255);
      rgba[pIdx + 2] = Math.round(Math.pow(clamp01((eqB - bal.minB) / bal.spanB), invGamma) * 255);
      rgba[pIdx + 3] = 255;
    }
  } else if (preset === 's2-night-lights' || preset === 's2-nir-urban') {
    thresholdValueForStats = null;
    const bandKey: BandKey = preset === 's2-nir-urban' ? 'nir08' : 'green';
    const bGrid = getFloatGrid(bandKey);
    if (!bGrid) return null;
    unit = 'W/m²/sr/µm';

    for (let i = 0; i < totalPixels; i++) {
      const v = bGrid[i];
      if (!Number.isFinite(v) || v > 60000) continue;
      valuesGrid[i] = v;
      const t = Math.pow(clamp01((v - minVal) / safeSpan), 0.62 * invGamma);
      const cIdx = Math.min(255, Math.max(0, Math.round(t * 255))) * 3;
      const pIdx = i * 4;
      rgba[pIdx] = lut[cIdx];
      rgba[pIdx + 1] = lut[cIdx + 1];
      rgba[pIdx + 2] = lut[cIdx + 2];
      rgba[pIdx + 3] = 255;
    }
  } else if (preset === 's2-true-color-rgb') {
    thresholdValueForStats = null;
    const rBand = getFloatGrid('red');
    const gBand = getFloatGrid('green');
    const bBand = getFloatGrid('blue');
    if (!rBand || !gBand || !bBand) return null;
    unit = 'W/m²/sr/µm';

    for (let i = 0; i < totalPixels; i++) {
      const vR = rBand[i];
      const vG = gBand[i];
      const vB = bBand[i];
      if (!Number.isFinite(vR) || !Number.isFinite(vG) || !Number.isFinite(vB) || vR > 60000 || vG > 60000 || vB > 60000) {
        continue;
      }
      valuesGrid[i] = (vR + vG + vB) / 3;
      const r = Math.max(0.012, Math.pow(clamp01((vR - minVal) / safeSpan), 0.65 * invGamma));
      const g = Math.max(0.016, Math.pow(clamp01((vG - (minVal + 0.013)) / safeSpan), 0.65 * invGamma));
      const b = Math.max(0.028, Math.pow(clamp01((vB - (minVal + 0.027)) / safeSpan), 0.65 * invGamma));
      const pIdx = i * 4;
      rgba[pIdx] = Math.round(r * 255);
      rgba[pIdx + 1] = Math.round(g * 255);
      rgba[pIdx + 2] = Math.round(b * 255);
      rgba[pIdx + 3] = 255;
    }
  } else if (preset === 's2-swir-rgb') {
    thresholdValueForStats = null;
    const rBand = getFloatGrid('swir22');
    const gBand = getFloatGrid('swir16');
    const bBand = getFloatGrid('nir08');
    if (!rBand || !gBand || !bBand) return null;
    unit = 'W/m²/sr/µm';

    for (let i = 0; i < totalPixels; i++) {
      const vR = rBand[i];
      const vG = gBand[i];
      const vB = bBand[i];
      if (!Number.isFinite(vR) || !Number.isFinite(vG) || !Number.isFinite(vB) || vR > 60000 || vG > 60000 || vB > 60000) {
        continue;
      }
      valuesGrid[i] = vR;
      const r = Math.max(0.012, Math.pow(clamp01((vR - minVal) / safeSpan), 0.45 * invGamma));
      const g = Math.max(0.016, Math.pow(clamp01((vG - Math.max(0.025, minVal * 2)) / (safeSpan * 1.3)), 0.48 * invGamma));
      const b = Math.max(0.028, Math.pow(clamp01((vB - 0.052) / Math.max(0.35, safeSpan * 0.5)), 0.55 * invGamma));
      const pIdx = i * 4;
      rgba[pIdx] = Math.round(r * 255);
      rgba[pIdx + 1] = Math.round(g * 255);
      rgba[pIdx + 2] = Math.round(b * 255);
      rgba[pIdx + 3] = 255;
    }
  } else if (preset === 's2-swir-flares') {
    thresholdValueForStats = null;
    const s12Band = getFloatGrid('swir22');
    if (!s12Band) return null;
    unit = 'W/m²/sr/µm';
    const emberLut = getColormapLut('ember-glow');

    for (let i = 0; i < totalPixels; i++) {
      const v12 = s12Band[i];
      if (!Number.isFinite(v12) || v12 > 60000) continue;
      valuesGrid[i] = v12;
      const rawNorm = (v12 - minVal) / safeSpan;
      if (rawNorm <= 0) continue;
      const alpha = Math.pow(clamp01(rawNorm / 0.045), 0.52);
      if (alpha < 0.008) continue;
      const colorNorm = Math.pow(clamp01(rawNorm), 0.36 * invGamma);
      const cIdx = Math.min(255, Math.max(0, Math.round(colorNorm * 255))) * 3;
      const pIdx = i * 4;
      rgba[pIdx] = emberLut[cIdx];
      rgba[pIdx + 1] = emberLut[cIdx + 1];
      rgba[pIdx + 2] = emberLut[cIdx + 2];
      rgba[pIdx + 3] = Math.round(alpha * 255);
    }
  } else if (preset === 's2-night-fusion') {
    thresholdValueForStats = null;
    const gBand = getFloatGrid('green');
    const s12Band = getFloatGrid('swir22');
    if (!gBand || !s12Band) return null;
    unit = 'W/m²/sr/µm';
    const emberLut = getColormapLut('ember-glow');

    for (let i = 0; i < totalPixels; i++) {
      const vG = gBand[i];
      const v12 = s12Band[i];
      if (!Number.isFinite(vG) || vG > 60000) continue;
      valuesGrid[i] = Number.isFinite(v12) && v12 < 60000 ? v12 : vG;
      const t = Math.pow(clamp01((vG - minVal) / safeSpan), 0.62 * invGamma);
      const midBoost = Math.sin(t * Math.PI);
      let r = clamp01(0.018 + t * 0.962);
      let g = clamp01(0.028 + t * 0.932 + midBoost * 0.06);
      let b = clamp01(0.052 + t * 0.828 + midBoost * 0.14);

      if (Number.isFinite(v12) && v12 < 60000 && v12 > 0.012) {
        const rawNorm = (v12 - 0.012) / 1.188;
        const alpha = Math.pow(clamp01(rawNorm / 0.045), 0.52);
        const colorNorm = Math.pow(clamp01(rawNorm), 0.36 * invGamma);
        const cIdx = Math.min(255, Math.max(0, Math.round(colorNorm * 255))) * 3;
        r = r * (1 - alpha) + (emberLut[cIdx] / 255) * alpha;
        g = g * (1 - alpha) + (emberLut[cIdx + 1] / 255) * alpha;
        b = b * (1 - alpha) + (emberLut[cIdx + 2] / 255) * alpha;
      }
      const pIdx = i * 4;
      rgba[pIdx] = Math.round(clamp01(r) * 255);
      rgba[pIdx + 1] = Math.round(clamp01(g) * 255);
      rgba[pIdx + 2] = Math.round(clamp01(b) * 255);
      rgba[pIdx + 3] = 255;
    }
  } else if (preset === 'custom-math') {
    thresholdValueForStats = null;
    if (customMath.mode === 'rgb') {
      const rBand = getGrid(customMath.rBand);
      const gBand = getGrid(customMath.gBand);
      const bBand = getGrid(customMath.bBand);
      if (!rBand || !gBand || !bBand) return null;
      unit = 'DN';

      for (let i = 0; i < totalPixels; i++) {
        const dnR = rBand[i];
        const dnG = gBand[i];
        const dnB = bBand[i];
        primaryRawDn[i] = dnR;
        if (dnR === 0 && dnG === 0 && dnB === 0) continue;

        valuesGrid[i] = (dnR + dnG + dnB) / 3;
        const pIdx = i * 4;
        rgba[pIdx] = Math.round(Math.pow(clamp01((dnR - minVal) / safeSpan), invGamma) * 255);
        rgba[pIdx + 1] = Math.round(Math.pow(clamp01((dnG - minVal) / safeSpan), invGamma) * 255);
        rgba[pIdx + 2] = Math.round(Math.pow(clamp01((dnB - minVal) / safeSpan), invGamma) * 255);
        rgba[pIdx + 3] = 255;
      }
    } else {
      const bandA = getGrid(customMath.indexA);
      const bandB = getGrid(customMath.indexB);
      if (!bandA || !bandB) return null;
      unit = 'Index';

      for (let i = 0; i < totalPixels; i++) {
        const va = bandA[i];
        const vb = bandB[i];
        primaryRawDn[i] = va;
        if (va === 0 && vb === 0) continue;
        const denom = va + vb;
        if (denom === 0) continue;
        const idxVal = (va - vb) / denom;
        valuesGrid[i] = idxVal;

        const norm = Math.pow(clamp01((idxVal - minVal) / safeSpan), invGamma);
        const cIdx = Math.min(255, Math.max(0, Math.round(norm * 255))) * 3;
        const pIdx = i * 4;
        rgba[pIdx] = lut[cIdx];
        rgba[pIdx + 1] = lut[cIdx + 1];
        rgba[pIdx + 2] = lut[cIdx + 2];
        rgba[pIdx + 3] = 255;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const dataUrl = canvas.toDataURL('image/png');
  const warped = skipMapWarp
    ? null
    : warpRgbaToWebMercator(rgba, width, height, item, upsampling);
  const stats = computeStats(
    valuesGrid,
    width,
    height,
    item,
    unit,
    aoiBbox,
    thresholdValueForStats
  );

  return {
    dataUrl,
    canvas,
    mapDataUrl: warped?.dataUrl ?? dataUrl,
    mapCoordinates: warped?.coordinates ?? getSceneCornerCoordinates(item),
    width,
    height,
    valuesGrid,
    primaryRawDn,
    stats,
    upsampling,
  };
}

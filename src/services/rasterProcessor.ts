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
  VisualizationPresetId,
} from '../types/landsat';
import { buildCelsiusLut } from '../utils/calibration';
import { getColormapLut, parseHexColor } from '../utils/colormaps';
import { aoiBboxToPixelBounds, getOverviewPixelAreaKm2 } from '../utils/projection';

function sampleBandValue(
  band: RasterOverview,
  x: number,
  y: number,
  outW: number,
  outH: number
): number {
  if (band.width === outW && band.height === outH) {
    return band.data[y * outW + x];
  }
  const bx = Math.min(Math.floor((x / outW) * band.width), band.width - 1);
  const by = Math.min(Math.floor((y / outH) * band.height), band.height - 1);
  return band.data[by * band.width + bx];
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

export function getRecommendedRangeForPreset(
  stats: RasterStats,
  preset: VisualizationPresetId
): [number, number] {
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
  } = params;

  const presetBandKeys: BandKey[] =
    preset === 'thermal-b10'
      ? ['lwir11']
      : preset === 'thermal-b11'
        ? ['lwir12']
        : preset === 'split-window'
          ? ['lwir11', 'lwir12']
          : preset === 'swir-fire'
            ? ['swir22', 'swir16', 'nir08']
            : preset === 'swir-thermal-fusion'
              ? ['swir22', 'swir16', 'lwir11']
              : preset === 'true-color'
                ? ['red', 'green', 'blue']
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

  const width = primary.width;
  const height = primary.height;
  const totalPixels = width * height;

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
    const band = bands[key];
    if (!band) return null;
    const bandNum: 10 | 11 = preset === 'thermal-b10' ? 10 : 11;
    const tempLut = buildCelsiusLut(bandNum, calibration);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const dn = sampleBandValue(band, x, y, width, height);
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
    }
  } else if (preset === 'split-window') {
    const b10 = bands.lwir11;
    const b11 = bands.lwir12;
    if (!b10 || !b11) return null;
    unit = 'Δ°C';
    thresholdValueForStats = null;

    const lut10 = buildCelsiusLut(10, calibration);
    const lut11 = buildCelsiusLut(11, calibration);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const dn10 = sampleBandValue(b10, x, y, width, height);
        const dn11 = sampleBandValue(b11, x, y, width, height);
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
    }
  } else if (preset === 'swir-fire') {
    const b7 = bands.swir22;
    const b6 = bands.swir16;
    const b5 = bands.nir08;
    if (!b7 || !b6 || !b5) return null;
    unit = 'DN';
    thresholdValueForStats = null;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const dn7 = sampleBandValue(b7, x, y, width, height);
        const dn6 = sampleBandValue(b6, x, y, width, height);
        const dn5 = sampleBandValue(b5, x, y, width, height);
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
    }
  } else if (preset === 'swir-thermal-fusion') {
    const b7 = bands.swir22;
    const b6 = bands.swir16;
    const b10 = bands.lwir11;
    if (!b7 || !b6 || !b10) return null;
    unit = '°C';

    const tempLut = buildCelsiusLut(10, calibration);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const dn10 = sampleBandValue(b10, x, y, width, height);
        const dn7 = sampleBandValue(b7, x, y, width, height);
        const dn6 = sampleBandValue(b6, x, y, width, height);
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
    }
  } else if (preset === 'true-color') {
    const rBand = bands.red;
    const gBand = bands.green;
    const bBand = bands.blue;
    if (!rBand || !gBand || !bBand) return null;
    unit = 'DN';
    thresholdValueForStats = null;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const dnR = sampleBandValue(rBand, x, y, width, height);
        const dnG = sampleBandValue(gBand, x, y, width, height);
        const dnB = sampleBandValue(bBand, x, y, width, height);
        primaryRawDn[i] = dnR;
        if (dnR === 0 && dnG === 0 && dnB === 0) continue;

        valuesGrid[i] = (dnR + dnG + dnB) / 3;
        const pIdx = i * 4;
        rgba[pIdx] = Math.round(Math.pow(clamp01((dnR - minVal) / safeSpan), invGamma) * 255);
        rgba[pIdx + 1] = Math.round(Math.pow(clamp01((dnG - minVal) / safeSpan), invGamma) * 255);
        rgba[pIdx + 2] = Math.round(Math.pow(clamp01((dnB - minVal) / safeSpan), invGamma) * 255);
        rgba[pIdx + 3] = 255;
      }
    }
  } else if (preset === 'custom-math') {
    thresholdValueForStats = null;
    if (customMath.mode === 'rgb') {
      const rBand = bands[customMath.rBand];
      const gBand = bands[customMath.gBand];
      const bBand = bands[customMath.bBand];
      if (!rBand || !gBand || !bBand) return null;
      unit = 'DN';

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x;
          const dnR = sampleBandValue(rBand, x, y, width, height);
          const dnG = sampleBandValue(gBand, x, y, width, height);
          const dnB = sampleBandValue(bBand, x, y, width, height);
          primaryRawDn[i] = dnR;
          if (dnR === 0 && dnG === 0 && dnB === 0) continue;

          valuesGrid[i] = (dnR + dnG + dnB) / 3;
          const pIdx = i * 4;
          rgba[pIdx] = Math.round(Math.pow(clamp01((dnR - minVal) / safeSpan), invGamma) * 255);
          rgba[pIdx + 1] = Math.round(Math.pow(clamp01((dnG - minVal) / safeSpan), invGamma) * 255);
          rgba[pIdx + 2] = Math.round(Math.pow(clamp01((dnB - minVal) / safeSpan), invGamma) * 255);
          rgba[pIdx + 3] = 255;
        }
      }
    } else {
      const bandA = bands[customMath.indexA];
      const bandB = bands[customMath.indexB];
      if (!bandA || !bandB) return null;
      unit = 'Index';

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x;
          const va = sampleBandValue(bandA, x, y, width, height);
          const vb = sampleBandValue(bandB, x, y, width, height);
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
  }

  ctx.putImageData(imgData, 0, 0);
  const dataUrl = canvas.toDataURL('image/png');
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
    width,
    height,
    valuesGrid,
    primaryRawDn,
    stats,
  };
}

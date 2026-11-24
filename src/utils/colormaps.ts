import type { ColormapName } from '../types/landsat';

type RGB = [number, number, number];

const COLORMAP_STOPS: Record<ColormapName, RGB[]> = {
  inferno: [
    [0, 0, 4],
    [40, 11, 84],
    [101, 21, 110],
    [159, 42, 99],
    [212, 72, 66],
    [245, 125, 21],
    [250, 193, 39],
    [252, 255, 164],
  ],
  'ember-glow': [
    [110, 8, 4],
    [195, 24, 8],
    [245, 76, 8],
    [255, 148, 12],
    [255, 214, 42],
    [255, 255, 232],
  ],
  magma: [
    [0, 0, 4],
    [28, 16, 68],
    [79, 18, 123],
    [129, 37, 129],
    [181, 54, 122],
    [229, 80, 100],
    [251, 135, 97],
    [254, 194, 135],
    [252, 253, 191],
  ],
  viridis: [
    [68, 1, 84],
    [72, 40, 120],
    [62, 73, 137],
    [49, 104, 142],
    [38, 130, 142],
    [31, 158, 137],
    [53, 183, 121],
    [110, 206, 88],
    [181, 222, 43],
    [253, 231, 37],
  ],
  plasma: [
    [13, 8, 135],
    [75, 3, 161],
    [125, 3, 168],
    [168, 34, 150],
    [203, 70, 121],
    [229, 107, 93],
    [248, 148, 65],
    [253, 195, 40],
    [240, 249, 33],
  ],
  turbo: [
    [48, 18, 59],
    [65, 69, 171],
    [43, 131, 240],
    [26, 188, 212],
    [70, 232, 134],
    [164, 248, 62],
    [237, 209, 58],
    [251, 130, 34],
    [214, 52, 17],
    [122, 4, 3],
  ],
  'cyan-hot': [
    [5, 8, 18],
    [10, 42, 78],
    [14, 116, 144],
    [34, 211, 238],
    [165, 243, 252],
    [255, 255, 255],
  ],
  grayscale: [
    [8, 10, 15],
    [70, 75, 85],
    [145, 150, 160],
    [215, 220, 228],
    [255, 255, 255],
  ],
  rdbu: [
    [5, 48, 97],
    [33, 102, 172],
    [103, 169, 207],
    [209, 229, 240],
    [247, 247, 247],
    [253, 219, 199],
    [239, 138, 98],
    [178, 24, 43],
    [103, 0, 31],
  ],
};

export const COLORMAP_LABELS: Record<ColormapName, string> = {
  inferno: 'Inferno (Thermal)',
  'ember-glow': 'Ember Glow (OSINT SWIR)',
  magma: 'Magma (Volcanic)',
  viridis: 'Viridis (Scientific)',
  plasma: 'Plasma (High Contrast)',
  turbo: 'Turbo (Rainbow)',
  'cyan-hot': 'Cyan-Hot (Night)',
  grayscale: 'Greyscale (IR)',
  rdbu: 'RdBu (Diverging ΔT)',
};

const LUT_CACHE = new Map<ColormapName, Uint8ClampedArray>();

export function getColormapLut(name: ColormapName): Uint8ClampedArray {
  const existing = LUT_CACHE.get(name);
  if (existing) return existing;

  const stops = COLORMAP_STOPS[name] ?? COLORMAP_STOPS.inferno;
  const lut = new Uint8ClampedArray(256 * 3);
  const segments = stops.length - 1;

  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    const scaled = t * segments;
    const idx = Math.min(Math.floor(scaled), segments - 1);
    const frac = scaled - idx;
    const c0 = stops[idx];
    const c1 = stops[idx + 1];
    lut[i * 3] = Math.round(c0[0] + (c1[0] - c0[0]) * frac);
    lut[i * 3 + 1] = Math.round(c0[1] + (c1[1] - c0[1]) * frac);
    lut[i * 3 + 2] = Math.round(c0[2] + (c1[2] - c0[2]) * frac);
  }

  LUT_CACHE.set(name, lut);
  return lut;
}

export function getColormapCssGradient(name: ColormapName): string {
  const stops = COLORMAP_STOPS[name] ?? COLORMAP_STOPS.inferno;
  const cssStops = stops.map((rgb, i) => {
    const pct = Math.round((i / (stops.length - 1)) * 100);
    return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]}) ${pct}%`;
  });
  return `linear-gradient(to right, ${cssStops.join(', ')})`;
}

export function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0, 255, 255];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 255,
    Number.isFinite(b) ? b : 255,
  ];
}

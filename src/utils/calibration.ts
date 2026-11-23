import type { MtlCalibration } from '../types/landsat';

export function getDefaultCalibration(sceneId: string, platform?: string): MtlCalibration {
  const isL8 = platform === 'LANDSAT_8' || sceneId.startsWith('LC08') || sceneId.startsWith('LO08');

  return {
    sceneId,
    loadedFromMtl: false,
    radianceMult: {
      1: 1.2777e-2,
      2: 1.3123e-2,
      3: 1.2107e-2,
      4: 1.02e-2,
      5: 6.2515e-3,
      6: 1.5539e-3,
      7: 5.2363e-4,
      8: 1.1511e-2,
      9: 2.4434e-3,
      10: isL8 ? 3.342e-4 : 3.8e-4,
      11: isL8 ? 3.342e-4 : 3.49e-4,
    },
    radianceAdd: {
      1: -63.88444,
      2: -65.61449,
      3: -60.53299,
      4: -50.99882,
      5: -31.25727,
      6: -7.76955,
      7: -2.61814,
      8: -57.5547,
      9: -12.21708,
      10: 0.1,
      11: 0.1,
    },
    reflectanceMult: {
      1: 2e-5,
      2: 2e-5,
      3: 2e-5,
      4: 2e-5,
      5: 2e-5,
      6: 2e-5,
      7: 2e-5,
      8: 2e-5,
      9: 2e-5,
    },
    reflectanceAdd: {
      1: -0.1,
      2: -0.1,
      3: -0.1,
      4: -0.1,
      5: -0.1,
      6: -0.1,
      7: -0.1,
      8: -0.1,
      9: -0.1,
    },
    k1: {
      10: isL8 ? 774.8853 : 799.0284,
      11: isL8 ? 480.8883 : 475.6581,
    },
    k2: {
      10: isL8 ? 1321.0789 : 1329.2405,
      11: isL8 ? 1201.1442 : 1198.3494,
    },
  };
}

interface RawMtlFile {
  LANDSAT_METADATA_FILE?: {
    LEVEL1_RADIOMETRIC_RESCALING?: Record<string, string | number>;
    LEVEL1_THERMAL_CONSTANTS?: Record<string, string | number>;
  };
}

export function parseMtlJson(raw: unknown, sceneId: string, platform?: string): MtlCalibration {
  const base = getDefaultCalibration(sceneId, platform);
  const meta = (raw as RawMtlFile)?.LANDSAT_METADATA_FILE;
  if (!meta) return base;

  const rescaling = meta.LEVEL1_RADIOMETRIC_RESCALING ?? {};
  const thermal = meta.LEVEL1_THERMAL_CONSTANTS ?? {};

  for (let b = 1; b <= 11; b++) {
    const rm = Number(rescaling[`RADIANCE_MULT_BAND_${b}`]);
    const ra = Number(rescaling[`RADIANCE_ADD_BAND_${b}`]);
    if (Number.isFinite(rm)) base.radianceMult[b] = rm;
    if (Number.isFinite(ra)) base.radianceAdd[b] = ra;

    if (b <= 9) {
      const refM = Number(rescaling[`REFLECTANCE_MULT_BAND_${b}`]);
      const refA = Number(rescaling[`REFLECTANCE_ADD_BAND_${b}`]);
      if (Number.isFinite(refM)) base.reflectanceMult[b] = refM;
      if (Number.isFinite(refA)) base.reflectanceAdd[b] = refA;
    }
  }

  const k1_10 = Number(thermal.K1_CONSTANT_BAND_10);
  const k2_10 = Number(thermal.K2_CONSTANT_BAND_10);
  const k1_11 = Number(thermal.K1_CONSTANT_BAND_11);
  const k2_11 = Number(thermal.K2_CONSTANT_BAND_11);

  if (Number.isFinite(k1_10)) base.k1[10] = k1_10;
  if (Number.isFinite(k2_10)) base.k2[10] = k2_10;
  if (Number.isFinite(k1_11)) base.k1[11] = k1_11;
  if (Number.isFinite(k2_11)) base.k2[11] = k2_11;

  base.loadedFromMtl = true;
  return base;
}

export function dnToRadiance(dn: number, bandNumber: number, cal: MtlCalibration): number {
  if (dn <= 0) return NaN;
  const mult = cal.radianceMult[bandNumber] ?? 0.00038;
  const add = cal.radianceAdd[bandNumber] ?? 0.1;
  return mult * dn + add;
}

export function dnToKelvin(dn: number, bandNumber: 10 | 11, cal: MtlCalibration): number {
  if (dn <= 0) return NaN;
  const rad = dnToRadiance(dn, bandNumber, cal);
  if (!Number.isFinite(rad) || rad <= 0) return NaN;
  const k1 = cal.k1[bandNumber];
  const k2 = cal.k2[bandNumber];
  const denom = Math.log(k1 / rad + 1);
  if (!Number.isFinite(denom) || denom <= 0) return NaN;
  return k2 / denom;
}

export function dnToCelsius(dn: number, bandNumber: 10 | 11, cal: MtlCalibration): number {
  const k = dnToKelvin(dn, bandNumber, cal);
  return Number.isFinite(k) ? k - 273.15 : NaN;
}

/**
 * Builds a 65,536-entry Lookup Table mapping 16-bit Digital Number (0..65535)
 * directly to Brightness Temperature in °C for sub-2ms calibration over 1M+ pixels.
 */
export function buildCelsiusLut(bandNumber: 10 | 11, cal: MtlCalibration): Float32Array {
  const lut = new Float32Array(65536);
  lut[0] = NaN;
  const mult = cal.radianceMult[bandNumber];
  const add = cal.radianceAdd[bandNumber];
  const k1 = cal.k1[bandNumber];
  const k2 = cal.k2[bandNumber];

  for (let dn = 1; dn < 65536; dn++) {
    const rad = mult * dn + add;
    if (rad <= 0) {
      lut[dn] = NaN;
    } else {
      lut[dn] = k2 / Math.log(k1 / rad + 1) - 273.15;
    }
  }
  return lut;
}

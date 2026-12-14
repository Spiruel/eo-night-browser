import {
  COGLayer,
  COGSource,
  MultiCOGLayer,
  MultiCOGSource,
} from '@developmentseed/deck.gl-geotiff';
import { defaultDecoderPool } from '@developmentseed/geotiff';
import type { Layer } from '@deck.gl/core';
import type { RasterModule } from '@developmentseed/deck.gl-raster';
import {
  epsgResolver as defaultEpsgResolver,
  type ProjectionDefinition,
} from '@developmentseed/proj';
import type { ShaderModule } from '@luma.gl/shadertools';
import proj4 from 'proj4';
import {
  isDirectHttpCogScene,
  isSentinel2Preset,
  type BandKey,
  type BlendMode,
  type ColormapName,
  type CustomMathConfig,
  type MtlCalibration,
  type StacItem,
  type ThresholdMaskConfig,
  type UpsamplingMode,
  type VisualizationPresetId,
} from '../types/landsat';
import { getApiBase, USE_LIVE_API, isProxyUnreachable } from './proxyHealth';
import { getStaticFullresUrl } from './staticFullres';
import { parseHexColor } from '../utils/colormaps';
import { aoiBboxToPixelBounds, getSceneGeoExtent } from '../utils/projection';

const COLORMAP_INDEX: Record<ColormapName, number> = {
  inferno: 0,
  'ember-glow': 1,
  magma: 2,
  viridis: 3,
  plasma: 4,
  turbo: 5,
  'cyan-hot': 6,
  grayscale: 7,
  rdbu: 8,
};

function ensureProjDef(epsg: number): string | null {
  const key = `EPSG:${epsg}`;
  if (proj4.defs(key) !== undefined) return key;

  if (epsg >= 32601 && epsg <= 32660) {
    const zone = epsg - 32600;
    proj4.defs(key, `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`);
    return key;
  }
  if (epsg >= 32701 && epsg <= 32760) {
    const zone = epsg - 32700;
    proj4.defs(key, `+proj=utm +zone=${zone} +south +datum=WGS84 +units=m +no_defs`);
    return key;
  }
  if (epsg === 3031) {
    proj4.defs(
      key,
      '+proj=stere +lat_0=-90 +lat_ts=-71 +lon_0=0 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs'
    );
    return key;
  }
  if (epsg === 3413) {
    proj4.defs(
      key,
      '+proj=stere +lat_0=90 +lat_ts=70 +lon_0=-45 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs'
    );
    return key;
  }
  return null;
}

export async function landsatEpsgResolver(
  epsg: number
): Promise<ProjectionDefinition> {
  if (epsg === 4326 || epsg === 3857) {
    return defaultEpsgResolver(epsg);
  }
  const key = ensureProjDef(epsg);
  if (key) {
    const proj = new (proj4 as unknown as { Proj: new (code: string) => Record<string, unknown> }).Proj(key);
    return {
      ...proj,
      title: (proj.title as string | undefined) ?? key,
    } as unknown as ProjectionDefinition;
  }
  return defaultEpsgResolver(epsg);
}

function getS3AssetHref(item: StacItem, assetKey: string): string | null {
  const asset = item.assets?.[assetKey];
  if (!asset) return null;
  const alt = asset.alternate?.s3?.href;
  if (alt && alt.startsWith('s3://')) return alt;
  if (asset.href && asset.href.startsWith('s3://')) return asset.href;
  if (asset.href && asset.href.includes('landsatlook.usgs.gov/data/')) {
    const idx = asset.href.indexOf('/data/');
    if (idx !== -1) {
      return `s3://usgs-landsat/${asset.href.slice(idx + 6)}`;
    }
  }
  return null;
}

export function getBandCogProxyUrl(
  item: StacItem,
  bandKey: BandKey
): string | null {
  // GPU tiles stream through the proxy; if it's blocked, keep the CPU overview layer visible.
  if (!USE_LIVE_API || isProxyUnreachable()) return null;
  const s3Url = getS3AssetHref(item, bandKey);
  if (!s3Url) return null;
  return `${getApiBase()}/api/s3-asset?s3Url=${encodeURIComponent(s3Url)}`;
}

/**
 * GPU tile source: the proxy for any scene, or the full-res highlight crop on
 * github.io when the proxy is blocked. Crops cover only part of the scene, so
 * windowed reads that assume the full scene grid must keep using
 * getBandCogProxyUrl.
 */
function getGpuBandUrl(item: StacItem, bandKey: BandKey): string | null {
  if (isDirectHttpCogScene(item)) {
    const href = item.assets?.[bandKey]?.href;
    if (href && (href.startsWith('https://') || href.startsWith('http://'))) {
      return href;
    }
    return null;
  }
  return getBandCogProxyUrl(item, bandKey) ?? getStaticFullresUrl(item.id, bandKey);
}

export function getPresetBandComposite(
  preset: VisualizationPresetId,
  customMath: CustomMathConfig
): { bands: BandKey[]; composite: { r: string; g?: string; b?: string } } {
  switch (preset) {
    case 'thermal-b10':
      return { bands: ['lwir11'], composite: { r: 'lwir11' } };
    case 'thermal-b11':
      return { bands: ['lwir12'], composite: { r: 'lwir12' } };
    case 'split-window':
      return {
        bands: ['lwir11', 'lwir12'],
        composite: { r: 'lwir11', g: 'lwir12' },
      };
    case 'swir-b7-osint':
      return { bands: ['swir22'], composite: { r: 'swir22' } };
    case 'swir-fire':
      return {
        bands: ['swir22', 'swir16', 'nir08'],
        composite: { r: 'swir22', g: 'swir16', b: 'nir08' },
      };
    case 'swir-thermal-fusion':
      return {
        bands: ['lwir11', 'swir22', 'swir16'],
        composite: { r: 'lwir11', g: 'swir22', b: 'swir16' },
      };
    case 'true-color':
      return {
        bands: ['red', 'green', 'blue'],
        composite: { r: 'red', g: 'green', b: 'blue' },
      };
    case 's2-night-lights':
      return {
        bands: ['green'],
        composite: { r: 'green' },
      };
    case 's2-true-color-rgb':
      return {
        bands: ['red', 'green', 'blue'],
        composite: { r: 'red', g: 'green', b: 'blue' },
      };
    case 's2-swir-rgb':
      return {
        bands: ['swir22', 'swir16', 'nir08'],
        composite: { r: 'swir22', g: 'swir16', b: 'nir08' },
      };
    case 's2-swir-flares':
      return {
        bands: ['swir22'],
        composite: { r: 'swir22' },
      };
    case 's2-night-fusion':
      return {
        bands: ['green', 'swir22'],
        composite: { r: 'green', g: 'swir22' },
      };
    case 's2-nir-urban':
      return {
        bands: ['nir08'],
        composite: { r: 'nir08' },
      };
    case 'custom-math':
      if (customMath.mode === 'rgb') {
        const bands = Array.from(
          new Set([customMath.rBand, customMath.gBand, customMath.bBand])
        );
        return {
          bands,
          composite: {
            r: customMath.rBand,
            g: customMath.gBand,
            b: customMath.bBand,
          },
        };
      }
      return {
        bands: Array.from(new Set([customMath.indexA, customMath.indexB])),
        composite: { r: customMath.indexA, g: customMath.indexB },
      };
  }
}

export interface NightSightShaderProps extends Record<string, number | readonly number[]> {
  mode: number;
  colormapId: number;
  minVal: number;
  maxVal: number;
  invGamma: number;
  inputScale: number;
  radMultA: number;
  radAddA: number;
  k1A: number;
  k2A: number;
  radMultB: number;
  radAddB: number;
  k1B: number;
  k2B: number;
  threshEnabled: number;
  threshMinC: number;
  threshColor: readonly [number, number, number];
}

const MODULE_NAME = 'nightsight';

const NIGHTSIGHT_FS_DECL = /* glsl */ `
uniform ${MODULE_NAME}Uniforms {
  float mode;
  float colormapId;
  float minVal;
  float maxVal;
  float invGamma;
  float inputScale;
  float radMultA;
  float radAddA;
  float k1A;
  float k2A;
  float radMultB;
  float radAddB;
  float k1B;
  float k2B;
  float threshEnabled;
  float threshMinC;
  vec3 threshColor;
} ${MODULE_NAME};

vec3 nsLerpStops6(float t, vec3 c0, vec3 c1, vec3 c2, vec3 c3, vec3 c4, vec3 c5) {
  float s = clamp(t, 0.0, 1.0) * 5.0;
  if (s < 1.0) return mix(c0, c1, s);
  if (s < 2.0) return mix(c1, c2, s - 1.0);
  if (s < 3.0) return mix(c2, c3, s - 2.0);
  if (s < 4.0) return mix(c3, c4, s - 3.0);
  return mix(c4, c5, s - 4.0);
}

vec3 nsLerpStops8(float t, vec3 c0, vec3 c1, vec3 c2, vec3 c3, vec3 c4, vec3 c5, vec3 c6, vec3 c7) {
  float s = clamp(t, 0.0, 1.0) * 7.0;
  if (s < 1.0) return mix(c0, c1, s);
  if (s < 2.0) return mix(c1, c2, s - 1.0);
  if (s < 3.0) return mix(c2, c3, s - 2.0);
  if (s < 4.0) return mix(c3, c4, s - 3.0);
  if (s < 5.0) return mix(c4, c5, s - 4.0);
  if (s < 6.0) return mix(c5, c6, s - 5.0);
  return mix(c6, c7, s - 6.0);
}

vec3 nsSampleColormap(int cmapId, float t) {
  if (cmapId == 0) {
    // inferno
    return nsLerpStops8(t,
      vec3(0.0, 0.0, 4.0)/255.0, vec3(40.0, 11.0, 84.0)/255.0,
      vec3(101.0, 21.0, 110.0)/255.0, vec3(159.0, 42.0, 99.0)/255.0,
      vec3(212.0, 72.0, 66.0)/255.0, vec3(245.0, 125.0, 21.0)/255.0,
      vec3(250.0, 193.0, 39.0)/255.0, vec3(252.0, 255.0, 164.0)/255.0);
  }
  if (cmapId == 1) {
    // ember-glow
    return nsLerpStops6(t,
      vec3(110.0, 8.0, 4.0)/255.0, vec3(195.0, 24.0, 8.0)/255.0,
      vec3(245.0, 76.0, 8.0)/255.0, vec3(255.0, 148.0, 12.0)/255.0,
      vec3(255.0, 214.0, 42.0)/255.0, vec3(255.0, 255.0, 232.0)/255.0);
  }
  if (cmapId == 2) {
    // magma
    return nsLerpStops8(t,
      vec3(0.0, 0.0, 4.0)/255.0, vec3(28.0, 16.0, 68.0)/255.0,
      vec3(79.0, 18.0, 123.0)/255.0, vec3(129.0, 37.0, 129.0)/255.0,
      vec3(181.0, 54.0, 122.0)/255.0, vec3(229.0, 80.0, 100.0)/255.0,
      vec3(251.0, 135.0, 97.0)/255.0, vec3(252.0, 253.0, 191.0)/255.0);
  }
  if (cmapId == 3) {
    // viridis
    return nsLerpStops8(t,
      vec3(68.0, 1.0, 84.0)/255.0, vec3(72.0, 40.0, 120.0)/255.0,
      vec3(62.0, 73.0, 137.0)/255.0, vec3(49.0, 104.0, 142.0)/255.0,
      vec3(38.0, 130.0, 142.0)/255.0, vec3(53.0, 183.0, 121.0)/255.0,
      vec3(181.0, 222.0, 43.0)/255.0, vec3(253.0, 231.0, 37.0)/255.0);
  }
  if (cmapId == 4) {
    // plasma
    return nsLerpStops8(t,
      vec3(13.0, 8.0, 135.0)/255.0, vec3(75.0, 3.0, 161.0)/255.0,
      vec3(125.0, 3.0, 168.0)/255.0, vec3(168.0, 34.0, 150.0)/255.0,
      vec3(203.0, 70.0, 121.0)/255.0, vec3(229.0, 107.0, 93.0)/255.0,
      vec3(253.0, 195.0, 40.0)/255.0, vec3(240.0, 249.0, 33.0)/255.0);
  }
  if (cmapId == 5) {
    // turbo
    return nsLerpStops8(t,
      vec3(48.0, 18.0, 59.0)/255.0, vec3(65.0, 69.0, 171.0)/255.0,
      vec3(43.0, 131.0, 240.0)/255.0, vec3(26.0, 188.0, 212.0)/255.0,
      vec3(70.0, 232.0, 134.0)/255.0, vec3(237.0, 209.0, 58.0)/255.0,
      vec3(251.0, 130.0, 34.0)/255.0, vec3(122.0, 4.0, 3.0)/255.0);
  }
  if (cmapId == 6) {
    // cyan-hot
    return nsLerpStops6(t,
      vec3(5.0, 8.0, 18.0)/255.0, vec3(10.0, 42.0, 78.0)/255.0,
      vec3(14.0, 116.0, 144.0)/255.0, vec3(34.0, 211.0, 238.0)/255.0,
      vec3(165.0, 243.0, 252.0)/255.0, vec3(1.0, 1.0, 1.0));
  }
  if (cmapId == 7) {
    // grayscale
    return nsLerpStops6(t,
      vec3(8.0, 10.0, 15.0)/255.0, vec3(70.0, 75.0, 85.0)/255.0,
      vec3(145.0, 150.0, 160.0)/255.0, vec3(185.0, 190.0, 198.0)/255.0,
      vec3(215.0, 220.0, 228.0)/255.0, vec3(1.0, 1.0, 1.0));
  }
  // rdbu
  return nsLerpStops8(t,
    vec3(5.0, 48.0, 97.0)/255.0, vec3(33.0, 102.0, 172.0)/255.0,
    vec3(103.0, 169.0, 207.0)/255.0, vec3(247.0, 247.0, 247.0)/255.0,
    vec3(253.0, 219.0, 199.0)/255.0, vec3(239.0, 138.0, 98.0)/255.0,
    vec3(178.0, 24.0, 43.0)/255.0, vec3(103.0, 0.0, 31.0)/255.0);
}

float nsDnToCelsius(float dn, float mult, float add, float k1, float k2) {
  float rad = mult * dn + add;
  if (rad <= 0.0001) return -999.0;
  return (k2 / log(k1 / rad + 1.0)) - 273.15;
}
`;

const NIGHTSIGHT_FS_FILTER = /* glsl */ `
  int nsMode = int(${MODULE_NAME}.mode + 0.5);
  int nsCmap = int(${MODULE_NAME}.colormapId + 0.5);
  float nsSpan = max(0.0001, ${MODULE_NAME}.maxVal - ${MODULE_NAME}.minVal);
  float dnR = color.r * ${MODULE_NAME}.inputScale;
  float dnG = color.g * ${MODULE_NAME}.inputScale;
  float dnB = color.b * ${MODULE_NAME}.inputScale;

  if (nsMode == 0) {
    // Thermal B10 or B11
    if (dnR < 0.5) discard;
    float tempC = nsDnToCelsius(dnR, ${MODULE_NAME}.radMultA, ${MODULE_NAME}.radAddA, ${MODULE_NAME}.k1A, ${MODULE_NAME}.k2A);
    if (tempC < -200.0) discard;
    if (${MODULE_NAME}.threshEnabled > 0.5 && tempC >= ${MODULE_NAME}.threshMinC) {
      color = vec4(${MODULE_NAME}.threshColor, 1.0);
    } else {
      float t = pow(clamp((tempC - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), ${MODULE_NAME}.invGamma);
      color = vec4(nsSampleColormap(nsCmap, t), 1.0);
    }
  } else if (nsMode == 1) {
    // Split-window B10 - B11
    if (dnR < 0.5 || dnG < 0.5) discard;
    float t10 = nsDnToCelsius(dnR, ${MODULE_NAME}.radMultA, ${MODULE_NAME}.radAddA, ${MODULE_NAME}.k1A, ${MODULE_NAME}.k2A);
    float t11 = nsDnToCelsius(dnG, ${MODULE_NAME}.radMultB, ${MODULE_NAME}.radAddB, ${MODULE_NAME}.k1B, ${MODULE_NAME}.k2B);
    float diff = t10 - t11;
    float t = pow(clamp((diff - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), ${MODULE_NAME}.invGamma);
    color = vec4(nsSampleColormap(nsCmap, t), 1.0);
  } else if (nsMode == 2) {
    // SWIR B7 OSINT transparent hotspot overlay
    if (dnR < 0.5) discard;
    float rawNorm = (dnR - ${MODULE_NAME}.minVal) / nsSpan;
    if (rawNorm <= 0.0) discard;
    float alpha = pow(clamp(rawNorm / 0.06, 0.0, 1.0), 0.55);
    if (alpha < 0.004) discard;
    float colorNorm = pow(clamp(rawNorm, 0.0, 1.0), 0.42 * ${MODULE_NAME}.invGamma);
    color = vec4(nsSampleColormap(nsCmap, colorNorm), alpha);
  } else if (nsMode == 3) {
    // SWIR Fire RGB (B7-B6-B5)
    if (dnR < 0.5 && dnG < 0.5 && dnB < 0.5) discard;
    float r = max(6.0 / 255.0, pow(clamp((dnR - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), ${MODULE_NAME}.invGamma));
    float g = max(8.0 / 255.0, pow(clamp((dnG - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), ${MODULE_NAME}.invGamma));
    float b = max(14.0 / 255.0, pow(clamp((dnB - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), ${MODULE_NAME}.invGamma));
    color = vec4(r, g, b, 1.0);
  } else if (nsMode == 4) {
    // SWIR + Thermal Fusion (R=B10, G=B7, B=B6)
    if (dnR < 0.5) discard;
    float tempC = nsDnToCelsius(dnR, ${MODULE_NAME}.radMultA, ${MODULE_NAME}.radAddA, ${MODULE_NAME}.k1A, ${MODULE_NAME}.k2A);
    if (tempC < -200.0) discard;
    if (${MODULE_NAME}.threshEnabled > 0.5 && tempC >= ${MODULE_NAME}.threshMinC) {
      color = vec4(${MODULE_NAME}.threshColor, 1.0);
    } else {
      float tNorm = pow(clamp((tempC - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), ${MODULE_NAME}.invGamma);
      vec3 baseCol = vec3(8.0 + tNorm * 55.0, 14.0 + tNorm * 105.0, 28.0 + tNorm * 145.0) / 255.0;
      float swir7 = pow(clamp((dnG - 5060.0) / 6500.0, 0.0, 1.0), 0.55);
      float swir6 = pow(clamp((dnB - 5060.0) / 6500.0, 0.0, 1.0), 0.55);
      float fire = max(swir7, swir6);
      if (fire > 0.03) {
        vec3 blaze = vec3(
          baseCol.r * (1.0 - fire) + fire,
          baseCol.g * (1.0 - fire) + ((90.0 + 165.0 * swir6) / 255.0) * fire,
          baseCol.b * (1.0 - fire) + (220.0 / 255.0) * swir6 * swir6
        );
        color = vec4(clamp(blaze, 0.0, 1.0), 1.0);
      } else {
        color = vec4(baseCol, 1.0);
      }
    }
  } else if (nsMode == 5 || nsMode == 6) {
    // True Colour or Custom RGB
    if (dnR < 0.5 && dnG < 0.5 && dnB < 0.5) discard;
    float r = pow(clamp((dnR - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), ${MODULE_NAME}.invGamma);
    float g = pow(clamp((dnG - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), ${MODULE_NAME}.invGamma);
    float b = pow(clamp((dnB - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), ${MODULE_NAME}.invGamma);
    color = vec4(r, g, b, 1.0);
  } else if (nsMode == 8) {
    // Sentinel-2A 10m Visible Night Lights (1-band B03 float32 radiance, nodata=65535)
    if (dnR > 60000.0 || isnan(dnR)) discard;
    float t = pow(clamp((dnR - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), 0.62 * ${MODULE_NAME}.invGamma);
    vec3 col = mix(
      vec3(0.018, 0.028, 0.052),
      vec3(0.98, 0.96, 0.88),
      t
    );
    // Subtle cyan-silver tint in midtones for crisp urban/port street legibility
    col.b = clamp(col.b + sin(t * 3.14159) * 0.14, 0.0, 1.0);
    col.g = clamp(col.g + sin(t * 3.14159) * 0.06, 0.0, 1.0);
    color = vec4(col, 1.0);
  } else if (nsMode == 9) {
    // Sentinel-2A 20m SWIR-2 Industrial Flares (1-band B12 transparent hotspot overlay)
    if (dnR > 60000.0 || isnan(dnR)) discard;
    float rawNorm = (dnR - ${MODULE_NAME}.minVal) / nsSpan;
    if (rawNorm <= 0.0) discard;
    float alpha = pow(clamp(rawNorm / 0.045, 0.0, 1.0), 0.52);
    if (alpha < 0.008) discard;
    float colorNorm = pow(clamp(rawNorm, 0.0, 1.0), 0.36 * ${MODULE_NAME}.invGamma);
    color = vec4(nsSampleColormap(1, colorNorm), alpha);
  } else if (nsMode == 10) {
    // Fallback mode 10 (identical to mode 8 if invoked on a single-band base)
    if (dnR > 60000.0 || isnan(dnR)) discard;
    float t = pow(clamp((dnR - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), 0.62 * ${MODULE_NAME}.invGamma);
    vec3 col = mix(vec3(0.018, 0.028, 0.052), vec3(0.98, 0.96, 0.88), t);
    col.b = clamp(col.b + sin(t * 3.14159) * 0.14, 0.0, 1.0);
    color = vec4(col, 1.0);
  } else if (nsMode == 11) {
    // Additive RGB Channel R (base layer, opaque dark floor)
    if (dnR > 60000.0 || isnan(dnR)) discard;
    float v = pow(clamp((dnR - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), 0.65 * ${MODULE_NAME}.invGamma);
    color = vec4(max(0.012, v), 0.016, 0.028, 1.0);
  } else if (nsMode == 12) {
    // Additive RGB Channel G (additive blend over Channel R)
    if (dnR > 60000.0 || isnan(dnR)) discard;
    float v = pow(clamp((dnR - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), 0.65 * ${MODULE_NAME}.invGamma);
    if (v < 0.002) discard;
    color = vec4(0.0, v, 0.0, 1.0);
  } else if (nsMode == 13) {
    // Additive RGB Channel B (additive blend over Channels R+G)
    if (dnR > 60000.0 || isnan(dnR)) discard;
    float v = pow(clamp((dnR - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), 0.65 * ${MODULE_NAME}.invGamma);
    if (v < 0.002) discard;
    color = vec4(0.0, 0.0, v, 1.0);
  } else if (nsMode == 14) {
    // Sentinel-2A Single-Band Colormapped Radiance (B03 / B08)
    if (dnR > 60000.0 || isnan(dnR)) discard;
    float t = pow(clamp((dnR - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), 0.62 * ${MODULE_NAME}.invGamma);
    color = vec4(nsSampleColormap(nsCmap, t), 1.0);
  } else {
    // Custom Normalized Difference Index (A - B) / (A + B)
    if (dnR < 0.5 && dnG < 0.5) discard;
    float denom = dnR + dnG;
    if (denom < 0.5) discard;
    float idxVal = (dnR - dnG) / denom;
    float t = pow(clamp((idxVal - ${MODULE_NAME}.minVal) / nsSpan, 0.0, 1.0), ${MODULE_NAME}.invGamma);
    color = vec4(nsSampleColormap(nsCmap, t), 1.0);
  }
`;

export const NightSightShader: ShaderModule<NightSightShaderProps> = {
  name: MODULE_NAME,
  fs: NIGHTSIGHT_FS_DECL,
  inject: {
    'fs:DECKGL_FILTER_COLOR': NIGHTSIGHT_FS_FILTER,
  },
  uniformTypes: {
    mode: 'f32',
    colormapId: 'f32',
    minVal: 'f32',
    maxVal: 'f32',
    invGamma: 'f32',
    inputScale: 'f32',
    radMultA: 'f32',
    radAddA: 'f32',
    k1A: 'f32',
    k2A: 'f32',
    radMultB: 'f32',
    radAddB: 'f32',
    k1B: 'f32',
    k2B: 'f32',
    threshEnabled: 'f32',
    threshMinC: 'f32',
    threshColor: 'vec3<f32>',
  },
  getUniforms: (props: Partial<NightSightShaderProps>) => ({
    mode: props.mode ?? 0,
    colormapId: props.colormapId ?? 0,
    minVal: props.minVal ?? 0,
    maxVal: props.maxVal ?? 40,
    invGamma: props.invGamma ?? 1,
    inputScale: props.inputScale ?? 65535.0,
    radMultA: props.radMultA ?? 3.8e-4,
    radAddA: props.radAddA ?? 0.1,
    k1A: props.k1A ?? 799.0284,
    k2A: props.k2A ?? 1329.2405,
    radMultB: props.radMultB ?? 3.49e-4,
    radAddB: props.radAddB ?? 0.1,
    k1B: props.k1B ?? 475.6581,
    k2B: props.k2B ?? 1198.3494,
    threshEnabled: props.threshEnabled ?? 0,
    threshMinC: props.threshMinC ?? 35,
    threshColor: props.threshColor ?? [0.133, 0.827, 0.933],
  }),
};

export function buildNightSightShaderProps(params: {
  preset: VisualizationPresetId;
  colormap: ColormapName;
  calibration: MtlCalibration;
  minVal: number;
  maxVal: number;
  gamma: number;
  thresholdMask: ThresholdMaskConfig;
  customMath: CustomMathConfig;
  inputScaleOverride?: number;
}): NightSightShaderProps {
  const {
    preset,
    colormap,
    calibration,
    minVal,
    maxVal,
    gamma,
    thresholdMask,
    customMath,
  } = params;

  const mode =
    preset === 'thermal-b10' || preset === 'thermal-b11'
      ? 0
      : preset === 'split-window'
        ? 1
        : preset === 'swir-b7-osint'
          ? 2
          : preset === 'swir-fire'
            ? 3
            : preset === 'swir-thermal-fusion'
              ? 4
              : preset === 'true-color'
                ? 5
                : preset === 's2-night-lights' || preset === 's2-nir-urban'
                  ? 14
                  : preset === 's2-swir-flares'
                    ? 9
                    : preset === 's2-night-fusion'
                      ? 10
                      : preset === 's2-true-color-rgb' || preset === 's2-swir-rgb'
                        ? 11
                        : customMath.mode === 'rgb'
                          ? 6
                          : 7;

  const isS2 = isSentinel2Preset(preset);
  const thermalBandA: 10 | 11 = preset === 'thermal-b11' ? 11 : 10;
  const [mr, mg, mb] = parseHexColor(thresholdMask.highlightColor);

  return {
    mode,
    colormapId: COLORMAP_INDEX[colormap] ?? 0,
    minVal,
    maxVal,
    invGamma: 1 / Math.max(0.2, gamma),
    inputScale: params.inputScaleOverride ?? (isS2 ? 1.0 : 65535.0),
    radMultA: calibration.radianceMult[thermalBandA] ?? 3.8e-4,
    radAddA: calibration.radianceAdd[thermalBandA] ?? 0.1,
    k1A: calibration.k1[thermalBandA] ?? 799.0284,
    k2A: calibration.k2[thermalBandA] ?? 1329.2405,
    radMultB: calibration.radianceMult[11] ?? 3.49e-4,
    radAddB: calibration.radianceAdd[11] ?? 0.1,
    k1B: calibration.k1[11] ?? 475.6581,
    k2B: calibration.k2[11] ?? 1198.3494,
    threshEnabled: thresholdMask.enabled ? 1 : 0,
    threshMinC: thresholdMask.minTempC,
    threshColor: [mr / 255, mg / 255, mb / 255] as const,
  };
}

let cachedFloatLinear: boolean | null = null;

function canLinearFilterFloat32(): boolean {
  if (cachedFloatLinear !== null) return cachedFloatLinear;
  if (typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const gl = c.getContext('webgl2');
    if (!gl) {
      cachedFloatLinear = false;
      return false;
    }
    const ext = gl.getExtension('OES_texture_float_linear');
    cachedFloatLinear = Boolean(ext);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return cachedFloatLinear;
  } catch {
    cachedFloatLinear = false;
    return false;
  }
}

export interface GpuRasterCapabilities {
  supported: boolean;
  linearFilterable: boolean;
}

let cachedGpuRasterCaps: GpuRasterCapabilities | null = null;

/**
 * Probes actual WebGL2 texture-sampling behaviour on a throwaway canvas.
 * Firefox exposes EXT_texture_norm16 (R16_EXT / r16unorm) but lacks GL_LINEAR
 * filtering on it, marking textures incomplete and returning vec4(0) if drawn
 * with linear filtering — which causes NightSightShader to discard all pixels.
 */
export function getGpuRasterCapabilities(): GpuRasterCapabilities {
  if (cachedGpuRasterCaps) return cachedGpuRasterCaps;
  if (typeof document === 'undefined') {
    return { supported: true, linearFilterable: true };
  }

  let result: GpuRasterCapabilities = { supported: false, linearFilterable: false };
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 4;
  const gl = canvas.getContext('webgl2');
  if (!gl) {
    cachedGpuRasterCaps = result;
    return result;
  }

  let tex: WebGLTexture | null = null;
  let vs: WebGLShader | null = null;
  let fs: WebGLShader | null = null;
  let prog: WebGLProgram | null = null;

  try {
    const ext16 = gl.getExtension('EXT_texture_norm16') as { R16_EXT: number } | null;
    const useNorm16 = Boolean(ext16);
    if (!useNorm16) {
      gl.getExtension('OES_texture_float_linear');
    }

    const internalFormat = useNorm16 && ext16 ? ext16.R16_EXT : gl.R32F;
    const type = useNorm16 ? gl.UNSIGNED_SHORT : gl.FLOAT;
    const data = useNorm16
      ? new Uint16Array([65535, 65535, 65535, 65535])
      : new Float32Array([1, 1, 1, 1]);

    vs = gl.createShader(gl.VERTEX_SHADER);
    fs = gl.createShader(gl.FRAGMENT_SHADER);
    prog = gl.createProgram();
    tex = gl.createTexture();
    if (!vs || !fs || !prog || !tex) {
      cachedGpuRasterCaps = result;
      return result;
    }

    gl.shaderSource(vs, '#version 300 es\nvoid main(){gl_Position=vec4(0,0,0,1);gl_PointSize=4.0;}');
    gl.compileShader(vs);
    gl.shaderSource(
      fs,
      '#version 300 es\nprecision highp float;uniform sampler2D u;out vec4 o;void main(){o=texture(u,vec2(0.5));}'
    );
    gl.compileShader(fs);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      cachedGpuRasterCaps = result;
      return result;
    }
    gl.useProgram(prog);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, internalFormat, 2, 2);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2, 2, gl.RED, type, data);

    const drawAndCheck = (filter: number): boolean => {
      if (!tex) return false;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, 1);
      const px = new Uint8Array(4);
      gl.readPixels(2, 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px[0] > 200;
    };

    if (drawAndCheck(gl.LINEAR)) {
      result = { supported: true, linearFilterable: true };
    } else if (drawAndCheck(gl.NEAREST)) {
      result = { supported: true, linearFilterable: false };
    }
  } catch {
    result = { supported: false, linearFilterable: false };
  } finally {
    if (tex) gl.deleteTexture(tex);
    if (prog) gl.deleteProgram(prog);
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  cachedGpuRasterCaps = result;
  return result;
}

// Bounded cache of opened MultiCOGSource handles so slider/colormap drags never re-open COGs
const SOURCE_CACHE_LIMIT = 14;
const multiCogSourceCache = new Map<string, Promise<MultiCOGSource>>();

export function openSceneMultiCogSource(
  scene: StacItem,
  bands: BandKey[]
): Promise<MultiCOGSource> | null {
  if (!getGpuRasterCapabilities().supported) return null;
  const unique = Array.from(new Set(bands)).sort();
  if (unique.length === 0) return null;

  const inputs: Record<string, string> = {};
  for (const bk of unique) {
    const url = getGpuBandUrl(scene, bk);
    if (!url) return null;
    inputs[bk] = url;
  }

  const key = unique.map((bk) => inputs[bk]).join('|');
  const existing = multiCogSourceCache.get(key);
  if (existing) {
    // Refresh LRU position
    multiCogSourceCache.delete(key);
    multiCogSourceCache.set(key, existing);
    return existing;
  }

  const promise = MultiCOGSource.open(inputs, {
    epsgResolver: landsatEpsgResolver,
  }).catch((err) => {
    multiCogSourceCache.delete(key);
    throw err;
  });

  multiCogSourceCache.set(key, promise);
  if (multiCogSourceCache.size > SOURCE_CACHE_LIMIT) {
    const oldestKey = multiCogSourceCache.keys().next().value;
    if (oldestKey) multiCogSourceCache.delete(oldestKey);
  }
  return promise;
}

function blendParametersFor(blendMode?: BlendMode, additiveBlend?: boolean) {
  return additiveBlend || blendMode === 'additive'
    ? {
        blend: true,
        blendColorOperation: 'add',
        blendColorSrcFactor: 'src-alpha',
        blendColorDstFactor: 'one',
        blendAlphaOperation: 'add',
        blendAlphaSrcFactor: 'zero',
        blendAlphaDstFactor: 'one',
      }
    : blendMode === 'screen'
      ? {
          blend: true,
          blendColorOperation: 'add',
          blendColorSrcFactor: 'src-alpha',
          blendColorDstFactor: 'one-minus-src',
          blendAlphaOperation: 'add',
          blendAlphaSrcFactor: 'zero',
          blendAlphaDstFactor: 'one',
        }
      : blendMode === 'multiply'
        ? {
            blend: true,
            blendColorOperation: 'add',
            blendColorSrcFactor: 'dst',
            blendColorDstFactor: 'one-minus-src-alpha',
            blendAlphaOperation: 'add',
            blendAlphaSrcFactor: 'zero',
            blendAlphaDstFactor: 'one',
          }
        : undefined;
}

export function createNightSightCogLayer(params: {
  id: string;
  source: MultiCOGSource;
  composite: { r: string; g?: string; b?: string };
  shaderProps: NightSightShaderProps;
  opacity: number;
  upsampling: UpsamplingMode;
  beforeId?: string;
  additiveBlend?: boolean;
  blendMode?: BlendMode;
  onViewportLoad?: () => void;
}): MultiCOGLayer {
  const renderPipeline: RasterModule[] = [
    {
      module: NightSightShader as unknown as RasterModule['module'],
      props: params.shaderProps,
    },
  ];
  const { linearFilterable } = getGpuRasterCapabilities();
  const isFloatShader = (params.shaderProps.inputScale ?? 65535) < 10;
  const canLinear = linearFilterable && (!isFloatShader || canLinearFilterFloat32());

  const blendParameters = blendParametersFor(params.blendMode, params.additiveBlend);

  // Note: beforeId is consumed by @deck.gl/mapbox MapboxOverlay when interleaved: true
  return new MultiCOGLayer({
    id: params.id,
    source: params.source,
    composite: params.composite,
    renderPipeline,
    resampling: params.upsampling === 'nearest' || !canLinear ? 'nearest' : 'linear',
    opacity: params.opacity,
    maxCacheSize: 64,
    onViewportLoad: params.onViewportLoad,
    ...(blendParameters ? { parameters: blendParameters } : {}),
    ...(params.beforeId ? { beforeId: params.beforeId } : {}),
  } as ConstructorParameters<typeof MultiCOGLayer>[0]);
}

// Interleaved RGB custom COGs (e.g. drone orthomosaics) open as one COGSource
// and draw through deck.gl-geotiff's default pipeline (RGB, YCbCr, masks).
const NATIVE_RGB_CACHE_LIMIT = 6;
const nativeRgbSourceCache = new Map<string, Promise<COGSource>>();

export function openNativeRgbCogSource(scene: StacItem): Promise<COGSource> | null {
  const url = getGpuBandUrl(scene, 'red');
  if (!url) return null;
  const existing = nativeRgbSourceCache.get(url);
  if (existing) {
    nativeRgbSourceCache.delete(url);
    nativeRgbSourceCache.set(url, existing);
    return existing;
  }
  const promise = COGSource.open(url, { epsgResolver: landsatEpsgResolver }).catch((err) => {
    nativeRgbSourceCache.delete(url);
    throw err;
  });
  nativeRgbSourceCache.set(url, promise);
  if (nativeRgbSourceCache.size > NATIVE_RGB_CACHE_LIMIT) {
    const oldestKey = nativeRgbSourceCache.keys().next().value;
    if (oldestKey) nativeRgbSourceCache.delete(oldestKey);
  }
  return promise;
}

export function createNativeRgbCogLayer(params: {
  id: string;
  source: COGSource;
  opacity: number;
  beforeId?: string;
  blendMode?: BlendMode;
  onViewportLoad?: () => void;
}): Layer {
  const blendParameters = blendParametersFor(params.blendMode);
  return new COGLayer({
    id: params.id,
    source: params.source,
    opacity: params.opacity,
    maxCacheSize: 64,
    onViewportLoad: params.onViewportLoad,
    ...(blendParameters ? { parameters: blendParameters } : {}),
    ...(params.beforeId ? { beforeId: params.beforeId } : {}),
  } as ConstructorParameters<typeof COGLayer>[0]) as unknown as Layer;
}

// Single-band COGSource cache for fast native 30m windowed reads (Time Series, Timelapse, 30m AOI Export)
const SINGLE_COG_CACHE_LIMIT = 32;
const singleCogSourceCache = new Map<string, Promise<COGSource>>();

function openBandCogSource(
  scene: StacItem,
  bandKey: BandKey
): Promise<COGSource> | null {
  const url = getBandCogProxyUrl(scene, bandKey);
  if (!url) return null;
  const key = `${scene.id}:${bandKey}`;
  const existing = singleCogSourceCache.get(key);
  if (existing) {
    singleCogSourceCache.delete(key);
    singleCogSourceCache.set(key, existing);
    return existing;
  }
  const promise = COGSource.open(url, {
    epsgResolver: landsatEpsgResolver,
  }).catch((err) => {
    singleCogSourceCache.delete(key);
    throw err;
  });
  singleCogSourceCache.set(key, promise);
  if (singleCogSourceCache.size > SINGLE_COG_CACHE_LIMIT) {
    const oldest = singleCogSourceCache.keys().next().value;
    if (oldest) singleCogSourceCache.delete(oldest);
  }
  return promise;
}

export interface NativeCogWindowResult {
  data: Uint16Array;
  width: number;
  height: number;
  colOff: number;
  rowOff: number;
  fullWidth: number;
  fullHeight: number;
  isNative30m: boolean;
  scaleX: number;
  scaleY: number;
  tieX: number;
  tieY: number;
  epsg: number;
}

/**
 * Streams only the exact COG tiles covering `bbox` via HTTP Range requests using
 * `@developmentseed/geotiff` (the same engine powering `deck.gl-raster`).
 * Uses native IFD-0 (30m) when the cropped window fits within `maxDim`, otherwise
 * automatically selects the finest overview pyramid level that fits.
 */
export async function fetchNativeCogWindow(
  scene: StacItem,
  bandKey: BandKey,
  bbox: [number, number, number, number],
  maxDim = 1024
): Promise<NativeCogWindowResult | null> {
  const sourcePromise = openBandCogSource(scene, bandKey);
  if (!sourcePromise) return null;

  const source = await sourcePromise;
  const gtiff = source.geotiff;
  const extent = getSceneGeoExtent(scene);
  const epsg = extent?.epsg ?? scene.properties['proj:epsg'] ?? 4326;

  // Try native full-resolution IFD-0 first; step down to finest overview if window exceeds maxDim
  const candidates: Array<{
    reader: { width: number; height: number; read: typeof gtiff.read };
    isNative30m: boolean;
  }> = [
    { reader: gtiff, isNative30m: true },
    ...gtiff.overviews.map((ov) => ({ reader: ov, isNative30m: false })),
  ];

  let chosen = candidates[candidates.length - 1];
  let chosenBounds: { minCol: number; maxCol: number; minRow: number; maxRow: number } | null = null;

  for (const cand of candidates) {
    const bounds = aoiBboxToPixelBounds(
      bbox,
      scene,
      cand.reader.width,
      cand.reader.height
    );
    if (!bounds) return null;
    const w = bounds.maxCol - bounds.minCol + 1;
    const h = bounds.maxRow - bounds.minRow + 1;
    if (w <= maxDim && h <= maxDim) {
      chosen = cand;
      chosenBounds = bounds;
      break;
    }
    chosen = cand;
    chosenBounds = bounds;
  }

  if (!chosenBounds) return null;

  const colOff = Math.max(0, chosenBounds.minCol);
  const rowOff = Math.max(0, chosenBounds.minRow);
  const width = Math.min(chosen.reader.width - colOff, chosenBounds.maxCol - colOff + 1);
  const height = Math.min(chosen.reader.height - rowOff, chosenBounds.maxRow - rowOff + 1);
  if (width <= 0 || height <= 0) return null;

  const ras = await chosen.reader.read({
    window: { colOff, rowOff, width, height },
    pool: defaultDecoderPool(),
  });

  const rawData =
    'data' in ras
      ? ras.data
      : 'bands' in ras && Array.isArray((ras as { bands: unknown[] }).bands)
        ? ((ras as { bands: ArrayLike<number>[] }).bands[0] ?? new Uint16Array(0))
        : new Uint16Array(0);
  const uint16 =
    rawData instanceof Uint16Array ? rawData : new Uint16Array(rawData);

  const scaleX = extent ? extent.totalWidthMeters / chosen.reader.width : 30;
  const scaleY = extent ? extent.totalHeightMeters / chosen.reader.height : 30;
  const tieX = extent ? extent.originX + colOff * scaleX : bbox[0];
  const tieY = extent ? extent.originY - rowOff * scaleY : bbox[3];

  return {
    data: uint16,
    width,
    height,
    colOff,
    rowOff,
    fullWidth: chosen.reader.width,
    fullHeight: chosen.reader.height,
    isNative30m: chosen.isNative30m,
    scaleX,
    scaleY,
    tieX,
    tieY,
    epsg,
  };
}

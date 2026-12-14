export type BandKey =
  | 'lwir11'
  | 'lwir12'
  | 'swir22'
  | 'swir16'
  | 'nir08'
  | 'red'
  | 'green'
  | 'blue';

export interface StacAsset {
  title?: string;
  description?: string;
  type?: string;
  roles?: string[];
  href: string;
  alternate?: {
    s3?: {
      href: string;
      'storage:platform'?: string;
      'storage:requester_pays'?: boolean;
    };
  };
}

export type SensorFamily = 'landsat' | 'sentinel2';

export interface LandsatProperties {
  datetime: string;
  'view:sun_azimuth': number;
  'view:sun_elevation': number;
  platform: 'LANDSAT_8' | 'LANDSAT_9' | 'sentinel-2a' | 'sentinel-2b' | string;
  instruments?: string[];
  'view:off_nadir'?: number;
  'eo:cloud_cover'?: number;
  'landsat:cloud_cover_land'?: number;
  'landsat:wrs_type'?: string;
  'landsat:wrs_path'?: string;
  'landsat:wrs_row'?: string;
  'landsat:scene_id'?: string;
  'landsat:collection_category'?: string;
  'landsat:collection_number'?: string;
  'landsat:correction'?: string;
  'proj:epsg': number;
  'proj:shape': [number, number]; // [height, width]
  'proj:transform': [number, number, number, number, number, number]; // [pxSizeX, 0, originX, 0, -pxSizeY, originY]
  created?: string;
  updated?: string;
  sensorFamily?: SensorFamily;
  radiometricUnit?: 'dn' | 'radiance';
  radiometricUnitLabel?: string;
  attribution?: string;
  title?: string;
  region?: string;
  customCog?: boolean;
  customCogDtype?: string;
  customCogScale?: number;
  customCogRange?: [number, number];
  /** One pixel-interleaved file with 3+ samples (e.g. an RGB drone orthomosaic). */
  customCogNativeRgb?: boolean;
}

export interface StacItem {
  id: string;
  type: 'Feature';
  stac_version: string;
  description?: string;
  bbox: [number, number, number, number]; // [west, south, east, north]
  geometry:
    | {
        type: 'Polygon';
        coordinates: number[][][];
      }
    | {
        type: 'MultiPolygon';
        coordinates: number[][][][];
      };
  properties: LandsatProperties;
  assets: Record<string, StacAsset>;
}

export interface StacSearchResponse {
  type: 'FeatureCollection';
  numberMatched?: number;
  numberReturned?: number;
  features: StacItem[];
}

export interface MtlCalibration {
  sceneId: string;
  loadedFromMtl: boolean;
  radianceMult: Record<number, number>;
  radianceAdd: Record<number, number>;
  reflectanceMult: Record<number, number>;
  reflectanceAdd: Record<number, number>;
  k1: Record<10 | 11, number>;
  k2: Record<10 | 11, number>;
}

export type OrbitMode = 'night-only' | 'twilight-and-night' | 'day-only' | 'all';

export type VisualizationPresetId =
  | 'thermal-b10'
  | 'thermal-b11'
  | 'split-window'
  | 'swir-b7-osint'
  | 'swir-fire'
  | 'swir-thermal-fusion'
  | 'true-color'
  | 'custom-math'
  | 's2-night-fusion'
  | 's2-true-color-rgb'
  | 's2-swir-rgb'
  | 's2-swir-flares'
  | 's2-night-lights'
  | 's2-nir-urban';

export function isCustomCogScene(item: StacItem | null | undefined): boolean {
  return Boolean(item?.properties?.customCog);
}

export function isNativeRgbCustomCog(item: StacItem | null | undefined): boolean {
  return Boolean(item?.properties?.customCog && item.properties.customCogNativeRgb);
}

export function isSentinel2Scene(item: StacItem | null | undefined): boolean {
  if (!item) return false;
  if (item.properties?.customCog) return false;
  if (item.properties?.sensorFamily === 'sentinel2') return true;
  const plat = (item.properties?.platform ?? '').toLowerCase();
  return plat.startsWith('sentinel-2') || item.id.startsWith('S2A_') || item.id.startsWith('S2B_');
}

export function isDirectHttpCogScene(item: StacItem | null | undefined): boolean {
  return isSentinel2Scene(item) || isCustomCogScene(item);
}

export function isSentinel2Preset(preset: VisualizationPresetId): boolean {
  return (
    preset === 's2-night-fusion' ||
    preset === 's2-true-color-rgb' ||
    preset === 's2-swir-rgb' ||
    preset === 's2-swir-flares' ||
    preset === 's2-night-lights' ||
    preset === 's2-nir-urban'
  );
}

export type ColormapName =
  | 'inferno'
  | 'ember-glow'
  | 'magma'
  | 'viridis'
  | 'plasma'
  | 'turbo'
  | 'cyan-hot'
  | 'grayscale'
  | 'rdbu';

export type EsriBasemapId = 'dark-osm' | 'world-imagery' | 'terrain';

export type FootprintDisplayMode = 'active-only' | 'all' | 'none';

export type UpsamplingMode = 'bicubic' | 'nearest';

export type BlendMode = 'normal' | 'screen' | 'additive' | 'multiply';

export type JuxtaposeMode =
  | 'esri-day-satellite'
  | 'landsat-day-pass'
  | 'dual-night-spectral'
  | 'cross-sensor-night';

export interface CustomMathConfig {
  mode: 'rgb' | 'index';
  rBand: BandKey;
  gBand: BandKey;
  bBand: BandKey;
  indexA: BandKey;
  indexB: BandKey;
}

export interface ThresholdMaskConfig {
  enabled: boolean;
  minTempC: number;
  highlightColor: string;
}

export interface VisualizationPresetMeta {
  id: VisualizationPresetId;
  label: string;
  shortLabel: string;
  description: string;
  bands: BandKey[];
  isSingleBand: boolean;
  unit: '°C' | 'Δ°C' | 'DN / Index' | 'RGB' | 'W/m²/sr/µm';
  defaultColormap: ColormapName;
  defaultRange: [number, number];
  sensorFamily?: SensorFamily;
}

export interface RasterOverview {
  data: Uint16Array | Float32Array;
  width: number;
  height: number;
  fullWidth: number;
  fullHeight: number;
  ifdIndex: number;
  bandKey: BandKey;
  isFloat32?: boolean;
}

export interface RasterStats {
  min: number;
  max: number;
  mean: number;
  median: number;
  p2: number;
  p5: number;
  p95: number;
  p98: number;
  stdDev: number;
  validCount: number;
  anomalyCount: number;
  totalAreaKm2: number;
  anomalyAreaKm2: number;
  bins: number[];
  binEdges: number[];
  unit: string;
}

export interface RenderedSceneOutput {
  dataUrl: string;
  canvas: HTMLCanvasElement;
  mapDataUrl?: string;
  mapCoordinates?: [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ];
  width: number;
  height: number;
  valuesGrid: Float32Array | null;
  primaryRawDn: Uint16Array | null;
  stats: RasterStats;
  upsampling?: UpsamplingMode;
}

export interface CursorReadout {
  lng: number;
  lat: number;
  easting: number;
  northing: number;
  epsg: number;
  col: number;
  row: number;
  rawDn: number;
  radiance: number | null;
  tempC: number | null;
  tempK: number | null;
  metricValue: number | null;
  metricUnit: string;
}

export interface PinnedMarker {
  id: string;
  lng: number;
  lat: number;
  label: string;
  tempC: number | null;
  tempK: number | null;
  rawDn: number;
  metricValue: number | null;
  metricUnit: string;
}

export type SearchSortBy = 'nearest' | 'newest' | 'oldest' | 'darkest' | 'clearest';

export type CollectionTierFilter = 'all' | 'T1' | 'T2';

export interface SearchFilters {
  orbitMode: OrbitMode;
  maxSunElevation: number;
  maxCloudCover: number;
  startDate: string;
  endDate: string;
  selectedMonths: number[];
  platforms: ('LANDSAT_8' | 'LANDSAT_9' | 'SENTINEL_2A')[];
  collectionCategory: CollectionTierFilter;
  wrsPath: string;
  wrsRow: string;
  sortBy: SearchSortBy;
  limit: number;
}

export type SidebarTabId = 'search' | 'visualize' | 'compare' | 'pins';
export type SearchSubTab = 'search' | 'highlights' | 'cog';
export type CompareMode = 'split' | 'opacity';
export type DateMode = 'SINGLE' | 'MOSAIC';

export interface MapCameraState {
  lat: number;
  lng: number;
  zoom: number;
}

export interface SavedPin {
  id: string;
  title: string;
  dateStr: string;
  scene: StacItem;
  preset: VisualizationPresetId;
  colormap: ColormapName;
  minVal: number;
  maxVal: number;
  gamma: number;
  center: [number, number];
  zoom: number;
  telemetry?: string;
  description: string;
  thumbnailUrl?: string;
}

export interface CompareRenderedTile {
  scene: StacItem;
  rendered: RenderedSceneOutput;
}

export interface DaytimeCompositeInfo {
  tiles: StacItem[];
  singleTileCoveragePct: number;
  compositeCoveragePct: number;
  isComposite: boolean;
  lhsWrs: string;
}

export interface CompareQueueItem {
  id: string;
  title: string;
  subtitle: string;
  kind: 'scene' | 'esri-day';
  scene?: StacItem;
  preset: VisualizationPresetId;
  colormap?: ColormapName;
  minVal?: number;
  maxVal?: number;
  gamma?: number;
  center?: [number, number];
  zoom?: number;
  thumbnailUrl?: string;
}

export type CustomOverlayType = 'wms' | 'wmts';

export interface CustomOverlayLayer {
  id: string;
  name: string;
  type: CustomOverlayType;
  url: string;
  layers?: string;
  version?: '1.3.0' | '1.1.1';
  visible: boolean;
  opacity: number;
  /** Enlarge fixed-pixel WMS point symbols (e.g. NASA FIRMS fires) via 2× tile scaling + crisp overzoom past z11 */
  enlargePoints?: boolean;
}

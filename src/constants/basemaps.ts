import type { EsriBasemapId, VisualizationPresetId, VisualizationPresetMeta, BandKey } from '../types/landsat';

export interface EsriBasemapConfig {
  id: EsriBasemapId;
  name: string;
  shortName: string;
  description: string;
  baseTileUrl: string;
  referenceTileUrl?: string;
  vectorStyleUrl?: string;
  attribution: string;
  maxZoom: number;
}

export const ESRI_BASEMAPS: Record<EsriBasemapId, EsriBasemapConfig> = {
  'dark-osm': {
    id: 'dark-osm',
    name: 'Dark OSM (OpenFreeMap)',
    shortName: 'Dark OSM',
    description:
      'Pitch-black OpenStreetMap vector roads, rivers, and place labels optimised for transparent SWIR fire/strike overlays',
    baseTileUrl: '',
    vectorStyleUrl: 'https://tiles.openfreemap.org/styles/dark',
    attribution: '© OpenStreetMap contributors, OpenFreeMap',
    maxZoom: 19,
  },
  'world-imagery': {
    id: 'world-imagery',
    name: 'Esri World Imagery + Labels',
    shortName: 'World Imagery',
    description: 'High-resolution daytime satellite/aerial basemap with boundary & place reference overlay',
    baseTileUrl:
      'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    referenceTileUrl:
      'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    maxZoom: 18,
  },
  terrain: {
    id: 'terrain',
    name: 'Esri World Topographic',
    shortName: 'Topographic',
    description: 'Elevation relief, contours, volcanoes, and urban footprints for geothermal context',
    baseTileUrl:
      'https://services.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles © Esri — Esri, HERE, Garmin, Intermap, USGS, FAO, NPS',
    maxZoom: 18,
  },
};

export const VISUALIZATION_PRESETS: Record<VisualizationPresetId, VisualizationPresetMeta> = {
  'thermal-b10': {
    id: 'thermal-b10',
    label: 'Thermal B10 (10.9 µm) Brightness Temp',
    shortLabel: 'Thermal B10',
    description: 'Calibrated Top-of-Atmosphere brightness temperature (°C / K) from TIRS Band 10 using MTL.json Planck constants.',
    bands: ['lwir11'],
    isSingleBand: true,
    unit: '°C',
    defaultColormap: 'inferno',
    defaultRange: [-5, 45],
    sensorFamily: 'landsat',
  },
  'thermal-b11': {
    id: 'thermal-b11',
    label: 'Thermal B11 (12.0 µm) Brightness Temp',
    shortLabel: 'Thermal B11',
    description: 'Longwave thermal infrared Band 11 calibrated via Planck inversion; sensitive to water vapour & volcanic SO₂/ash.',
    bands: ['lwir12'],
    isSingleBand: true,
    unit: '°C',
    defaultColormap: 'magma',
    defaultRange: [-5, 45],
    sensorFamily: 'landsat',
  },
  'split-window': {
    id: 'split-window',
    label: 'Split-Window Thermal Diff (B10 − B11)',
    shortLabel: 'B10 − B11 Split',
    description: 'Brightness temperature difference (T₁₀ − T₁₁ in Δ°C). Isolates volcanic ash plumes, clouds, and surface emissivity anomalies.',
    bands: ['lwir11', 'lwir12'],
    isSingleBand: true,
    unit: 'Δ°C',
    defaultColormap: 'rdbu',
    defaultRange: [-3, 6],
    sensorFamily: 'landsat',
  },
  'swir-b7-osint': {
    id: 'swir-b7-osint',
    label: 'SWIR B7 Hotspots (Transparent Overlay)',
    shortLabel: 'SWIR B7 Hotspots',
    description:
      'Band 7 (2.20 µm) high-temperature glow with transparent background so underlying Dark OSM streets, satellite imagery, rivers, and town labels remain crisp underneath.',
    bands: ['swir22'],
    isSingleBand: true,
    unit: 'DN / Index',
    defaultColormap: 'ember-glow',
    defaultRange: [5045, 11500],
    sensorFamily: 'landsat',
  },
  'swir-fire': {
    id: 'swir-fire',
    label: 'SWIR Night Fire & Gas Flare (B7-B6-B5)',
    shortLabel: 'SWIR Fire/Flare',
    description: '30m Shortwave Infrared composite (SWIR-2 / SWIR-1 / NIR). Pitch black everywhere except intense high-temp (>400°C) lava, wildfires, & gas flares.',
    bands: ['swir22', 'swir16', 'nir08'],
    isSingleBand: false,
    unit: 'RGB',
    defaultColormap: 'inferno',
    defaultRange: [5000, 18000],
    sensorFamily: 'landsat',
  },
  'swir-thermal-fusion': {
    id: 'swir-thermal-fusion',
    label: 'SWIR + Thermal Fusion (B7-B6-B10)',
    shortLabel: 'SWIR + Thermal',
    description: 'Fuses 30m SWIR active fire/lava hotspots (Red/Yellow) over ambient TIRS Band 10 nighttime terrain temperature (Blue/Violet).',
    bands: ['swir22', 'swir16', 'lwir11'],
    isSingleBand: false,
    unit: 'RGB',
    defaultColormap: 'turbo',
    defaultRange: [5000, 28000],
    sensorFamily: 'landsat',
  },
  'true-color': {
    id: 'true-color',
    label: 'True Colour Optical (B4-B3-B2)',
    shortLabel: 'True Colour (Day)',
    description: 'Natural optical RGB composite (Red / Green / Blue). Primarily intended for the Daytime side of the Split-Screen Comparison Swipe.',
    bands: ['red', 'green', 'blue'],
    isSingleBand: false,
    unit: 'RGB',
    defaultColormap: 'grayscale',
    defaultRange: [5500, 22000],
    sensorFamily: 'landsat',
  },
  'custom-math': {
    id: 'custom-math',
    label: 'Custom Band Maths / RGB Script',
    shortLabel: 'Custom Script',
    description: 'EO Browser-style custom spectral mixer: assign any Landsat 8/9 OLI/TIRS bands to R/G/B or compute normalised ratios (A−B)/(A+B).',
    bands: ['swir22', 'swir16', 'lwir11'],
    isSingleBand: false,
    unit: 'DN / Index',
    defaultColormap: 'viridis',
    defaultRange: [-0.5, 0.8],
    sensorFamily: 'landsat',
  },
  's2-night-fusion': {
    id: 's2-night-fusion',
    label: 'S2 Night Fusion (10m Lights + 20m SWIR Flares)',
    shortLabel: 'S2 Night Fusion',
    description:
      'Dual-layer Sentinel-2A nocturnal fusion: native 10m visible urban & port lighting (B03) overlaid with transparent 20m SWIR-2 (B12) gas flares & industrial combustion. Calibrated radiance (W/m²/sr/µm).',
    bands: ['green', 'swir22'],
    isSingleBand: false,
    unit: 'W/m²/sr/µm',
    defaultColormap: 'ember-glow',
    defaultRange: [0.068, 0.45],
    sensorFamily: 'sentinel2',
  },
  's2-true-color-rgb': {
    id: 's2-true-color-rgb',
    label: 'S2 Night True Colour RGB (10m B04-B03-B02)',
    shortLabel: 'S2 True Colour RGB',
    description:
      'Native 10m 3-band Sentinel-2A visible nighttime RGB (Red B04 / Green B03 / Blue B02), distinguishing warm sodium-vapour highways from cool white/blue LED ports and fishing vessels.',
    bands: ['red', 'green', 'blue'],
    isSingleBand: false,
    unit: 'RGB',
    defaultColormap: 'grayscale',
    defaultRange: [0.055, 0.45],
    sensorFamily: 'sentinel2',
  },
  's2-swir-rgb': {
    id: 's2-swir-rgb',
    label: 'S2 SWIR Fire & Gas Flare RGB (20m B12-B11-B08)',
    shortLabel: 'S2 SWIR Fire RGB',
    description:
      '3-band false-colour infrared composite (SWIR-2 B12 / SWIR-1 B11 / NIR B08) analogous to Landsat SWIR Fire — separates glowing thermal plumes (red) from superheated gas flare cores (yellow-white).',
    bands: ['swir22', 'swir16', 'nir08'],
    isSingleBand: false,
    unit: 'RGB',
    defaultColormap: 'inferno',
    defaultRange: [0.012, 1.4],
    sensorFamily: 'sentinel2',
  },
  's2-swir-flares': {
    id: 's2-swir-flares',
    label: 'S2 Industrial SWIR Flares (20m B12 Overlay)',
    shortLabel: 'S2 SWIR Flares',
    description:
      'Native 20m Sentinel-2A SWIR-2 (B12, 2.19 µm) transparent hotspot overlay isolating gas flare stacks and extreme industrial combustion (>400°C) directly over Dark OSM or satellite basemaps.',
    bands: ['swir22'],
    isSingleBand: true,
    unit: 'W/m²/sr/µm',
    defaultColormap: 'ember-glow',
    defaultRange: [0.012, 1.2],
    sensorFamily: 'sentinel2',
  },
  's2-night-lights': {
    id: 's2-night-lights',
    label: 'S2 Night Lights Mono (10m B03 High-SNR)',
    shortLabel: 'S2 Night Lights',
    description:
      'Native 10m Sentinel-2A visible nighttime radiance (Band 03, highest nighttime SNR) with customisable colour ramp for urban corridors, ports, and offshore vessels.',
    bands: ['green'],
    isSingleBand: true,
    unit: 'W/m²/sr/µm',
    defaultColormap: 'cyan-hot',
    defaultRange: [0.068, 0.45],
    sensorFamily: 'sentinel2',
  },
  's2-nir-urban': {
    id: 's2-nir-urban',
    label: 'S2 Near-Infrared Night Glow (10m B08)',
    shortLabel: 'S2 NIR Glow',
    description:
      'Native 10m Sentinel-2A Near-Infrared (B08, 842 nm) radiance highlighting incandescent/halogen lighting, industrial heat halos, and gas flare diffraction spikes with low atmospheric scatter.',
    bands: ['nir08'],
    isSingleBand: true,
    unit: 'W/m²/sr/µm',
    defaultColormap: 'magma',
    defaultRange: [0.048, 0.65],
    sensorFamily: 'sentinel2',
  },
};

export const BAND_METADATA: Record<
  BandKey,
  { bandNumber: number; name: string; wavelength: string; gsd: string; stacTitle: string }
> = {
  lwir11: { bandNumber: 10, name: 'B10 (TIRS-1)', wavelength: '10.9 µm', gsd: '100m (30m grid)', stacTitle: 'Thermal IR 1' },
  lwir12: { bandNumber: 11, name: 'B11 (TIRS-2)', wavelength: '12.0 µm', gsd: '100m (30m grid)', stacTitle: 'Thermal IR 2' },
  swir22: { bandNumber: 7, name: 'B7 (SWIR-2)', wavelength: '2.20 µm', gsd: '30m', stacTitle: 'Shortwave IR 2' },
  swir16: { bandNumber: 6, name: 'B6 (SWIR-1)', wavelength: '1.61 µm', gsd: '30m', stacTitle: 'Shortwave IR 1' },
  nir08: { bandNumber: 5, name: 'B5 (NIR)', wavelength: '0.86 µm', gsd: '30m', stacTitle: 'Near Infrared' },
  red: { bandNumber: 4, name: 'B4 (Red)', wavelength: '0.65 µm', gsd: '30m', stacTitle: 'Visible Red' },
  green: { bandNumber: 3, name: 'B3 (Green)', wavelength: '0.56 µm', gsd: '30m', stacTitle: 'Visible Green' },
  blue: { bandNumber: 2, name: 'B2 (Blue)', wavelength: '0.48 µm', gsd: '30m', stacTitle: 'Visible Blue' },
};

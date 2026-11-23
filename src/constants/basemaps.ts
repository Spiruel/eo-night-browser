import type { EsriBasemapId, VisualizationPresetId, VisualizationPresetMeta, BandKey } from '../types/landsat';

export interface EsriBasemapConfig {
  id: EsriBasemapId;
  name: string;
  shortName: string;
  description: string;
  baseTileUrl: string;
  referenceTileUrl?: string;
  attribution: string;
  maxZoom: number;
}

export const ESRI_BASEMAPS: Record<EsriBasemapId, EsriBasemapConfig> = {
  'dark-gray': {
    id: 'dark-gray',
    name: 'Esri Dark Gray Canvas',
    shortName: 'Dark Gray',
    description: 'High-contrast dark vector-style raster canvas optimized for nighttime thermal glow',
    baseTileUrl:
      'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    referenceTileUrl:
      'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles © Esri — Esri, HERE, Garmin, FAO, NOAA, USGS',
    maxZoom: 16,
  },
  'dark-osm': {
    id: 'dark-osm',
    name: 'Dark OSM (CARTO Dark Matter)',
    shortName: 'Dark OSM',
    description:
      'Pitch-black OpenStreetMap roads, rivers, and place labels optimized for transparent SWIR fire/strike overlays',
    baseTileUrl: 'https://a.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}@2x.png',
    referenceTileUrl: 'https://a.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}@2x.png',
    attribution: '© OpenStreetMap contributors © CARTO',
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
  ocean: {
    id: 'ocean',
    name: 'Esri Ocean Basemap',
    shortName: 'Ocean',
    description: 'Bathymetric and coastal context for sea surface plumes and offshore oil/gas flares',
    baseTileUrl:
      'https://services.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}',
    referenceTileUrl:
      'https://services.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles © Esri — Sources: GEBCO, NOAA, CHS, OSU, UNH, CSUMB, National Geographic',
    maxZoom: 16,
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
  },
  'thermal-b11': {
    id: 'thermal-b11',
    label: 'Thermal B11 (12.0 µm) Brightness Temp',
    shortLabel: 'Thermal B11',
    description: 'Longwave thermal infrared Band 11 calibrated via Planck inversion; sensitive to water vapor & volcanic SO₂/ash.',
    bands: ['lwir12'],
    isSingleBand: true,
    unit: '°C',
    defaultColormap: 'magma',
    defaultRange: [-5, 45],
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
  },
  'swir-b7-osint': {
    id: 'swir-b7-osint',
    label: 'SWIR B7 Hotspots (Transparent OSM Overlay)',
    shortLabel: 'SWIR B7 Hotspots',
    description:
      'Band 7 (2.20 µm) high-temperature glow with transparent background so Dark OSM streets, rivers, and town boundaries remain crisp underneath.',
    bands: ['swir22'],
    isSingleBand: true,
    unit: 'DN / Index',
    defaultColormap: 'ember-glow',
    defaultRange: [5045, 11500],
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
  },
  'true-color': {
    id: 'true-color',
    label: 'True Color Optical (B4-B3-B2)',
    shortLabel: 'True Color (Day)',
    description: 'Natural optical RGB composite (Red / Green / Blue). Primarily intended for the Daytime side of the Split-Screen Comparison Swipe.',
    bands: ['red', 'green', 'blue'],
    isSingleBand: false,
    unit: 'RGB',
    defaultColormap: 'grayscale',
    defaultRange: [5500, 22000],
  },
  'custom-math': {
    id: 'custom-math',
    label: 'Custom Band Math / RGB Script',
    shortLabel: 'Custom Script',
    description: 'EO Browser-style custom spectral mixer: assign any Landsat 8/9 OLI/TIRS bands to R/G/B or compute normalized ratios (A−B)/(A+B).',
    bands: ['swir22', 'swir16', 'lwir11'],
    isSingleBand: false,
    unit: 'DN / Index',
    defaultColormap: 'viridis',
    defaultRange: [-0.5, 0.8],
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

import type {
  BlendMode,
  ColormapName,
  CompareMode,
  EsriBasemapId,
  FootprintDisplayMode,
  JuxtaposeMode,
  VisualizationPresetId,
} from '../types/landsat';

export type ThemeId =
  | 'all-nighttime'
  | 'sentinel2-nighttime'
  | 'wildfires'
  | 'conflict'
  | 'volcanic'
  | 'polar'
  | 'urban'
  | 'industrial';

export interface NighttimeTheme {
  id: ThemeId;
  name: string;
  shortLabel: string;
  description: string;
}

export interface HighlightPin {
  id: string;
  themeId: Exclude<ThemeId, 'all-nighttime'>;
  title: string;
  subtitle: string;
  dateStr: string;
  sceneId: string;
  orbitMode: 'night' | 'day';
  preset: VisualizationPresetId;
  colormap?: ColormapName;
  basemap?: EsriBasemapId;
  opacity?: number;
  footprintMode?: FootprintDisplayMode;
  showLabelsOverlay?: boolean;
  compareEnabled?: boolean;
  compareMode?: CompareMode;
  juxtaposeMode?: JuxtaposeMode;
  comparePreset?: VisualizationPresetId;
  swipePct?: number;
  center: [number, number];
  zoom: number;
  bbox: [number, number, number, number];
  aoiBbox?: [number, number, number, number];
  /** Fixed display range for the highlight's preset, instead of the auto-stretch. */
  displayRange?: [number, number];
  gamma?: number;
  blendMode?: BlendMode;
  thumbnailUrl?: string;
  comparePartnerSceneId?: string;
  comparePartnerPreset?: VisualizationPresetId;
  sensorFamily?: 'landsat' | 'sentinel2';
  compareSensorFamily?: 'landsat' | 'sentinel2';
  telemetry: string;
  description: string;
}

export const NIGHTTIME_THEMES: NighttimeTheme[] = [
  {
    id: 'all-nighttime',
    name: 'All Nighttime Highlights (Landsat + Sentinel-2A)',
    shortLabel: 'All Nighttime',
    description:
      'All verified nocturnal highlights across NASA/USGS Landsat 8/9 (30 m / 100 m TIRS) and ESA Sentinel-2A Dec 2025 nighttime campaign (10–20 m).',
  },
  {
    id: 'sentinel2-nighttime',
    name: 'Sentinel-2A Nighttime (10 m · ESA Dec 2025)',
    shortLabel: 'Sentinel-2A (10m)',
    description:
      'Experimental ESA Sentinel-2A Dec 2025 nighttime orthorectified COGs (10 m visible / 20 m SWIR radiance — no thermal bands), including direct Landsat vs Sentinel-2A split-screen comparisons.',
  },
  {
    id: 'wildfires',
    name: 'Wildfires & Thermal Hotspots (Bordeaux ’26)',
    shortLabel: 'Wildfires',
    description:
      'Nocturnal SWIR & TIRS wildfire capture of the 2026 Bordeaux / Médoc peak firestorm.',
  },
  {
    id: 'conflict',
    name: 'Ukraine Conflict & Infrastructure (2022–2023)',
    shortLabel: 'Ukraine Conflict',
    description:
      'Verified nocturnal SWIR & TIRS signatures across the Nova Kakhovka strike, Black Sea Boyko Towers gas platforms, Donetsk frontline fires, and Zaporizhzhia NPP / Kakhovka Reservoir.',
  },
  {
    id: 'volcanic',
    name: 'Volcanic Lava & Fissure Activity',
    shortLabel: 'Volcanic',
    description:
      'Nocturnal SWIR & TIRS signatures from active calderas, summit vents, and cooling basalt flows.',
  },
  {
    id: 'polar',
    name: 'Polar Night & Sea Ice (LEAP)',
    shortLabel: 'Polar Night',
    description:
      'Landsat Extended Acquisitions of the Poles (LEAP) thermal observations of glacial ice shelves, rifts, and sea-ice leads during polar winter.',
  },
  {
    id: 'urban',
    name: 'Urban Heat Islands & Corridors',
    shortLabel: 'Urban Heat',
    description:
      'Nighttime land surface brightness temperature gradients over metropolitan basins and arterial concrete.',
  },
  {
    id: 'industrial',
    name: 'Gas Flares & Coastal Energy',
    shortLabel: 'Industrial',
    description:
      'Point-source gas flaring and coastal industrial thermal plumes against cool nighttime backgrounds.',
  },
];

export const HIGHLIGHT_PINS: HighlightPin[] = [
  {
    id: 'bordeaux-peak-2026-07-24',
    themeId: 'wildfires',
    title: 'Bordeaux Wildfire — Peak Firestorm',
    subtitle: 'Gironde / Médoc, France',
    dateStr: '2026-07-24',
    sceneId: 'LC09_L1GT_061215_20260724_20260724_02_T2',
    orbitMode: 'night',
    preset: 'swir-thermal-fusion',
    colormap: 'inferno',
    basemap: 'world-imagery',
    opacity: 0.9,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: true,
    compareMode: 'split',
    juxtaposeMode: 'esri-day-satellite',
    swipePct: 62,
    center: [-1.01, 44.87],
    zoom: 10.4,
    bbox: [-1.22, 44.74, -0.82, 45.02],
    thumbnailUrl: './highlight-thumbs/bordeaux-peak-2026-07-24.jpg',
    comparePartnerSceneId: 'LC09_L1TP_200029_20260807_20260807_02_T1',
    comparePartnerPreset: 'true-color',
    telemetry:
      'Peak B10: 103.5 °C (376.6 K), SWIR B7: 65,535 DN (Saturated), 6,853 px >6,000 DN',
    description:
      'Landsat 9 ascending nighttime pass capturing the active nocturnal firefront near Le Porge and Salaunes in the Landes de Gascogne forest, with saturated 2.2 µm SWIR cores and >100 °C brightness temperatures.',
  },
  {
    id: 'ukraine-chernihiv-2022',
    themeId: 'conflict',
    title: 'Chernihiv Siege — Nocturnal SWIR B7 Hotspots',
    subtitle: 'Chernihiv Oblast, Ukraine',
    dateStr: '2022-03-14',
    sceneId: 'LC08_L1GT_038220_20220314_20220321_02_T2',
    orbitMode: 'night',
    preset: 'swir-b7-osint',
    colormap: 'ember-glow',
    basemap: 'dark-osm',
    opacity: 0.96,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [31.30, 51.45],
    zoom: 10.6,
    bbox: [30.12, 50.62, 33.49, 52.76],
    thumbnailUrl: './highlight-thumbs/ukraine-chernihiv-2022.jpg',
    telemetry:
      'SWIR B7 max: 16,095 DN, 408 hot px >5,060 DN, 36 intense cores >8,000 DN',
    description:
      'Landsat 8 ascending nighttime pass (19:23 UTC / 21:23 local, sun −30.6°) over besieged Chernihiv and surrounding Desna River valleys, isolating glowing crimson-to-white SWIR Band 7 combat/fire hotspots directly atop Dark OSM roads and waterways.',
  },
  {
    id: 'ukraine-nova-kakhovka-2022',
    themeId: 'conflict',
    title: 'Nova Kakhovka — Nocturnal Depot Strike & Fires',
    subtitle: 'Kherson Oblast, Ukraine',
    dateStr: '2022-07-11',
    sceneId: 'LC08_L1GT_039216_20220711_20220722_02_T2',
    orbitMode: 'night',
    preset: 'swir-b7-osint',
    colormap: 'ember-glow',
    basemap: 'dark-osm',
    opacity: 0.96,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [33.378, 46.761],
    zoom: 10.5,
    bbox: [31.06, 44.96, 34.03, 47.09],
    thumbnailUrl: './highlight-thumbs/ukraine-nova-kakhovka-2022.jpg',
    telemetry:
      'Peak B10: 43.3 °C (35,896 DN), SWIR B7: 34,420 DN, 34 fire px >6,500 DN',
    description:
      'Landsat 8 ascending nighttime pass (19:28 UTC / 22:28 local, sun −14.2°) capturing intense 2.2 µm SWIR and 10.9 µm thermal anomalies at Nova Kakhovka [33.378, 46.761] and surrounding Kherson frontline positions.',
  },
  {
    id: 'ukraine-boyko-towers-2022',
    themeId: 'conflict',
    title: 'Black Sea “Boyko Towers” — Offshore Gas Platforms',
    subtitle: 'Northwestern Black Sea',
    dateStr: '2022-07-02',
    sceneId: 'LC08_L1GT_040216_20220702_20220707_02_T2',
    orbitMode: 'night',
    preset: 'thermal-b10',
    colormap: 'ember-glow',
    basemap: 'dark-osm',
    opacity: 0.96,
    displayRange: [19.5, 22],
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [30.927, 45.375],
    zoom: 10.5,
    bbox: [29.5, 44.97, 32.47, 47.09],
    thumbnailUrl: './highlight-thumbs/ukraine-boyko-towers-2022.jpg',
    telemetry:
      'B10: 25.8 °C at [30.927, 45.375] vs ~21 °C open Black Sea, SWIR B7: 10,553 DN',
    description:
      'Landsat 8 nighttime pass over the Chornomornaftohaz offshore drilling platforms (“Boyko Towers”) east of Snake Island, resolving persistent nocturnal gas well fire signatures against cold open-sea waters.',
  },
  {
    id: 'ukraine-donetsk-frontline-2023',
    themeId: 'conflict',
    title: 'Southern Donetsk Corridor — Nocturnal Frontline Fires',
    subtitle: 'Donetsk / Volnovakha Sector, Ukraine',
    dateStr: '2023-08-26',
    sceneId: 'LC08_L1GT_036217_20230826_20230905_02_T2',
    orbitMode: 'night',
    preset: 'swir-b7-osint',
    colormap: 'ember-glow',
    basemap: 'dark-osm',
    opacity: 0.96,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [37.8685, 47.3237],
    zoom: 10.4,
    bbox: [35.1, 46.38, 38.16, 48.51],
    thumbnailUrl: './highlight-thumbs/ukraine-donetsk-frontline-2023.jpg',
    telemetry:
      'Peak B10: 50.6 °C (39,553 DN), SWIR B7: 32,705 DN, 45 hot px >6,500 DN',
    description:
      'Landsat 8 nighttime pass (sun −23.8°) capturing intense high-temperature SWIR combustion clusters and >50 °C brightness temperature anomalies across the southern Donetsk frontline and industrial corridor.',
  },
  {
    id: 'ukraine-zaporizhzhia-kakhovka-2023',
    themeId: 'conflict',
    title: 'Zaporizhzhia NPP & Drained Kakhovka Reservoir',
    subtitle: 'Enerhodar / Nikopol, Ukraine',
    dateStr: '2023-08-17',
    sceneId: 'LC08_L1GT_037217_20230817_20230825_02_T2',
    orbitMode: 'night',
    preset: 'thermal-b10',
    colormap: 'ember-glow',
    basemap: 'dark-osm',
    opacity: 0.85,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: true,
    compareMode: 'split',
    juxtaposeMode: 'esri-day-satellite',
    swipePct: 55,
    center: [34.585, 47.512],
    zoom: 10.3,
    bbox: [33.56, 46.38, 36.62, 48.51],
    thumbnailUrl: './highlight-thumbs/ukraine-zaporizhzhia-kakhovka-2023.jpg',
    telemetry:
      'ZNPP Cooling Pond Thermal Isolation, Scene max B10: 31.8 °C, SWIR B7: 18,406 DN',
    description:
      'Nighttime TIRS Band 10 observation two months after the June 2023 Kakhovka Dam breach, contrasting the thermally warm isolated Zaporizhzhia Nuclear Power Plant cooling pond at Enerhodar against the rapidly cooling exposed reservoir bed.',
  },
  {
    id: 'mauna-loa-2022-lava-river',
    themeId: 'volcanic',
    title: 'Mauna Loa Eruption — 11.3-Mile River of Lava',
    subtitle: 'Hawaiʻi Island, USA',
    dateStr: '2022-12-04',
    sceneId: 'LC09_L1GT_166197_20221204_20230318_02_T2',
    orbitMode: 'night',
    preset: 'swir-thermal-fusion',
    colormap: 'inferno',
    basemap: 'world-imagery',
    opacity: 0.92,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: true,
    compareMode: 'split',
    juxtaposeMode: 'esri-day-satellite',
    swipePct: 60,
    center: [-155.50, 19.58],
    zoom: 10.6,
    bbox: [-155.72, 19.42, -155.30, 19.74],
    thumbnailUrl: './highlight-thumbs/mauna-loa-2022-lava-river.jpg',
    telemetry:
      'L9 Nighttime Special Acquisition (WRS 166/197), Sun −64.4°, 11.3-mile Northeast Rift Zone lava river & ash plume',
    description:
      'Featured USGS/NASA Landsat 9 nighttime special request from December 4, 2022 capturing Mauna Loa’s 11.3-mile-long incandescent lava flow streaming down the Northeast Rift Zone toward Saddle Road, illuminating a plume of volcanic ash.',
  },
  {
    id: 'antarctic-peninsula-polar-night-2023',
    themeId: 'polar',
    title: 'Antarctic Peninsula — Polar Night Sea Ice (LEAP)',
    subtitle: 'Larsen Ice Shelf / Weddell Sea, Antarctica',
    dateStr: '2023-07-22',
    sceneId: 'LC08_L1GT_216106_20230722_20230803_02_T2',
    orbitMode: 'night',
    preset: 'thermal-b10',
    colormap: 'inferno',
    basemap: 'world-imagery',
    opacity: 0.9,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [-60.15, -65.58],
    zoom: 7.7,
    bbox: [-62.56, -66.71, -57.14, -64.46],
    thumbnailUrl: './highlight-thumbs/antarctic-peninsula-polar-night-2023.jpg',
    telemetry:
      'L8 TIRS LEAP Austral Winter Pass (WRS 216/106, EPSG:3031), Sun −2.9°, Warm Sea-Ice Leads vs. Cold Ice Shelves',
    description:
      'Featured NASA Earth Observatory “Scenes from the Polar Night” Landsat 8 TIRS acquisition under the LEAP (Landsat Extended Acquisitions of the Poles) programme, resolving warm open-water sea-ice leads and polynyas against freezing glacial ice shelves during austral winter.',
  },
  {
    id: 'mount-etna',
    themeId: 'volcanic',
    title: 'Mount Etna Nocturnal Glow',
    subtitle: 'Sicily, Italy',
    dateStr: '2026-11-14',
    sceneId: 'LC09_L1GT_052210_20261114_20261114_02_T2',
    orbitMode: 'night',
    preset: 'swir-thermal-fusion',
    colormap: 'inferno',
    basemap: 'world-imagery',
    opacity: 0.88,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: true,
    compareMode: 'split',
    juxtaposeMode: 'esri-day-satellite',
    swipePct: 58,
    center: [14.99, 37.75],
    zoom: 9.4,
    bbox: [14.8, 37.6, 15.1, 37.9],
    thumbnailUrl: './highlight-thumbs/mount-etna.jpg',
    telemetry:
      'L9 Nighttime Ascending, Summit Crater SWIR + B10 Fusion',
    description:
      'Combined SWIR radiant heat and TIRS 10.9 µm thermal pass over Mount Etna and surrounding eastern Sicilian coastal towns.',
  },
  {
    id: 'reykjanes-grindavik',
    themeId: 'volcanic',
    title: 'Reykjanes Peninsula & Grindavík',
    subtitle: 'Suðurnes, Iceland',
    dateStr: '2026-11-14',
    sceneId: 'LC09_L1GT_068229_20261114_20261114_02_T2',
    orbitMode: 'night',
    preset: 'thermal-b10',
    colormap: 'inferno',
    basemap: 'world-imagery',
    opacity: 0.88,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [-22.43, 63.88],
    zoom: 9.3,
    bbox: [-22.6, 63.8, -22.2, 64.0],
    thumbnailUrl: './highlight-thumbs/reykjanes-grindavik.jpg',
    telemetry:
      'L9 Nighttime Ascending, Lava Field Cooling & Geothermal Contrast',
    description:
      'High-latitude nighttime thermal scene capturing cooling basalt lava flows and geothermal stations against sub-freezing volcanic terrain.',
  },
  {
    id: 'las-vegas-valley',
    themeId: 'urban',
    title: 'Las Vegas Valley Heat Island',
    subtitle: 'Nevada, USA',
    dateStr: '2021-10-11',
    sceneId: 'LC08_L1GT_137209_20211011_20211018_02_T2',
    orbitMode: 'night',
    preset: 'thermal-b10',
    colormap: 'plasma',
    basemap: 'world-imagery',
    opacity: 0.82,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: true,
    compareMode: 'split',
    juxtaposeMode: 'esri-day-satellite',
    swipePct: 55,
    center: [-115.15, 36.17],
    zoom: 9.6,
    bbox: [-115.35, 35.95, -114.95, 36.35],
    thumbnailUrl: './highlight-thumbs/las-vegas-valley.jpg',
    telemetry:
      'L8 Nighttime Ascending (WRS 137/209), Desert Basin vs. Built-Up Concrete Contrast',
    description:
      'Stark nocturnal surface urban heat island over the Las Vegas metropolitan basin bounded by cool arid Mojave desert ranges.',
  },
  {
    id: 'sabine-pass-lng',
    themeId: 'industrial',
    title: 'Sabine Pass LNG Terminal & Flares',
    subtitle: 'Cameron Parish, Louisiana, USA',
    dateStr: '2026-10-14',
    sceneId: 'LC08_L1GT_124205_20261014_20261020_02_T2',
    orbitMode: 'night',
    preset: 'swir-b7-osint',
    colormap: 'ember-glow',
    basemap: 'world-imagery',
    opacity: 0.96,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: true,
    compareMode: 'split',
    juxtaposeMode: 'esri-day-satellite',
    swipePct: 54,
    center: [-93.876, 29.756],
    zoom: 12.2,
    bbox: [-94.08, 29.60, -93.68, 29.92],
    thumbnailUrl: './highlight-thumbs/sabine-pass-lng.jpg',
    telemetry:
      'L8 Nighttime Ascending (WRS 124/205), SWIR B7: 7,005 DN (10 flare px >6,000 DN), Clear Gulf B10: 20.2–21.3 °C',
    description:
      'Cloud-free Landsat 8 ascending nighttime pass (04:08 UTC / 23:08 local, sun −55.5°) over Cheniere’s Sabine Pass LNG liquefaction and export terminal on the Louisiana–Texas border, isolating glowing 2.2 µm SWIR Band 7 flare stacks as a transparent overlay directly atop satellite imagery.',
  },
  {
    id: 'ras-laffan-lng',
    themeId: 'industrial',
    title: 'Ras Laffan LNG Flares',
    subtitle: 'Ras Laffan Industrial City, Qatar',
    dateStr: '2026-11-03',
    sceneId: 'LC08_L1GT_031202_20261103_20261116_02_T2',
    orbitMode: 'night',
    preset: 'swir-thermal-fusion',
    colormap: 'inferno',
    basemap: 'world-imagery',
    opacity: 0.9,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: true,
    compareMode: 'split',
    juxtaposeMode: 'esri-day-satellite',
    swipePct: 54,
    center: [51.657, 25.901],
    zoom: 11,
    bbox: [51.45, 25.75, 51.85, 26.05],
    thumbnailUrl: './highlight-thumbs/ras-laffan-lng.jpg',
    telemetry:
      'SWIR B7 max: 65,535 DN (saturated), 1,586 flare px >6,000 DN, B10: 21.5–27.6 °C (peak 43.0 °C)',
    description:
      'Landsat 8 ascending nighttime pass (18:32 UTC / 21:32 local, sun −62.8°) over Ras Laffan Industrial City, Qatar’s LNG export hub on the Gulf coast, resolving saturated 2.2 µm SWIR flare stacks at [51.550, 25.904] with Band 10 brightness temperatures up to 43 °C.',
  },
  {
    id: 'basra-oil-flares',
    themeId: 'industrial',
    title: 'Basra Oil & Gas Flares',
    subtitle: 'Southern Iraq',
    dateStr: '2026-11-02',
    sceneId: 'LC09_L1GT_032205_20261102_20261102_02_T2',
    orbitMode: 'night',
    preset: 'swir-thermal-fusion',
    colormap: 'inferno',
    basemap: 'world-imagery',
    opacity: 0.92,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [47.55, 30.4],
    zoom: 9.2,
    bbox: [47.2, 30.1, 47.9, 30.7],
    thumbnailUrl: './highlight-thumbs/basra-oil-flares.jpg',
    telemetry: 'L9 Nighttime Ascending, Extreme SWIR Flare Clusters',
    description:
      'Intense point-source gas flaring signatures across Rumaila and Zubair oilfields resolved simultaneously in SWIR 2.2 µm and Thermal B10.',
  },
  {
    id: 'ras-laffan-l8-vs-s2',
    themeId: 'sentinel2-nighttime',
    title: 'Ras Laffan LNG — Landsat 8 vs Sentinel-2A',
    subtitle: 'Cross-Sensor Nighttime Comparison · Qatar',
    dateStr: '2025-12-12',
    sceneId: 'LC08_L1GT_031202_20261103_20261116_02_T2',
    sensorFamily: 'landsat',
    compareSensorFamily: 'sentinel2',
    orbitMode: 'night',
    preset: 'swir-thermal-fusion',
    colormap: 'inferno',
    basemap: 'dark-osm',
    opacity: 0.94,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: true,
    compareMode: 'split',
    juxtaposeMode: 'cross-sensor-night',
    comparePartnerSceneId: 'S2A_OPER_PRD_R056_V20251212T185145_20251212T185211',
    comparePartnerPreset: 's2-swir-rgb',
    swipePct: 50,
    center: [51.555, 25.905],
    zoom: 12.0,
    bbox: [51.40, 25.78, 51.72, 26.02],
    thumbnailUrl: './highlight-thumbs/ras-laffan-lng.jpg',
    telemetry:
      'LEFT: Landsat 8 (30 m SWIR + 100 m TIRS) · RIGHT: ESA Sentinel-2A (10 m Lights + 20 m SWIR)',
    description:
      'Direct split-screen juxtaposition of Ras Laffan Industrial City LNG liquefaction facilities: swipe between NASA/USGS Landsat 8 (30 m SWIR flares + 100 m thermal plume) and ESA Sentinel-2A (10 m visible industrial lighting + 20 m SWIR flare stacks). Contains modified Copernicus Sentinel data 2025.',
  },
  {
    id: 'basra-l9-vs-s2',
    themeId: 'sentinel2-nighttime',
    title: 'Basra & Rumaila Flares — Landsat 9 vs Sentinel-2A',
    subtitle: 'Cross-Sensor Nighttime Comparison · Southern Iraq',
    dateStr: '2025-12-12',
    sceneId: 'LC09_L1GT_032205_20261102_20261102_02_T2',
    sensorFamily: 'landsat',
    compareSensorFamily: 'sentinel2',
    orbitMode: 'night',
    preset: 'swir-thermal-fusion',
    colormap: 'turbo',
    basemap: 'dark-osm',
    opacity: 0.94,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: true,
    compareMode: 'split',
    juxtaposeMode: 'cross-sensor-night',
    comparePartnerSceneId: 'S2A_OPER_PRD_R056_V20251212T185317_20251212T185339',
    comparePartnerPreset: 's2-swir-rgb',
    swipePct: 50,
    center: [48.75046, 30.63596],
    zoom: 7.36,
    bbox: [47.20, 29.80, 50.30, 31.50],
    thumbnailUrl: './highlight-thumbs/basra-oil-flares.jpg',
    telemetry:
      'LEFT: Landsat 9 (30 m SWIR + 100 m TIRS) · RIGHT: ESA Sentinel-2A (20 m SWIR max 23.7 W/m²/sr/µm)',
    description:
      'Juxtaposes Landsat 9 nocturnal SWIR/TIRS observations of the Rumaila and Zubair oilfield flare clusters against ESA Sentinel-2A 10–20 m nighttime radiance. Contains modified Copernicus Sentinel data 2025.',
  },
  {
    id: 's2-ras-laffan-doha',
    themeId: 'sentinel2-nighttime',
    title: 'Ras Laffan LNG, Doha & Bahrain (Sentinel-2A)',
    subtitle: 'ESA Sentinel-2A · 20 m SWIR Flares Overlay',
    dateStr: '2025-12-12',
    sceneId: 'S2A_OPER_PRD_R056_V20251212T185145_20251212T185211',
    sensorFamily: 'sentinel2',
    orbitMode: 'night',
    preset: 's2-swir-flares',
    colormap: 'ember-glow',
    basemap: 'world-imagery',
    opacity: 0.96,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [51.54632, 25.92148],
    zoom: 11.13,
    bbox: [51.35, 25.78, 51.74, 26.06],
    thumbnailUrl: './highlight-thumbs/s2-ras-laffan-doha.jpg',
    telemetry:
      'ESA S2A Nighttime Campaign (10 m B02–B04 / 20 m B11–B12, Radiance W/m²/sr/µm)',
    description:
      'Sentinel-2A nighttime pass resolving Ras Laffan LNG flare stacks, Doha metropolitan avenues, Bahrain island lighting, and offshore Persian Gulf rigs at 10–20 m resolution. Contains modified Copernicus Sentinel data 2025.',
  },
  {
    id: 's2-iraq-kuwait-flares',
    themeId: 'sentinel2-nighttime',
    title: 'Iraq, Kuwait & Iran Gas Flares (Sentinel-2A)',
    subtitle: 'ESA Sentinel-2A · 20 m SWIR Flares Overlay',
    dateStr: '2025-12-12',
    sceneId: 'S2A_OPER_PRD_R056_V20251212T185317_20251212T185339',
    sensorFamily: 'sentinel2',
    orbitMode: 'night',
    preset: 's2-swir-flares',
    colormap: 'ember-glow',
    basemap: 'world-imagery',
    opacity: 0.96,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [48.88, 31.22],
    zoom: 10.0,
    bbox: [48.35, 30.85, 49.45, 31.65],
    thumbnailUrl: './highlight-thumbs/s2-iraq-kuwait-flares.jpg',
    telemetry:
      'ESA S2A · B11 max 23.75 W/m²/sr/µm, B12 max 16.31 W/m²/sr/µm (20 m SWIR)',
    description:
      'Dense oil & gas flaring fields across Rumaila, Zubair, and southern Iraq captured in calibrated 20 m SWIR over daytime satellite context. Contains modified Copernicus Sentinel data 2025.',
  },
  {
    id: 's2-nasiriyah-iraq-flares',
    themeId: 'sentinel2-nighttime',
    title: 'Nasiriyah & West Qurna Flares (Sentinel-2A)',
    subtitle: 'ESA Sentinel-2A · 20 m SWIR Flares Overlay',
    dateStr: '2025-12-05',
    sceneId: 'S2A_OPER_PRD_R099_V20251205T190314_20251205T190340',
    sensorFamily: 'sentinel2',
    orbitMode: 'night',
    preset: 's2-swir-flares',
    colormap: 'ember-glow',
    basemap: 'world-imagery',
    opacity: 0.96,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [47.2827, 31.036],
    zoom: 11.2,
    bbox: [47.0, 30.8, 47.6, 31.3],
    thumbnailUrl: './highlight-thumbs/s2-nasiriyah-iraq-flares.jpg',
    telemetry:
      'ESA S2A · B12 max 9.47 W/m²/sr/µm (20 m SWIR Oilfield Flare Chain)',
    description:
      'Blazing chain of oil & gas flare stacks across West Qurna and the Nasiriyah corridor in southern Iraq resolved at 20 m SWIR resolution. Contains modified Copernicus Sentinel data 2025.',
  },
  {
    id: 's2-jeju-fishing-fleet',
    themeId: 'sentinel2-nighttime',
    title: 'Jeju Island Squid-Fishing Fleet (Sentinel-2A)',
    subtitle: 'ESA Sentinel-2A · 10 m True Colour RGB',
    dateStr: '2025-12-09',
    sceneId: 'S2A_OPER_PRD_R010_V20251209T134156_20251209T134211',
    sensorFamily: 'sentinel2',
    orbitMode: 'night',
    preset: 's2-true-color-rgb',
    gamma: 0.4,
    blendMode: 'screen',
    basemap: 'dark-osm',
    opacity: 0.96,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [126.52, 33.48],
    zoom: 9.8,
    bbox: [125.6, 33.0, 127.4, 34.0],
    thumbnailUrl: './highlight-thumbs/s2-jeju-fishing-fleet.jpg',
    telemetry:
      'ESA S2A · 10 m RGB Nighttime Radiance (B04/B03/B02)',
    description:
      'Coastal settlements on Jeju Island surrounded by hundreds of high-intensity offshore squid-fishing vessels resolved as pinpoint 10 m lights. Contains modified Copernicus Sentinel data 2025.',
  },
  {
    id: 's2-jeddah-mecca',
    themeId: 'sentinel2-nighttime',
    title: 'Mecca Grand Mosque & Jeddah (Sentinel-2A)',
    subtitle: 'ESA Sentinel-2A · 10 m True Colour RGB',
    dateStr: '2025-12-07',
    sceneId: 'S2A_OPER_PRD_R128_V20251207T194101_20251207T194112',
    sensorFamily: 'sentinel2',
    orbitMode: 'night',
    preset: 's2-true-color-rgb',
    gamma: 0.4,
    blendMode: 'screen',
    basemap: 'world-imagery',
    opacity: 0.96,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [39.8262, 21.4225],
    zoom: 12.8,
    bbox: [39.72, 21.35, 39.94, 21.5],
    thumbnailUrl: './highlight-thumbs/s2-jeddah-mecca.jpg',
    telemetry:
      'ESA S2A · 10 m RGB Nighttime Radiance (Clear Dec 7 Pass · Masjid al-Haram)',
    description:
      'Clear Dec 7 Sentinel-2A pass resolving the intensely illuminated ring of Masjid al-Haram (Grand Mosque of Mecca) and surrounding avenues at 10 m resolution. Contains modified Copernicus Sentinel data 2025.',
  },
];

import type {
  ColormapName,
  CompareMode,
  EsriBasemapId,
  FootprintDisplayMode,
  JuxtaposeMode,
  VisualizationPresetId,
} from '../types/landsat';

export type ThemeId =
  | 'all-nighttime'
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
  thumbnailUrl?: string;
  comparePartnerSceneId?: string;
  comparePartnerPreset?: VisualizationPresetId;
  telemetry: string;
  description: string;
}

export const NIGHTTIME_THEMES: NighttimeTheme[] = [
  {
    id: 'all-nighttime',
    name: 'Landsat Nighttime & Thermal (Default)',
    shortLabel: 'All Nighttime',
    description:
      'All verified nocturnal & comparative thermal highlights across wildfires, volcanic fissures, urban heat islands, and industrial flares.',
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
    preset: 'swir-b7-osint',
    colormap: 'ember-glow',
    basemap: 'dark-osm',
    opacity: 0.96,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [30.927, 45.375],
    zoom: 10.5,
    bbox: [29.5, 44.97, 32.47, 47.09],
    thumbnailUrl: './highlight-thumbs/ukraine-boyko-towers-2022.jpg',
    telemetry:
      'SWIR B7: 10,553 DN, B10: 25.8 °C at [30.927, 45.375] in open Black Sea',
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
    id: 'los-angeles-basin',
    themeId: 'urban',
    title: 'Los Angeles Metropolitan Basin',
    subtitle: 'California, USA',
    dateStr: '2026-11-16',
    sceneId: 'LC09_L1GT_139207_20261116_20261116_02_T2',
    orbitMode: 'night',
    preset: 'thermal-b10',
    colormap: 'plasma',
    basemap: 'world-imagery',
    opacity: 0.8,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [-118.25, 33.95],
    zoom: 9.0,
    bbox: [-118.5, 33.7, -118.1, 34.1],
    thumbnailUrl: './highlight-thumbs/los-angeles-basin.jpg',
    telemetry:
      'L9 Nighttime Ascending, Arterial Corridor & Port Industrial Thermal',
    description:
      'Dense nighttime thermal signature across the Los Angeles Basin, Port of Long Beach industrial complexes, and inland valleys.',
  },
  {
    id: 'sabine-pass-lng',
    themeId: 'industrial',
    title: 'Sabine Pass LNG Terminal & Flares',
    subtitle: 'Cameron Parish, Louisiana, USA',
    dateStr: '2026-10-14',
    sceneId: 'LC08_L1GT_124205_20261014_20261020_02_T2',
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
    center: [-93.876, 29.756],
    zoom: 12.2,
    bbox: [-94.08, 29.60, -93.68, 29.92],
    thumbnailUrl: './highlight-thumbs/sabine-pass-lng.jpg',
    telemetry:
      'L8 Nighttime Ascending (WRS 124/205), SWIR B7: 7,005 DN (10 flare px >6,000 DN), Clear Gulf B10: 20.2–21.3 °C',
    description:
      'Cloud-free Landsat 8 ascending nighttime pass (04:08 UTC / 23:08 local, sun −55.5°) over Cheniere’s Sabine Pass LNG liquefaction and export terminal on the Louisiana–Texas border, resolving bright 2.2 µm SWIR flare stacks and thermal liquefaction trains beside Sabine Lake.',
  },
  {
    id: 'ras-tanura-refinery',
    themeId: 'industrial',
    title: 'Ras Tanura Refinery & Terminal',
    subtitle: 'Eastern Province, Saudi Arabia',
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
    center: [50.11, 26.68],
    zoom: 11.2,
    bbox: [49.90, 26.50, 50.35, 26.85],
    thumbnailUrl: './highlight-thumbs/ras-tanura-refinery.jpg',
    telemetry:
      'SWIR B7 max: 16,849 DN, 16 flare px >6,000 DN, Clear coastal B10: 19.3–27.0 °C',
    description:
      'Cloud-free Landsat 8 ascending nighttime pass (18:32 UTC / 21:32 local, sun −62.8°) over Saudi Aramco’s Ras Tanura Refinery and Persian Gulf export terminal, resolving intense 2.2 µm SWIR flare stacks at [50.111, 26.684] atop warm coastal waters and cooler desert sands.',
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
    id: 'dungeness-channel',
    themeId: 'industrial',
    title: 'Dungeness & English Channel',
    subtitle: 'Kent, UK / Pas-de-Calais',
    dateStr: '2023-12-01',
    sceneId: 'LC08_L1GT_059220_20231201_20231209_02_T2',
    orbitMode: 'night',
    preset: 'thermal-b10',
    colormap: 'cyan-hot',
    basemap: 'world-imagery',
    opacity: 0.84,
    footprintMode: 'active-only',
    showLabelsOverlay: true,
    compareEnabled: false,
    center: [1.15, 51.0],
    zoom: 9.0,
    bbox: [0.8, 50.8, 1.5, 51.2],
    thumbnailUrl: './highlight-thumbs/dungeness-channel.jpg',
    telemetry:
      'L8 Nighttime Ascending, Coastal Thermal Plume & Strait Contrast',
    description:
      'Winter nighttime thermal scene over Dungeness shingle headland and the English Channel showing warm maritime waters versus frozen countryside.',
  },
];

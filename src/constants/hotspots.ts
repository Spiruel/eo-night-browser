import type { VisualizationPresetId } from '../types/landsat';

export interface NighttimeHotspot {
  id: string;
  name: string;
  region: string;
  tag: string;
  description: string;
  center: [number, number]; // [lng, lat]
  zoom: number;
  bbox: [number, number, number, number];
  defaultPreset: VisualizationPresetId;
  accentColor: string;
  targetSceneId?: string;
}

export const NIGHTTIME_HOTSPOTS: NighttimeHotspot[] = [
  {
    id: 'bordeaux-wildfire-2026',
    name: "Bordeaux / Médoc Wildfire '26",
    region: 'Gironde, France',
    tag: '2026 Case Study',
    description:
      'July 24, 2026 nocturnal pine forest firestorm NW of Bordeaux: 16-bit SWIR B7 saturation (65,535 DN) and 103.5°C TIRS B10 plume.',
    center: [-1.01, 44.87],
    zoom: 10.3,
    bbox: [-1.22, 44.74, -0.82, 45.02],
    defaultPreset: 'swir-thermal-fusion',
    accentColor: '#f43f5e',
    targetSceneId: 'LC09_L1GT_061215_20260724_20260724_02_T2',
  },
  {
    id: 'kilauea',
    name: 'Kīlauea Volcano',
    region: 'Hawaii, USA',
    tag: 'Volcanic Thermal',
    description: 'Persistent summit caldera thermal anomalies and episodic lava fountaining imaged on ascending night passes.',
    center: [-155.28, 19.41],
    zoom: 9.5,
    bbox: [-155.4, 19.3, -155.1, 19.5],
    defaultPreset: 'thermal-b10',
    accentColor: '#f97316',
  },
  {
    id: 'las-vegas',
    name: 'Las Vegas Valley',
    region: 'Nevada, USA',
    tag: 'Urban Heat Island',
    description: 'Sharp desert nocturnal thermal contrast between asphalt/urban corridors, Lake Mead, and cool surrounding mountains.',
    center: [-115.15, 36.17],
    zoom: 9.2,
    bbox: [-115.3, 36.0, -115.0, 36.3],
    defaultPreset: 'thermal-b10',
    accentColor: '#ec4899',
  },
  {
    id: 'basra-flares',
    name: 'Basra Oil & Gas Flares',
    region: 'Southern Iraq',
    tag: 'Gas Flaring (SWIR)',
    description: 'Intense point-source industrial gas flaring (>1,000°C) glowing brightly in 30m SWIR B7/B6 nighttime channels.',
    center: [47.55, 30.40],
    zoom: 9.2,
    bbox: [47.2, 30.1, 47.9, 30.7],
    defaultPreset: 'swir-thermal-fusion',
    accentColor: '#f59e0b',
  },
  {
    id: 'mount-etna',
    name: 'Mount Etna',
    region: 'Sicily, Italy',
    tag: 'Active Volcano',
    description: 'Europe’s most active stratovolcano; frequent summit vents, lava channels, and coastal thermal gradient.',
    center: [14.99, 37.75],
    zoom: 9.4,
    bbox: [14.8, 37.6, 15.1, 37.9],
    defaultPreset: 'swir-thermal-fusion',
    accentColor: '#ef4444',
  },
  {
    id: 'reykjanes',
    name: 'Reykjanes / Grindavík',
    region: 'Iceland',
    tag: 'Geothermal & Lava',
    description: 'High-latitude fissure eruptions, fresh basalt cooling fronts, and Blue Lagoon geothermal effluent plumes.',
    center: [-22.43, 63.88],
    zoom: 9.3,
    bbox: [-22.6, 63.8, -22.2, 64.0],
    defaultPreset: 'thermal-b10',
    accentColor: '#06b6d4',
  },
  {
    id: 'los-angeles',
    name: 'Los Angeles Basin',
    region: 'California, USA',
    tag: 'Coastal & Urban',
    description: 'Dense urban heat island structure, industrial ports, mountain ridges, and Pacific coastal thermal boundary.',
    center: [-118.25, 33.95],
    zoom: 9.0,
    bbox: [-118.5, 33.7, -118.1, 34.1],
    defaultPreset: 'thermal-b10',
    accentColor: '#8b5cf6',
  },
  {
    id: 'english-channel',
    name: 'Dungeness & Channel',
    region: 'UK / France',
    tag: 'Marine Thermal',
    description: 'Thermal discharge plumes and sharp winter SST fronts across the Strait of Dover.',
    center: [1.15, 51.0],
    zoom: 9.0,
    bbox: [0.8, 50.8, 1.5, 51.2],
    defaultPreset: 'thermal-b10',
    accentColor: '#38bdf8',
  },
];

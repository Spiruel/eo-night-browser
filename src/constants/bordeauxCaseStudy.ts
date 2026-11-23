import type { JuxtaposeMode, VisualizationPresetId } from '../types/landsat';

export interface CaseStudyStage {
  id: string;
  stepNumber: number;
  dateLabel: string;
  title: string;
  subtitle: string;
  sceneId: string;
  compareSceneId?: string;
  preset: VisualizationPresetId;
  comparePreset?: VisualizationPresetId;
  juxtaposeMode?: JuxtaposeMode;
  center: [number, number];
  zoom: number;
  badge: string;
  telemetry: string;
  narrative: string;
}

export interface CaseStudyDefinition {
  id: string;
  title: string;
  location: string;
  aoiBbox: [number, number, number, number];
  center: [number, number];
  zoom: number;
  summaryMetrics: { label: string; value: string; accent: string }[];
  stages: CaseStudyStage[];
}

export const BORDEAUX_CASE_STUDY: CaseStudyDefinition = {
  id: 'bordeaux-medoc-2026',
  title: 'July 2026 Bordeaux / Médoc Wildfire',
  location: 'Sainte-Hélène / Salaunes / Le Porge (Gironde, France) • WRS 061/215',
  aoiBbox: [-1.16, 44.78, -0.90, 44.96],
  center: [-1.01, 44.87],
  zoom: 10.4,
  summaryMetrics: [
    { label: 'Peak B10 Temp', value: '103.5 °C (376.6 K)', accent: 'text-orange-300' },
    { label: 'Peak SWIR B7', value: '65,535 DN (Saturated)', accent: 'text-rose-300' },
    { label: 'Active SWIR Pixels', value: '6,853 (>6,000 DN)', accent: 'text-amber-300' },
  ],
  stages: [
    {
      id: 'pre-fire',
      stepNumber: 1,
      dateLabel: '2026-07-16 • Night L8',
      title: 'Pre-Fire Baseline',
      subtitle: 'Undisturbed Nocturnal Pine Canopy',
      sceneId: 'LC08_L1GT_061215_20260716_20260724_02_T2',
      preset: 'thermal-b10',
      center: [-1.01, 44.87],
      zoom: 10.3,
      badge: 'Sun -16.1° • 21:42Z',
      telemetry: 'B7 max: 5,076 DN • 0 fire pixels • 16–19 °C forest canopy',
      narrative:
        'Eight days prior to ignition, Landsat 8 ascending night pass 061/215 shows a quiet maritime pine forest northwest of Bordeaux with zero SWIR anomalies and uniform nocturnal canopy cooling.',
    },
    {
      id: 'peak-firestorm',
      stepNumber: 2,
      dateLabel: '2026-07-24 • Night L9',
      title: 'Peak Nocturnal Firestorm',
      subtitle: 'Sainte-Hélène & Salaunes Flaming Fronts',
      sceneId: 'LC09_L1GT_061215_20260724_20260724_02_T2',
      preset: 'swir-thermal-fusion',
      center: [-1.01, 44.87],
      zoom: 10.4,
      badge: 'Sun -17.5° • 21:43Z',
      telemetry: 'B7 max: 65,535 DN (Saturated) • B10 max: 103.5 °C • 6,853 px >6,000 DN',
      narrative:
        'At 21:43 UTC on July 24, 2026, Landsat 9 captures massive nocturnal flaming fronts between Sainte-Hélène, Salaunes, and Lacanau. 30m SWIR-2 (B7) saturates the 16-bit sensor while TIRS B10 peaks at 103.5 °C.',
    },
    {
      id: 'burn-scar-juxtapose',
      stepNumber: 3,
      dateLabel: 'Jul 24 Night vs. Aug 07 Day',
      title: 'Fire Front vs. Burn Scar',
      subtitle: 'Split-Screen Night Fire / Day Char Perimeter',
      sceneId: 'LC09_L1GT_061215_20260724_20260724_02_T2',
      compareSceneId: 'LC09_L1TP_200029_20260807_20260807_02_T1',
      preset: 'swir-thermal-fusion',
      comparePreset: 'true-color',
      juxtaposeMode: 'landsat-day-pass',
      center: [-1.01, 44.87],
      zoom: 10.4,
      badge: '0.01% Cloud Day Match',
      telemetry: 'Left: Jul 24 Night SWIR+TIRS • Right: Aug 07 L9 True Color (WRS 200/029)',
      narrative:
        'Swipe directly across the Médoc forest to compare the glowing July 24 nocturnal flaming front against the cloudless (0.01%) August 7 daytime Landsat 9 pass revealing the full fresh burn scar.',
    },
    {
      id: 'smoldering-containment',
      stepNumber: 4,
      dateLabel: '2026-08-01 • Night L8',
      title: 'Containment & Smoldering',
      subtitle: 'Residual Hotspot Near Le Porge',
      sceneId: 'LC08_L1GT_061215_20260801_20260811_02_T2',
      preset: 'swir-fire',
      center: [-1.11, 44.83],
      zoom: 10.8,
      badge: 'Sun -19.1° • 21:42Z',
      telemetry: 'B7 max: 8,078 DN • B10: 30.7 °C at [-1.146, 44.812] (Le Porge)',
      narrative:
        'One week later, main flaming fronts across Sainte-Hélène are extinguished, leaving a single localized smoldering SWIR hotspot (8,078 DN) on the western perimeter near Le Porge.',
    },
  ],
};

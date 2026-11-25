import {
  ArrowLeftRight,
  BarChart2,
  BookmarkPlus,
  CalendarPlus,
  Crop,
  Download,
  Eye,
  Film,
  GripVertical,
  Info,
  Layers,
  MapPin,
  Maximize2,
  Ruler,
  Search,
  Share2,
  SlidersHorizontal,
  TrendingUp,
  Wrench,
} from 'lucide-react';

/**
 * Single source of truth for map toolbar & workflow icons shared between
 * the live UI (MapWorkspace / Sidebar) and the Tutorial schematics so
 * icons stay linked with zero regressions.
 */
export const UI_ICONS = {
  search: Search,
  layers: Layers,
  info: Info,
  aoi: Crop,
  pin: MapPin,
  measure: Ruler,
  visibility: Eye,
  fitScene: Maximize2,
  histogram: BarChart2,
  timeSeries: TrendingUp,
  timelapse: Film,
  requestAcq: CalendarPlus,
  tools: Wrench,
  download: Download,
  compare: ArrowLeftRight,
  bookmark: BookmarkPlus,
  effects: SlidersHorizontal,
  share: Share2,
  curtainGrip: GripVertical,
} as const;

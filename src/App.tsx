import React, { useState, useEffect, useRef, useCallback } from 'react';
import type {
  BandKey,
  ColormapName,
  CustomMathConfig,
  EsriBasemapId,
  FootprintDisplayMode,
  JuxtaposeMode,
  MtlCalibration,
  PinnedMarker,
  RasterOverview,
  RenderedSceneOutput,
  SearchFilters,
  StacItem,
  ThresholdMaskConfig,
  VisualizationPresetId,
} from './types/landsat';
import { VISUALIZATION_PRESETS } from './constants/basemaps';
import { NIGHTTIME_HOTSPOTS, type NighttimeHotspot } from './constants/hotspots';
import { BORDEAUX_CASE_STUDY, type CaseStudyStage } from './constants/bordeauxCaseStudy';
import { getDefaultCalibration } from './utils/calibration';
import {
  fetchBandOverview,
  fetchSceneMtl,
  fetchScenesByIds,
  findMatchingDaytimeScenes,
  searchLandsatScenes,
} from './services/stacService';
import {
  computeStats,
  getRecommendedRangeForPreset,
  renderSceneToCanvas,
} from './services/rasterProcessor';
import { HeaderBar } from './components/HeaderBar';
import { Sidebar, type SidebarTab } from './components/Sidebar';
import { MapWorkspace } from './components/MapWorkspace';
import { CaseStudyPanel } from './components/CaseStudyPanel';
import { ExportModal } from './components/ExportModal';
import { InfoModal } from './components/InfoModal';

function getRequiredBands(
  preset: VisualizationPresetId,
  customMath: CustomMathConfig
): BandKey[] {
  if (preset === 'custom-math') {
    if (customMath.mode === 'rgb') {
      return Array.from(new Set([customMath.rBand, customMath.gBand, customMath.bBand]));
    }
    return Array.from(new Set([customMath.indexA, customMath.indexB]));
  }
  return VISUALIZATION_PRESETS[preset].bands;
}

const INITIAL_HOTSPOT =
  NIGHTTIME_HOTSPOTS.find((h) => h.id === 'kilauea') ?? NIGHTTIME_HOTSPOTS[0];

export const App: React.FC = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<SidebarTab>('results');
  const [basemap, setBasemap] = useState<EsriBasemapId>('dark-gray');
  const [hdMode, setHdMode] = useState(false);

  const [viewTarget, setViewTarget] = useState<{
    center: [number, number];
    zoom: number;
    seq: number;
  }>({
    center: INITIAL_HOTSPOT.center,
    zoom: INITIAL_HOTSPOT.zoom,
    seq: 0,
  });

  const currentMapBboxRef = useRef<[number, number, number, number]>(INITIAL_HOTSPOT.bbox);

  const [filters, setFilters] = useState<SearchFilters>({
    orbitMode: 'night-only',
    maxSunElevation: 0,
    startDate: '2023-01-01',
    endDate: '2026-12-31',
    platforms: ['LANDSAT_9', 'LANDSAT_8'],
    wrsPath: '',
    wrsRow: '',
    limit: 30,
  });

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [totalMatched, setTotalMatched] = useState<number | null>(null);
  const [results, setResults] = useState<StacItem[]>([]);

  // Active scene & loaded raster buffers
  const [activeScene, setActiveScene] = useState<StacItem | null>(null);
  const [calibration, setCalibration] = useState<MtlCalibration>(() =>
    getDefaultCalibration('default')
  );
  const [loadedBands, setLoadedBands] = useState<Partial<Record<BandKey, RasterOverview>>>({});
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  // Visualization parameters
  const [preset, setPreset] = useState<VisualizationPresetId>(INITIAL_HOTSPOT.defaultPreset);
  const [colormap, setColormap] = useState<ColormapName>('inferno');
  const [minVal, setMinVal] = useState<number>(5);
  const [maxVal, setMaxVal] = useState<number>(35);
  const [gamma, setGamma] = useState<number>(1.0);
  const [opacity, setOpacity] = useState<number>(0.92);
  const [thresholdMask, setThresholdMask] = useState<ThresholdMaskConfig>({
    enabled: false,
    minTempC: 35,
    highlightColor: '#22d3ee',
  });
  const [customMath, setCustomMath] = useState<CustomMathConfig>({
    mode: 'rgb',
    rBand: 'swir22',
    gBand: 'swir16',
    bBand: 'lwir11',
    indexA: 'swir22',
    indexB: 'lwir11',
  });

  // AOI & Markers
  const [drawingAoi, setDrawingAoi] = useState(false);
  const [aoiBbox, setAoiBbox] = useState<[number, number, number, number] | null>(null);
  const [pinnedMarkers, setPinnedMarkers] = useState<PinnedMarker[]>([]);

  // Rendered output
  const [rendered, setRendered] = useState<RenderedSceneOutput | null>(null);
  const [renderedThumbs, setRenderedThumbs] = useState<Record<string, string>>({});
  const autoStretchNextRenderRef = useRef<boolean>(true);

  // Map layer visibility & ordering (Copernicus-style top-right Layers control)
  const [showImageryLayer, setShowImageryLayer] = useState(true);
  const [showLabelsOverlay, setShowLabelsOverlay] = useState(true);
  const [labelsAboveImagery, setLabelsAboveImagery] = useState(true);
  const [footprintMode, setFootprintMode] = useState<FootprintDisplayMode>('active-only');

  // Juxtapose / Swipe comparison state
  const [swipeEnabled, setSwipeEnabled] = useState(false);
  const [juxtaposeMode, setJuxtaposeMode] = useState<JuxtaposeMode>('esri-day-satellite');
  const [compareScene, setCompareScene] = useState<StacItem | null>(null);
  const [daytimeCandidates, setDaytimeCandidates] = useState<StacItem[]>([]);
  const [comparePreset, setComparePreset] = useState<VisualizationPresetId>('true-color');
  const [compareCalibration, setCompareCalibration] = useState<MtlCalibration>(() =>
    getDefaultCalibration('compare')
  );
  const [compareBands, setCompareBands] = useState<Partial<Record<BandKey, RasterOverview>>>({});
  const [compareRendered, setCompareRendered] = useState<RenderedSceneOutput | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [findingDaytime, setFindingDaytime] = useState(false);

  // Modals & Case Study Dock
  const [exportOpen, setExportOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [caseStudyOpen, setCaseStudyOpen] = useState(false);
  const [activeCaseStudyStageId, setActiveCaseStudyStageId] = useState(
    BORDEAUX_CASE_STUDY.stages[1].id
  );
  const [loadingCaseStudyStage, setLoadingCaseStudyStage] = useState(false);

  const loadSeqRef = useRef(0);
  const compareLoadSeqRef = useRef(0);

  // Load bands + MTL.json for activeScene + preset
  const loadSceneData = useCallback(
    async (
      item: StacItem,
      targetPreset: VisualizationPresetId,
      targetCustomMath: CustomMathConfig,
      isHd: boolean,
      shouldAutoStretch: boolean
    ) => {
      const seq = ++loadSeqRef.current;
      const needed = getRequiredBands(targetPreset, targetCustomMath);

      setRenderError(null);
      setLoadingStatus(`Streaming ${needed.join(', ')} COG…`);
      if (shouldAutoStretch) {
        autoStretchNextRenderRef.current = true;
      }

      try {
        const mtlPromise = fetchSceneMtl(item);
        const bandPromises = needed.map(async (bk) => {
          const ov = await fetchBandOverview(item, bk, isHd);
          return [bk, ov] as const;
        });

        const [mtl, bandEntries] = await Promise.all([mtlPromise, Promise.all(bandPromises)]);
        if (loadSeqRef.current !== seq) return;

        setCalibration(mtl);
        setLoadedBands((prev) => {
          const base: Partial<Record<BandKey, RasterOverview>> =
            prev.lwir11 && activeScene?.id === item.id ? { ...prev } : {};
          for (const [bk, ov] of bandEntries) {
            base[bk] = ov;
          }
          return base;
        });
        setLoadingStatus(null);
      } catch (err) {
        if (loadSeqRef.current !== seq) return;
        setLoadingStatus(null);
        setRenderError(err instanceof Error ? err.message : 'Failed loading COG overview');
      }
    },
    [activeScene?.id]
  );

  // Select a scene and load its active preset bands
  const handleSelectScene = useCallback(
    (item: StacItem, overridePreset?: VisualizationPresetId) => {
      const p = overridePreset ?? preset;
      setActiveScene(item);
      setLoadedBands({});
      setAoiBbox(null);
      setPinnedMarkers([]);
      setDaytimeCandidates([]);
      setShowImageryLayer(true);
      void loadSceneData(item, p, customMath, hdMode, true);
    },
    [preset, customMath, hdMode, loadSceneData]
  );

  // Run STAC search over bbox
  const runSearch = useCallback(
    async (
      bbox: [number, number, number, number],
      overrideFilters?: SearchFilters,
      autoSelectFirst = true,
      overridePreset?: VisualizationPresetId,
      targetSceneId?: string
    ) => {
      const f = overrideFilters ?? filters;
      setSearching(true);
      setSearchError(null);
      try {
        const data = await searchLandsatScenes(bbox, f);
        setResults(data.features ?? []);
        setTotalMatched(data.numberMatched ?? data.features?.length ?? 0);
        if (autoSelectFirst && data.features && data.features.length > 0) {
          const preferred = targetSceneId
            ? data.features.find((item) => item.id === targetSceneId) ?? data.features[0]
            : data.features[0];
          handleSelectScene(preferred, overridePreset);
        }
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'STAC search failed');
      } finally {
        setSearching(false);
      }
    },
    [filters, handleSelectScene]
  );

  // Initial load on mount: jump to Kīlauea Volcano and load latest nighttime thermal scene
  useEffect(() => {
    void runSearch(INITIAL_HOTSPOT.bbox, undefined, true, INITIAL_HOTSPOT.defaultPreset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-fetch bands if HD mode or Custom Math bands change on active scene
  useEffect(() => {
    if (!activeScene) return;
    const needed = getRequiredBands(preset, customMath);
    const missing = needed.filter((bk) => !loadedBands[bk]);
    if (missing.length > 0) {
      void loadSceneData(activeScene, preset, customMath, hdMode, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, customMath]);

  useEffect(() => {
    if (!activeScene) return;
    setLoadedBands({});
    void loadSceneData(activeScene, preset, customMath, hdMode, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hdMode]);

  // Synchronous high-speed Canvas Rendering whenever bands or visual sliders change
  useEffect(() => {
    if (!activeScene) {
      setRendered(null);
      return;
    }

    const needed = getRequiredBands(preset, customMath);
    const allReady = needed.every((bk) => Boolean(loadedBands[bk]));
    if (!allReady) return;

    let effectiveMin = minVal;
    let effectiveMax = maxVal;

    // Auto-stretch on initial load of a scene/preset
    if (autoStretchNextRenderRef.current) {
      autoStretchNextRenderRef.current = false;
      const probe = renderSceneToCanvas({
        item: activeScene,
        bands: loadedBands,
        calibration,
        preset,
        colormap,
        minVal,
        maxVal,
        gamma,
        thresholdMask,
        customMath,
        aoiBbox,
      });
      if (probe) {
        const [recMin, recMax] = getRecommendedRangeForPreset(probe.stats, preset);
        effectiveMin = recMin;
        effectiveMax = recMax;
        setMinVal(recMin);
        setMaxVal(recMax);
      }
    }

    const output = renderSceneToCanvas({
      item: activeScene,
      bands: loadedBands,
      calibration,
      preset,
      colormap,
      minVal: effectiveMin,
      maxVal: effectiveMax,
      gamma,
      thresholdMask,
      customMath,
      aoiBbox,
    });
    if (output) {
      setRendered(output);
      setRenderedThumbs((prev) =>
        prev[activeScene.id] === output.dataUrl ? prev : { ...prev, [activeScene.id]: output.dataUrl }
      );
    }
  }, [
    activeScene,
    loadedBands,
    calibration,
    preset,
    colormap,
    minVal,
    maxVal,
    gamma,
    thresholdMask,
    customMath,
    aoiBbox,
  ]);

  // Load & Render Secondary Comparison Scene for Juxtapose (only needed for USGS pass / Dual Night Spectral)
  useEffect(() => {
    if (!swipeEnabled || juxtaposeMode === 'esri-day-satellite' || !compareScene) {
      setCompareRendered(null);
      setCompareLoading(false);
      return;
    }

    const seq = ++compareLoadSeqRef.current;
    const needed = VISUALIZATION_PRESETS[comparePreset].bands;
    setCompareLoading(true);

    (async () => {
      try {
        const [mtl, entries] = await Promise.all([
          fetchSceneMtl(compareScene),
          Promise.all(
            needed.map(async (bk) => [bk, await fetchBandOverview(compareScene, bk, false)] as const)
          ),
        ]);
        if (compareLoadSeqRef.current !== seq) return;
        const bandsMap: Partial<Record<BandKey, RasterOverview>> = {};
        for (const [bk, ov] of entries) bandsMap[bk] = ov;

        setCompareCalibration(mtl);
        setCompareBands(bandsMap);

        const defaultRange = VISUALIZATION_PRESETS[comparePreset].defaultRange;
        const probe = renderSceneToCanvas({
          item: compareScene,
          bands: bandsMap,
          calibration: mtl,
          preset: comparePreset,
          colormap: VISUALIZATION_PRESETS[comparePreset].defaultColormap,
          minVal: defaultRange[0],
          maxVal: defaultRange[1],
          gamma: 1.0,
          thresholdMask: { enabled: false, minTempC: 35, highlightColor: '#22d3ee' },
          customMath,
          aoiBbox: null,
        });
        if (!probe || compareLoadSeqRef.current !== seq) return;
        const [cMin, cMax] = getRecommendedRangeForPreset(probe.stats, comparePreset);
        const finalOut = renderSceneToCanvas({
          item: compareScene,
          bands: bandsMap,
          calibration: mtl,
          preset: comparePreset,
          colormap: VISUALIZATION_PRESETS[comparePreset].defaultColormap,
          minVal: cMin,
          maxVal: cMax,
          gamma: comparePreset === 'true-color' ? 1.25 : 1.0,
          thresholdMask: { enabled: false, minTempC: 35, highlightColor: '#22d3ee' },
          customMath,
          aoiBbox: null,
        });
        if (finalOut && compareLoadSeqRef.current === seq) {
          setCompareRendered(finalOut);
        }
      } catch {
        // Silently ignore compare load errors so primary map stays unaffected
      } finally {
        if (compareLoadSeqRef.current === seq) {
          setCompareLoading(false);
        }
      }
    })();
  }, [swipeEnabled, juxtaposeMode, compareScene, comparePreset, customMath]);

  // Keep unused compareCalibration/compareBands clean if needed later
  void compareCalibration;
  void compareBands;

  const handleActivateCaseStudyStage = useCallback(
    async (stage: CaseStudyStage) => {
      setCaseStudyOpen(true);
      setActiveCaseStudyStageId(stage.id);
      setLoadingCaseStudyStage(true);
      setViewTarget((prev) => ({ center: stage.center, zoom: stage.zoom, seq: prev.seq + 1 }));
      currentMapBboxRef.current = BORDEAUX_CASE_STUDY.aoiBbox;

      try {
        const idsToFetch = stage.compareSceneId
          ? [stage.sceneId, stage.compareSceneId]
          : [stage.sceneId];
        const fetched = await fetchScenesByIds(idsToFetch);
        const primary = fetched.find((it) => it.id === stage.sceneId);
        const compare = stage.compareSceneId
          ? fetched.find((it) => it.id === stage.compareSceneId)
          : undefined;

        if (primary) {
          setResults((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const additions = fetched.filter((f) => !existingIds.has(f.id));
            return additions.length > 0 ? [...additions, ...prev] : prev;
          });

          setPreset(stage.preset);
          setColormap(VISUALIZATION_PRESETS[stage.preset].defaultColormap);
          autoStretchNextRenderRef.current = true;
          handleSelectScene(primary, stage.preset);
        }

        if (compare) {
          setCompareScene(compare);
          setComparePreset(stage.comparePreset ?? 'true-color');
          setJuxtaposeMode(stage.juxtaposeMode ?? 'landsat-day-pass');
          setDaytimeCandidates((prev) =>
            prev.some((p) => p.id === compare.id) ? prev : [compare, ...prev]
          );
          setSwipeEnabled(true);
        } else {
          setSwipeEnabled(false);
        }
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Failed loading case study stage');
      } finally {
        setLoadingCaseStudyStage(false);
      }
    },
    [handleSelectScene]
  );

  const handleOpenBordeauxCaseStudy = useCallback(() => {
    const peakStage =
      BORDEAUX_CASE_STUDY.stages.find((s) => s.id === 'peak-firestorm') ??
      BORDEAUX_CASE_STUDY.stages[0];
    void handleActivateCaseStudyStage(peakStage);
  }, [handleActivateCaseStudyStage]);

  const handleFocusBordeauxAoiAndMask = () => {
    setAoiBbox(BORDEAUX_CASE_STUDY.aoiBbox);
    setViewTarget((prev) => ({
      center: BORDEAUX_CASE_STUDY.center,
      zoom: 10.7,
      seq: prev.seq + 1,
    }));
    setThresholdMask({
      enabled: true,
      minTempC: 32,
      highlightColor: '#22d3ee',
    });
    if (
      preset !== 'thermal-b10' &&
      preset !== 'thermal-b11' &&
      preset !== 'swir-thermal-fusion'
    ) {
      handleChangePreset('swir-thermal-fusion');
    }
    setActiveTab('visualize');
  };

  const handleSelectHotspot = (hs: NighttimeHotspot) => {
    if (hs.id === 'bordeaux-wildfire-2026') {
      handleOpenBordeauxCaseStudy();
      return;
    }
    setViewTarget((prev) => ({ center: hs.center, zoom: hs.zoom, seq: prev.seq + 1 }));
    currentMapBboxRef.current = hs.bbox;
    const nextPreset = hs.defaultPreset;
    setPreset(nextPreset);
    setColormap(VISUALIZATION_PRESETS[nextPreset].defaultColormap);
    autoStretchNextRenderRef.current = true;
    setActiveTab('results');
    void runSearch(hs.bbox, undefined, true, nextPreset, hs.targetSceneId);
  };

  const handleChangePreset = (nextPreset: VisualizationPresetId) => {
    setPreset(nextPreset);
    setColormap(VISUALIZATION_PRESETS[nextPreset].defaultColormap);
    autoStretchNextRenderRef.current = true;
    if (activeScene) {
      void loadSceneData(activeScene, nextPreset, customMath, hdMode, true);
    }
  };

  const handleAutoStretch = () => {
    if (!rendered) return;
    // Compute full-scene or AOI stats for recommendation
    const stats = rendered.valuesGrid
      ? computeStats(
          rendered.valuesGrid,
          rendered.width,
          rendered.height,
          activeScene!,
          rendered.stats.unit,
          aoiBbox,
          null
        )
      : rendered.stats;
    const [lo, hi] = getRecommendedRangeForPreset(stats, preset);
    setMinVal(lo);
    setMaxVal(hi);
  };

  const handleAutoFindDaytime = async () => {
    if (!activeScene) return;
    setFindingDaytime(true);
    try {
      const candidates = await findMatchingDaytimeScenes(activeScene, currentMapBboxRef.current);
      setDaytimeCandidates(candidates);
      if (candidates.length > 0) {
        setCompareScene(candidates[0]);
        setComparePreset('true-color');
        setJuxtaposeMode('landsat-day-pass');
        setSwipeEnabled(true);
      } else {
        setSearchError('No matching daytime optical scene found over this tile.');
      }
    } finally {
      setFindingDaytime(false);
    }
  };

  const handleToggleSwipe = () => {
    setSwipeEnabled((prev) => !prev);
  };

  const handleChangeJuxtaposeMode = (nextMode: JuxtaposeMode) => {
    setJuxtaposeMode(nextMode);
    if (nextMode === 'dual-night-spectral' && activeScene) {
      setCompareScene(activeScene);
      setComparePreset(preset === 'swir-fire' ? 'split-window' : 'swir-fire');
    } else if (nextMode === 'landsat-day-pass' && activeScene) {
      if (daytimeCandidates.length > 0) {
        setCompareScene(daytimeCandidates[0]);
        setComparePreset('true-color');
      } else {
        void handleAutoFindDaytime();
      }
    }
  };

  const handleCompareWithScene = (item: StacItem) => {
    const isNightCompare = item.properties['view:sun_elevation'] < 0;
    setCompareScene(item);
    setComparePreset(isNightCompare ? 'thermal-b10' : 'true-color');
    setJuxtaposeMode(isNightCompare ? 'dual-night-spectral' : 'landsat-day-pass');
    if (!isNightCompare) {
      setDaytimeCandidates((prev) =>
        prev.some((p) => p.id === item.id) ? prev : [item, ...prev]
      );
    }
    setSwipeEnabled(true);
  };

  const handleZoomToScene = (item: StacItem) => {
    const [w, s, e, n] = item.bbox;
    setViewTarget((prev) => ({
      center: [(w + e) / 2, (s + n) / 2],
      zoom: 8.4,
      seq: prev.seq + 1,
    }));
  };

  return (
    <div className="w-screen h-screen flex flex-col bg-[#070b14] text-slate-100 overflow-hidden">
      <HeaderBar
        activeScene={activeScene}
        basemap={basemap}
        onSelectBasemap={setBasemap}
        onSelectHotspot={handleSelectHotspot}
        swipeEnabled={swipeEnabled}
        onToggleSwipe={handleToggleSwipe}
        hdMode={hdMode}
        onToggleHd={() => setHdMode((v) => !v)}
        onOpenExport={() => setExportOpen(true)}
        onOpenInfo={() => setInfoOpen(true)}
        onOpenCaseStudy={handleOpenBordeauxCaseStudy}
        caseStudyOpen={caseStudyOpen}
        loadingStatus={loadingStatus}
      />

      <div className="flex-1 flex relative min-h-0 overflow-hidden">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          filters={filters}
          onChangeFilters={setFilters}
          onSearchMapView={() => {
            setActiveTab('results');
            void runSearch(currentMapBboxRef.current, filters, false);
          }}
          onSelectHotspot={handleSelectHotspot}
          onOpenCaseStudy={handleOpenBordeauxCaseStudy}
          searching={searching}
          searchError={searchError || renderError}
          totalMatched={totalMatched}
          results={results}
          renderedThumbs={renderedThumbs}
          activeScene={activeScene}
          compareScene={compareScene}
          onSelectScene={(item) => {
            handleSelectScene(item);
            setActiveTab('visualize');
          }}
          onCompareWithScene={handleCompareWithScene}
          onZoomToScene={handleZoomToScene}
          preset={preset}
          onChangePreset={handleChangePreset}
          colormap={colormap}
          onChangeColormap={setColormap}
          minVal={minVal}
          maxVal={maxVal}
          onChangeRange={(lo, hi) => {
            setMinVal(lo);
            setMaxVal(hi);
          }}
          onAutoStretch={handleAutoStretch}
          gamma={gamma}
          onChangeGamma={setGamma}
          opacity={opacity}
          onChangeOpacity={setOpacity}
          thresholdMask={thresholdMask}
          onChangeThresholdMask={setThresholdMask}
          customMath={customMath}
          onChangeCustomMath={setCustomMath}
          stats={rendered?.stats ?? null}
          drawingAoi={drawingAoi}
          onToggleDrawAoi={() => setDrawingAoi((v) => !v)}
          aoiBbox={aoiBbox}
          onClearAoi={() => setAoiBbox(null)}
        />

        <div className="relative flex-1 h-full overflow-hidden">
          <MapWorkspace
            sidebarCollapsed={sidebarCollapsed}
            basemap={basemap}
            onSelectBasemap={setBasemap}
            viewTarget={viewTarget}
            results={results}
            activeScene={activeScene}
            calibration={calibration}
            rendered={rendered}
            preset={preset}
            colormap={colormap}
            minVal={minVal}
            maxVal={maxVal}
            opacity={opacity}
            onChangeOpacity={setOpacity}
            showImageryLayer={showImageryLayer}
            onToggleImageryLayer={() => setShowImageryLayer((v) => !v)}
            showLabelsOverlay={showLabelsOverlay}
            onToggleLabelsOverlay={() => setShowLabelsOverlay((v) => !v)}
            labelsAboveImagery={labelsAboveImagery}
            onToggleLabelsAboveImagery={() => setLabelsAboveImagery((v) => !v)}
            footprintMode={footprintMode}
            onChangeFootprintMode={setFootprintMode}
            onSelectScene={(item) => handleSelectScene(item)}
            onMapBoundsChanged={(bbox) => {
              currentMapBboxRef.current = bbox;
            }}
            onSearchHere={(bbox) => {
              currentMapBboxRef.current = bbox;
              setActiveTab('results');
              void runSearch(bbox, filters, false);
            }}
            drawingAoi={drawingAoi}
            onFinishDrawAoi={(bbox) => {
              setDrawingAoi(false);
              setAoiBbox(bbox);
            }}
            aoiBbox={aoiBbox}
            swipeEnabled={swipeEnabled}
            onToggleSwipe={handleToggleSwipe}
            juxtaposeMode={juxtaposeMode}
            onChangeJuxtaposeMode={handleChangeJuxtaposeMode}
            compareScene={compareScene}
            daytimeCandidates={daytimeCandidates}
            onSelectCompareScene={setCompareScene}
            compareRendered={compareRendered}
            compareLoading={compareLoading}
            comparePreset={comparePreset}
            onChangeComparePreset={setComparePreset}
            onAutoFindDaytime={handleAutoFindDaytime}
            findingDaytime={findingDaytime}
            pinnedMarkers={pinnedMarkers}
            onAddMarker={(m) => setPinnedMarkers((prev) => [...prev, m])}
            onRemoveMarker={(id) =>
              setPinnedMarkers((prev) => prev.filter((item) => item.id !== id))
            }
            onClearMarkers={() => setPinnedMarkers([])}
          />

          <CaseStudyPanel
            open={caseStudyOpen}
            activeStageId={activeCaseStudyStageId}
            loadingStage={loadingCaseStudyStage}
            onSelectStage={handleActivateCaseStudyStage}
            onFocusFireAoiAndMask={handleFocusBordeauxAoiAndMask}
            onClose={() => setCaseStudyOpen(false)}
          />
        </div>
      </div>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        item={activeScene}
        rendered={rendered}
        preset={preset}
        colormap={colormap}
        minVal={minVal}
        maxVal={maxVal}
        calibration={calibration}
        aoiBbox={aoiBbox}
      />

      <InfoModal open={infoOpen} onClose={() => setInfoOpen(false)} />
    </div>
  );
};

export default App;

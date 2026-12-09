import React, { useState } from 'react';
import {
  X,
  Image as ImageIcon,
  FileSpreadsheet,
  Code2,
  Download,
  Copy,
  Check,
  HardDriveDownload,
  Crop,
} from 'lucide-react';
import {
  isSentinel2Scene,
  type BandKey,
  ColormapName,
  MtlCalibration,
  RenderedSceneOutput,
  StacItem,
  VisualizationPresetId,
} from '../types/landsat';
import { BAND_METADATA } from '../constants/basemaps';
import {
  downloadNativeAsset,
  exportAnnotatedSnapshot,
  exportNative30mGeoTiff,
  exportStacGeoJson,
  generatePythonScript,
} from '../utils/exporters';
import { getS3AssetHref } from '../services/stacService';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  item: StacItem | null;
  rendered: RenderedSceneOutput | null;
  preset: VisualizationPresetId;
  colormap: ColormapName;
  minVal: number;
  maxVal: number;
  calibration: MtlCalibration;
  aoiBbox: [number, number, number, number] | null;
}

type ExportTab = 'products' | 'native' | 'code';

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  item,
  rendered,
  preset,
  colormap,
  minVal,
  maxVal,
  calibration,
  aoiBbox,
}) => {
  const [tab, setTab] = useState<ExportTab>('products');
  const [copied, setCopied] = useState(false);
  const [exportingMode, setExportingMode] = useState<'temp-float32' | 'raw-uint16' | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);

  if (!open || !item) return null;

  const handleGeoTiffExport = async (mode: 'temp-float32' | 'raw-uint16') => {
    if (!rendered || exportingMode) return;
    setExportingMode(mode);
    setExportNote(null);
    try {
      const res = await exportNative30mGeoTiff({
        item,
        rendered,
        preset,
        calibration,
        mode,
        aoiBbox,
      });
      setExportNote(
        res.isNative30m
          ? `Exported native 30 m COG GeoTIFF (${res.width}×${res.height} px)`
          : `Exported GeoTIFF (${res.width}×${res.height} px)`
      );
    } catch (err) {
      setExportNote(
        `Export failed: ${err instanceof Error ? err.message : 'Unknown GeoTIFF error'}`
      );
    } finally {
      setExportingMode(null);
    }
  };

  const pythonCode = generatePythonScript(item, calibration);
  const bandKeys: (BandKey | 'MTL.json')[] = [
    'lwir11',
    'lwir12',
    'swir22',
    'swir16',
    'nir08',
    'red',
    'green',
    'blue',
    'MTL.json',
  ];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(pythonCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2 sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#11161d] border border-[#2b3646] rounded-[2px] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#0c1016] border-b border-[#252f3d] flex items-center justify-between">
          <div>
            <h2 className="text-[13.5px] font-semibold text-[#eef2f6] flex items-center gap-2">
              <Download className="w-4 h-4 text-[#e59a24]" />
              Export Nighttime Landsat Data
            </h2>
            <p className="text-[11px] font-mono text-[#8c9aad] mt-0.5">{item.id}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[2px] text-[#8c9aad] hover:text-[#eef2f6] hover:bg-[#1f2937] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="flex border-b border-[#252f3d] bg-[#0e131a] px-4 gap-1 overflow-x-auto whitespace-nowrap">
          <button
            type="button"
            onClick={() => setTab('products')}
            className={`px-3 py-2.5 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              tab === 'products'
                ? 'border-[#e59a24] text-[#eef2f6]'
                : 'border-transparent text-[#8c9aad] hover:text-[#d6dce6]'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Calibrated Exports</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('native')}
            className={`px-3 py-2.5 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              tab === 'native'
                ? 'border-[#e59a24] text-[#eef2f6]'
                : 'border-transparent text-[#8c9aad] hover:text-[#d6dce6]'
            }`}
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            <span>Full-Res USGS COGs</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('code')}
            className={`px-3 py-2.5 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              tab === 'code'
                ? 'border-[#e59a24] text-[#eef2f6]'
                : 'border-transparent text-[#8c9aad] hover:text-[#d6dce6]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Python / STAC Script</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {tab === 'products' && (
            <div className="space-y-3">
              {aoiBbox && (
                <div className="p-2.5 border-l-2 border-[#e59a24] bg-[#18202b] text-xs text-[#d6dce6] flex items-center gap-2">
                  <Crop className="w-4 h-4 text-[#e59a24] shrink-0" />
                  <span>
                    Active AOI detected — GeoTIFF exports stream native 30 m COG tiles via deck.gl-raster and crop to your bounding box.
                  </span>
                </div>
              )}
              {exportNote && (
                <div className="px-2.5 py-1.5 rounded-[2px] bg-[#0c1016] border border-[#252f3d] text-[11px] font-mono text-[#e59a24]">
                  {exportNote}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* Annotated PNG */}
                <button
                  type="button"
                  disabled={!rendered}
                  onClick={() =>
                    rendered &&
                    exportAnnotatedSnapshot({
                      item,
                      rendered,
                      preset,
                      colormap,
                      minVal,
                      maxVal,
                      calibration,
                    })
                  }
                  className="text-left p-3.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#252f3d] hover:border-[#e59a24]/60 transition disabled:opacity-40 cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[#eef2f6] flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-[#e59a24]" />
                      Annotated Map Snapshot
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#0c1016] text-[#9aa7b8] border border-[#252f3d]">
                      PNG
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#9aa7b8] leading-snug">
                    1600×1080 publication image with °C/K colourbar legend, North arrow, scene stats,
                    and USGS metadata stamp.
                  </p>
                </button>

                {/* Calibrated Float32 GeoTIFF */}
                <button
                  type="button"
                  disabled={!rendered || !rendered.valuesGrid || exportingMode !== null}
                  onClick={() => void handleGeoTiffExport('temp-float32')}
                  className="text-left p-3.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#252f3d] hover:border-[#e59a24]/60 transition disabled:opacity-40 cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[#eef2f6] flex items-center gap-1.5">
                      <FileSpreadsheet className="w-4 h-4 text-[#e59a24]" />
                      {exportingMode === 'temp-float32'
                        ? 'Streaming 30 m COG…'
                        : 'Calibrated Float32 GeoTIFF'}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#0c1016] text-[#e59a24] border border-[#252f3d]">
                      {aoiBbox ? '30 m AOI' : 'Scene .TIF'}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#9aa7b8] leading-snug">
                    32-bit IEEE float raster in EPSG:{item.properties['proj:epsg']} encoding
                    calibrated {rendered?.stats.unit ?? '°C'} values for QGIS &amp; ArcGIS.
                  </p>
                </button>

                {/* Raw 16-bit DN GeoTIFF */}
                <button
                  type="button"
                  disabled={!rendered || !rendered.primaryRawDn || exportingMode !== null}
                  onClick={() => void handleGeoTiffExport('raw-uint16')}
                  className="text-left p-3.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#252f3d] hover:border-[#e59a24]/60 transition disabled:opacity-40 cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[#eef2f6] flex items-center gap-1.5">
                      <FileSpreadsheet className="w-4 h-4 text-[#9aa7b8]" />
                      {exportingMode === 'raw-uint16'
                        ? 'Streaming 30 m COG…'
                        : '16-Bit Raw DN GeoTIFF'}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#0c1016] text-[#9aa7b8] border border-[#252f3d]">
                      {aoiBbox ? '30 m UINT16' : 'UINT16 .TIF'}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#9aa7b8] leading-snug">
                    Lossless 16-bit Digital Numbers with embedded UTM projection GeoKeys
                    (EPSG:{item.properties['proj:epsg']}).
                  </p>
                </button>

                {/* STAC GeoJSON */}
                <button
                  type="button"
                  onClick={() => exportStacGeoJson(item, rendered?.stats)}
                  className="text-left p-3.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#252f3d] hover:border-[#e59a24]/60 transition cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[#eef2f6] flex items-center gap-1.5">
                      <Code2 className="w-4 h-4 text-[#9aa7b8]" />
                      STAC Item + Stats GeoJSON
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#0c1016] text-[#9aa7b8] border border-[#252f3d]">
                      .GEOJSON
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#9aa7b8] leading-snug">
                    Complete STAC geometry, WRS-2 properties, S3 asset hrefs, and calculated thermal
                    statistics.
                  </p>
                </button>
              </div>
            </div>
          )}

          {tab === 'native' && (
            <div className="space-y-2.5">
              {isSentinel2Scene(item) ? (
                <>
                  <p className="text-xs text-[#9aa7b8]">
                    Download full-resolution (10 m visible / 20 m SWIR, float32 calibrated radiance in W/m²/sr/µm) Cloud-Optimised GeoTIFFs directly from{' '}
                    <code className="text-[#2dd4bf]">spiruel/sentinel2-nighttime-cogs</code> (Contains modified Copernicus Sentinel data 2025):
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        { key: 'blue' as BandKey, name: 'B02 (Blue)', info: '490 nm · 10 m' },
                        { key: 'green' as BandKey, name: 'B03 (Green)', info: '560 nm · 10 m' },
                        { key: 'red' as BandKey, name: 'B04 (Red)', info: '665 nm · 10 m' },
                        { key: 'nir08' as BandKey, name: 'B08 (NIR)', info: '842 nm · 10 m' },
                        { key: 'swir16' as BandKey, name: 'B11 (SWIR-1)', info: '1.61 µm · 20 m' },
                        { key: 'swir22' as BandKey, name: 'B12 (SWIR-2)', info: '2.19 µm · 20 m' },
                      ] as const
                    ).map(({ key, name, info }) => {
                      if (!item.assets?.[key]?.href) return null;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => void downloadNativeAsset(item, key)}
                          className="flex items-center justify-between text-left p-2.5 rounded-[2px] bg-[#112427]/60 hover:bg-[#163136] border border-[#2dd4bf]/35 hover:border-[#2dd4bf]/70 transition cursor-pointer"
                        >
                          <div>
                            <div className="text-xs font-semibold text-[#eef2f6]">{name}</div>
                            <div className="text-[10.5px] text-[#99f6e4]/80 font-mono">{info}</div>
                          </div>
                          <Download className="w-4 h-4 text-[#2dd4bf] shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <p className="text-xs text-[#9aa7b8]">
                    Download full-resolution (30m / 100m, ~65–110 MB per band) Cloud-Optimised GeoTIFFs
                    or calibration metadata directly from <code className="text-[#e59a24]">s3://usgs-landsat</code>{' '}
                    via zero-auth USGS presigning:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {bandKeys.map((key) => {
                      const s3Href = getS3AssetHref(item, key);
                      if (!s3Href) return null;
                      const meta = key === 'MTL.json' ? null : BAND_METADATA[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => void downloadNativeAsset(item, key)}
                          className="flex items-center justify-between text-left p-2.5 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] border border-[#252f3d] hover:border-[#e59a24]/60 transition cursor-pointer"
                        >
                          <div>
                            <div className="text-xs font-semibold text-[#eef2f6]">
                              {meta ? meta.name : 'MTL.json Calibration File'}
                            </div>
                            <div className="text-[10.5px] text-[#8c9aad] font-mono">
                              {meta ? `${meta.wavelength} (${meta.gsd})` : 'K1/K2 & Rescaling Constants'}
                            </div>
                          </div>
                          <Download className="w-4 h-4 text-[#e59a24] shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'code' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#c5d0de]">
                  Zero-Auth Python (<code className="text-[#e59a24]">rasterio</code> +{' '}
                  <code className="text-[#e59a24]">numpy</code>) Calibration Snippet
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#18202b] hover:bg-[#202a38] text-xs text-[#e59a24] border border-[#2b3646] cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Script'}</span>
                </button>
              </div>
              <pre className="p-3.5 rounded-[2px] bg-[#0a0d12] border border-[#252f3d] text-[11px] font-mono text-[#d6dce6] overflow-x-auto leading-relaxed">
                {pythonCode}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

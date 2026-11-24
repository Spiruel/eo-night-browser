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
import type {
  BandKey,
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
  exportCalibratedGeoTiff,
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

  if (!open || !item) return null;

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
        className="w-full max-w-2xl bg-[#141416] border border-[#36363c] rounded-[2px] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#0e0e10] border-b border-[#2a2a2e] flex items-center justify-between">
          <div>
            <h2 className="text-[13.5px] font-semibold text-[#f2f0eb] flex items-center gap-2">
              <Download className="w-4 h-4 text-[#5fe3c0]" />
              Export Nighttime Landsat Data
            </h2>
            <p className="text-[11px] font-mono text-[#8f8c86] mt-0.5">{item.id}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[2px] text-[#8f8c86] hover:text-[#f2f0eb] hover:bg-[#232327] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="flex border-b border-[#2a2a2e] bg-[#0e131a] px-4 gap-1 overflow-x-auto whitespace-nowrap">
          <button
            type="button"
            onClick={() => setTab('products')}
            className={`px-3 py-2.5 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              tab === 'products'
                ? 'border-[#5fe3c0] text-[#f2f0eb]'
                : 'border-transparent text-[#8f8c86] hover:text-[#dcd9d3]'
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
                ? 'border-[#5fe3c0] text-[#f2f0eb]'
                : 'border-transparent text-[#8f8c86] hover:text-[#dcd9d3]'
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
                ? 'border-[#5fe3c0] text-[#f2f0eb]'
                : 'border-transparent text-[#8f8c86] hover:text-[#dcd9d3]'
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
                <div className="p-2.5 border-l-2 border-[#5fe3c0] bg-[#1c1c1f] text-xs text-[#dcd9d3] flex items-center gap-2">
                  <Crop className="w-4 h-4 text-[#5fe3c0] shrink-0" />
                  <span>
                    Active AOI detected — GeoTIFF exports below will crop to your selected bounding box.
                  </span>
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
                  className="text-left p-3.5 rounded-[2px] bg-[#1c1c1f] hover:bg-[#26262a] border border-[#2a2a2e] hover:border-[#5fe3c0]/60 transition disabled:opacity-40 cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[#f2f0eb] flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-[#5fe3c0]" />
                      Annotated Map Snapshot
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#0e0e10] text-[#a6a29c] border border-[#2a2a2e]">
                      PNG
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#a6a29c] leading-snug">
                    1600×1080 publication image with °C/K colourbar legend, North arrow, scene stats,
                    and USGS metadata stamp.
                  </p>
                </button>

                {/* Calibrated Float32 GeoTIFF */}
                <button
                  type="button"
                  disabled={!rendered || !rendered.valuesGrid}
                  onClick={() =>
                    rendered &&
                    exportCalibratedGeoTiff({
                      item,
                      rendered,
                      mode: 'temp-float32',
                      aoiBbox,
                    })
                  }
                  className="text-left p-3.5 rounded-[2px] bg-[#1c1c1f] hover:bg-[#26262a] border border-[#2a2a2e] hover:border-[#5fe3c0]/60 transition disabled:opacity-40 cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[#f2f0eb] flex items-center gap-1.5">
                      <FileSpreadsheet className="w-4 h-4 text-[#5fe3c0]" />
                      Calibrated Float32 GeoTIFF
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#0e0e10] text-[#5fe3c0] border border-[#2a2a2e]">
                      .TIF ({aoiBbox ? 'AOI' : 'Scene'})
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#a6a29c] leading-snug">
                    32-bit IEEE float raster in EPSG:{item.properties['proj:epsg']} encoding
                    calibrated {rendered?.stats.unit ?? '°C'} values for QGIS &amp; ArcGIS.
                  </p>
                </button>

                {/* Raw 16-bit DN GeoTIFF */}
                <button
                  type="button"
                  disabled={!rendered || !rendered.primaryRawDn}
                  onClick={() =>
                    rendered &&
                    exportCalibratedGeoTiff({
                      item,
                      rendered,
                      mode: 'raw-uint16',
                      aoiBbox,
                    })
                  }
                  className="text-left p-3.5 rounded-[2px] bg-[#1c1c1f] hover:bg-[#26262a] border border-[#2a2a2e] hover:border-[#5fe3c0]/60 transition disabled:opacity-40 cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[#f2f0eb] flex items-center gap-1.5">
                      <FileSpreadsheet className="w-4 h-4 text-[#a6a29c]" />
                      16-Bit Raw DN GeoTIFF
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#0e0e10] text-[#a6a29c] border border-[#2a2a2e]">
                      UINT16 .TIF
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#a6a29c] leading-snug">
                    Lossless 16-bit Digital Numbers with embedded UTM projection GeoKeys
                    (EPSG:{item.properties['proj:epsg']}).
                  </p>
                </button>

                {/* STAC GeoJSON */}
                <button
                  type="button"
                  onClick={() => exportStacGeoJson(item, rendered?.stats)}
                  className="text-left p-3.5 rounded-[2px] bg-[#1c1c1f] hover:bg-[#26262a] border border-[#2a2a2e] hover:border-[#5fe3c0]/60 transition cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[#f2f0eb] flex items-center gap-1.5">
                      <Code2 className="w-4 h-4 text-[#a6a29c]" />
                      STAC Item + Stats GeoJSON
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] bg-[#0e0e10] text-[#a6a29c] border border-[#2a2a2e]">
                      .GEOJSON
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#a6a29c] leading-snug">
                    Complete STAC geometry, WRS-2 properties, S3 asset hrefs, and calculated thermal
                    statistics.
                  </p>
                </button>
              </div>
            </div>
          )}

          {tab === 'native' && (
            <div className="space-y-2.5">
              <p className="text-xs text-[#a6a29c]">
                Download full-resolution (30m / 100m, ~65–110 MB per band) Cloud-Optimised GeoTIFFs
                or calibration metadata directly from <code className="text-[#5fe3c0]">s3://usgs-landsat</code>{' '}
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
                      className="flex items-center justify-between text-left p-2.5 rounded-[2px] bg-[#1c1c1f] hover:bg-[#26262a] border border-[#2a2a2e] hover:border-[#5fe3c0]/60 transition cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#f2f0eb]">
                          {meta ? meta.name : 'MTL.json Calibration File'}
                        </div>
                        <div className="text-[10.5px] text-[#8f8c86] font-mono">
                          {meta ? `${meta.wavelength} (${meta.gsd})` : 'K1/K2 & Rescaling Constants'}
                        </div>
                      </div>
                      <Download className="w-4 h-4 text-[#5fe3c0] shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'code' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#d8d5cf]">
                  Zero-Auth Python (<code className="text-[#5fe3c0]">rasterio</code> +{' '}
                  <code className="text-[#5fe3c0]">numpy</code>) Calibration Snippet
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#1c1c1f] hover:bg-[#26262a] text-xs text-[#5fe3c0] border border-[#36363c] cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Script'}</span>
                </button>
              </div>
              <pre className="p-3.5 rounded-[2px] bg-[#0b0b0c] border border-[#2a2a2e] text-[11px] font-mono text-[#dcd9d3] overflow-x-auto leading-relaxed">
                {pythonCode}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

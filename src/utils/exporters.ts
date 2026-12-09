import {
  isSentinel2Scene,
  type BandKey,
  ColormapName,
  MtlCalibration,
  RasterStats,
  RenderedSceneOutput,
  StacItem,
  VisualizationPresetId,
} from '../types/landsat';
import { BAND_METADATA, VISUALIZATION_PRESETS } from '../constants/basemaps';
import { getColormapLut } from './colormaps';
import {
  getApiBase,
  USE_LIVE_API,
  getS3AssetHref,
  signS3UrlDirect,
} from '../services/stacService';
import { aoiBboxToPixelBounds, getSceneGeoExtent } from './projection';
import { dnToCelsius } from './calibration';
import { fetchNativeCogWindow } from '../services/deckRasterPipeline';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Exports a publication-grade 1600x1080 annotated PNG with thermal colorbar legend,
 * °C / K scale ticks, scene metadata badges, statistics summary, and North arrow.
 */
export function exportAnnotatedSnapshot(opts: {
  item: StacItem;
  rendered: RenderedSceneOutput;
  preset: VisualizationPresetId;
  colormap: ColormapName;
  minVal: number;
  maxVal: number;
  calibration: MtlCalibration;
}): void {
  const { item, rendered, preset, colormap, minVal, maxVal, calibration } = opts;
  const width = 1600;
  const height = 1080;

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, width, height);

  // Subtle grid background behind raster
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.25)';
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 84);
    ctx.lineTo(x, height - 108);
    ctx.stroke();
  }
  for (let y = 84; y < height - 108; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Header bar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, 84);
  ctx.strokeStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(0, 84);
  ctx.lineTo(width, 84);
  ctx.stroke();

  const presetMeta = VISUALIZATION_PRESETS[preset];
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px Inter, sans-serif';
  ctx.fillText(`NightSight, ${presetMeta.label}`, 32, 38);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '14px "IBM Plex Mono", monospace';
  const acqDate = new Date(item.properties.datetime).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const sunElev = item.properties['view:sun_elevation']?.toFixed(2) ?? 'N/A';
  const wrs = `${item.properties['landsat:wrs_path'] ?? '--'}/${item.properties['landsat:wrs_row'] ?? '--'}`;
  ctx.fillText(
    `SCENE: ${item.id}   |   ACQ: ${acqDate}   |   SUN ELEV: ${sunElev}° (NIGHT)   |   WRS-2: ${wrs}`,
    32,
    66
  );

  // Draw Raster fitted cleanly in main viewport
  const padX = 48;
  const topY = 104;
  const availW = width - padX * 2 - 260;
  const availH = height - topY - 124;

  const aspect = rendered.width / rendered.height;
  let drawW = availW;
  let drawH = drawW / aspect;
  if (drawH > availH) {
    drawH = availH;
    drawW = drawH * aspect;
  }
  const drawX = padX + (availW - drawW) / 2;
  const drawY = topY + (availH - drawH) / 2;

  ctx.drawImage(rendered.canvas, drawX, drawY, drawW, drawH);

  // Right Info & Legend Sidebar
  const panelX = width - 252;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(panelX, 84, 252, height - 192);
  ctx.strokeStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(panelX, 84);
  ctx.lineTo(panelX, height - 108);
  ctx.stroke();

  // North Arrow
  const naX = panelX + 126;
  const naY = 144;
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(naX, naY - 26);
  ctx.lineTo(naX + 14, naY + 12);
  ctx.lineTo(naX, naY + 3);
  ctx.lineTo(naX - 14, naY + 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 14px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', naX, naY + 32);
  ctx.textAlign = 'left';

  // Vertical Colorbar (if single band or fusion)
  const barX = panelX + 36;
  const barY = 210;
  const barW = 28;
  const barH = 340;
  const lut = getColormapLut(colormap);
  for (let py = 0; py < barH; py++) {
    const t = 1 - py / (barH - 1);
    const idx = Math.min(255, Math.max(0, Math.round(t * 255))) * 3;
    ctx.fillStyle = `rgb(${lut[idx]}, ${lut[idx + 1]}, ${lut[idx + 2]})`;
    ctx.fillRect(barX, barY + py, barW, 1);
  }
  ctx.strokeStyle = '#475569';
  ctx.strokeRect(barX, barY, barW, barH);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '13px "IBM Plex Mono", monospace';
  const unit = rendered.stats.unit;
  for (let step = 0; step <= 4; step++) {
    const frac = step / 4;
    const val = maxVal - frac * (maxVal - minVal);
    const ty = barY + frac * barH;
    const kText = unit === '°C' ? ` (${(val + 273.15).toFixed(0)} K)` : '';
    ctx.fillText(`${val.toFixed(1)} ${unit}${kText}`, barX + barW + 12, ty + 4);
  }

  // Scene Statistics block
  const statsY = 595;
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 12px Inter, sans-serif';
  ctx.fillText('SCENE STATISTICS', panelX + 24, statsY);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '13px "IBM Plex Mono", monospace';
  const lines = [
    `Min:    ${rendered.stats.min.toFixed(2)} ${unit}`,
    `P5:     ${rendered.stats.p5.toFixed(2)} ${unit}`,
    `Mean:   ${rendered.stats.mean.toFixed(2)} ${unit}`,
    `Median: ${rendered.stats.median.toFixed(2)} ${unit}`,
    `P95:    ${rendered.stats.p95.toFixed(2)} ${unit}`,
    `Max:    ${rendered.stats.max.toFixed(2)} ${unit}`,
    `StdDev: ${rendered.stats.stdDev.toFixed(2)} ${unit}`,
    `EPSG:   ${item.properties['proj:epsg'] ?? 'N/A'}`,
    `MTL:    ${calibration.loadedFromMtl ? 'Verified' : 'Default'}`,
  ];
  lines.forEach((line, idx) => {
    ctx.fillText(line, panelX + 24, statsY + 26 + idx * 24);
  });

  // Footer bar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, height - 108, width, 108);
  ctx.strokeStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(0, height - 108);
  ctx.lineTo(width, height - 108);
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '13px Inter, sans-serif';
  ctx.fillText(
    `Data Source: USGS Landsat Collection 2 Level-1 (${item.properties.platform}), Overview Resolution: ${rendered.width}×${rendered.height} px, Bounds: [${item.bbox.map((v) => v.toFixed(3)).join(', ')}]`,
    32,
    height - 64
  );
  ctx.fillStyle = '#64748b';
  ctx.font = '12px Inter, sans-serif';
  ctx.fillText(
    'Generated by NightSight (EO Nighttime Scene Browser — Landsat 8/9 & Sentinel-2A), Radiometric Calibration: Lλ = ML·Qcal + AL, T = K2 / ln(K1/Lλ + 1)',
    32,
    height - 34
  );

  out.toBlob((blob) => {
    if (blob) {
      triggerDownload(blob, `${item.id}_${preset}_snapshot.png`);
    }
  }, 'image/png');
}

/**
 * Writes a standards-compliant, uncompressed Little-Endian 16-bit Georeferenced GeoTIFF
 * (EPSG UTM projection tags: ModelPixelScaleTag, ModelTiepointTag, GeoKeyDirectoryTag)
 * compatible with QGIS, ArcGIS Pro, and rasterio.
 *
 * Supports exporting either calibrated Float32 °C or Int16 (°C * 100) / Uint16 Raw DN,
 * optionally cropped to the drawn AOI bounding box.
 */
export function exportCalibratedGeoTiff(opts: {
  item: StacItem;
  rendered: RenderedSceneOutput;
  mode: 'temp-float32' | 'raw-uint16';
  aoiBbox: [number, number, number, number] | null;
}): void {
  const { item, rendered, mode, aoiBbox } = opts;
  const extent = getSceneGeoExtent(item);
  const fullW = rendered.width;
  const fullH = rendered.height;

  const crop = aoiBbox
    ? aoiBboxToPixelBounds(aoiBbox, item, fullW, fullH)
    : { minCol: 0, maxCol: fullW - 1, minRow: 0, maxRow: fullH - 1 };

  const minCol = crop ? crop.minCol : 0;
  const maxCol = crop ? crop.maxCol : fullW - 1;
  const minRow = crop ? crop.minRow : 0;
  const maxRow = crop ? crop.maxRow : fullH - 1;

  const outW = maxCol - minCol + 1;
  const outH = maxRow - minRow + 1;

  const isFloat = mode === 'temp-float32' && rendered.valuesGrid !== null;
  const bytesPerPixel = isFloat ? 4 : 2;
  const bitsPerSample = isFloat ? 32 : 16;
  const sampleFormat = isFloat ? 3 : 1; // 3 = IEEE float, 1 = unsigned int
  const pixelByteLen = outW * outH * bytesPerPixel;

  const scaleX = extent ? extent.totalWidthMeters / fullW : 0.001;
  const scaleY = extent ? extent.totalHeightMeters / fullH : 0.001;
  const tieX = extent ? extent.originX + minCol * scaleX : item.bbox[0];
  const tieY = extent ? extent.originY - minRow * scaleY : item.bbox[3];
  const epsg = extent ? extent.epsg : 4326;
  const modelType = extent ? 1 : 2; // 1 = Projected CRS, 2 = Geographic CRS

  // Prepare IFD tags (sorted strictly by tag ID ascending per TIFF 6.0 spec)
  // 14 tags total:
  // 256 ImageWidth, 257 ImageLength, 258 BitsPerSample, 259 Compression,
  // 262 PhotometricInterpretation, 273 StripOffsets, 277 SamplesPerPixel,
  // 278 RowsPerStrip, 279 StripByteCounts, 339 SampleFormat,
  // 33550 ModelPixelScaleTag, 33922 ModelTiepointTag, 34735 GeoKeyDirectoryTag
  const numTags = 13;
  const headerSize = 8;
  const ifdOffset = headerSize;
  const ifdSize = 2 + numTags * 12 + 4;
  // Align extra tag values & pixel data to 8-byte boundary (required for Float32Array & TIFF alignment)
  const extraDataStart = Math.ceil((ifdOffset + ifdSize) / 8) * 8;

  // Extra array data sizes:
  // ModelPixelScaleTag: 3 doubles = 24 bytes
  // ModelTiepointTag: 6 doubles = 48 bytes
  // GeoKeyDirectoryTag: 16 shorts = 32 bytes (header + 3 keys: GTModelType, GTRasterType, Projected/GeographicCSType)
  const scaleOff = extraDataStart;
  const tieOff = scaleOff + 24;
  const geoKeyOff = tieOff + 48;
  const pixelDataOff = geoKeyOff + 32;

  const totalSize = pixelDataOff + pixelByteLen;
  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);

  // Little-endian TIFF header ("II", 42, IFD offset = 8)
  view.setUint8(0, 0x49);
  view.setUint8(1, 0x49);
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);

  let pos = ifdOffset;
  view.setUint16(pos, numTags, true);
  pos += 2;

  const writeTag = (tag: number, type: number, count: number, valueOrOffset: number) => {
    view.setUint16(pos, tag, true);
    view.setUint16(pos + 2, type, true);
    view.setUint32(pos + 4, count, true);
    if (type === 3 && count === 1) {
      view.setUint16(pos + 8, valueOrOffset, true);
      view.setUint16(pos + 10, 0, true);
    } else {
      view.setUint32(pos + 8, valueOrOffset, true);
    }
    pos += 12;
  };

  // TIFF Types: 3=SHORT, 4=LONG, 12=DOUBLE
  writeTag(256, 4, 1, outW); // ImageWidth
  writeTag(257, 4, 1, outH); // ImageLength
  writeTag(258, 3, 1, bitsPerSample); // BitsPerSample
  writeTag(259, 3, 1, 1); // Compression = None
  writeTag(262, 3, 1, 1); // PhotometricInterpretation = BlackIsZero
  writeTag(273, 4, 1, pixelDataOff); // StripOffsets
  writeTag(277, 3, 1, 1); // SamplesPerPixel
  writeTag(278, 4, 1, outH); // RowsPerStrip
  writeTag(279, 4, 1, pixelByteLen); // StripByteCounts
  writeTag(339, 3, 1, sampleFormat); // SampleFormat
  writeTag(33550, 12, 3, scaleOff); // ModelPixelScaleTag
  writeTag(33922, 12, 6, tieOff); // ModelTiepointTag
  writeTag(34735, 3, 16, geoKeyOff); // GeoKeyDirectoryTag

  // Next IFD = 0
  view.setUint32(pos, 0, true);

  // ModelPixelScaleTag (3 doubles)
  view.setFloat64(scaleOff, scaleX, true);
  view.setFloat64(scaleOff + 8, scaleY, true);
  view.setFloat64(scaleOff + 16, 0, true);

  // ModelTiepointTag (6 doubles: i, j, k, x, y, z)
  view.setFloat64(tieOff, 0, true);
  view.setFloat64(tieOff + 8, 0, true);
  view.setFloat64(tieOff + 16, 0, true);
  view.setFloat64(tieOff + 24, tieX, true);
  view.setFloat64(tieOff + 32, tieY, true);
  view.setFloat64(tieOff + 40, 0, true);

  // GeoKeyDirectoryTag (16 uint16s)
  const csKeyId = modelType === 1 ? 3072 : 2048; // ProjectedCSTypeGeoKey or GeographicTypeGeoKey
  const geoKeys = [
    1, 1, 0, 3, // Header: version 1.1.0, 3 keys
    1024, 0, 1, modelType, // GTModelTypeGeoKey
    1025, 0, 1, 1, // GTRasterTypeGeoKey = PixelIsArea
    csKeyId, 0, 1, epsg, // EPSG code
  ];
  geoKeys.forEach((v, idx) => {
    view.setUint16(geoKeyOff + idx * 2, v, true);
  });

  // Write pixel data
  if (isFloat && rendered.valuesGrid) {
    const outArr = new Float32Array(buf, pixelDataOff, outW * outH);
    for (let r = 0; r < outH; r++) {
      const srcRow = (minRow + r) * fullW;
      const dstRow = r * outW;
      for (let c = 0; c < outW; c++) {
        const val = rendered.valuesGrid[srcRow + minCol + c];
        outArr[dstRow + c] = Number.isFinite(val) ? val : -9999;
      }
    }
  } else if (rendered.primaryRawDn) {
    const outArr = new Uint16Array(buf, pixelDataOff, outW * outH);
    for (let r = 0; r < outH; r++) {
      const srcRow = (minRow + r) * fullW;
      const dstRow = r * outW;
      for (let c = 0; c < outW; c++) {
        outArr[dstRow + c] = rendered.primaryRawDn[srcRow + minCol + c];
      }
    }
  }

  const suffix = mode === 'temp-float32' ? 'calibrated_C_float32' : 'raw_DN_uint16';
  const cropTag = aoiBbox ? '_AOI' : '';
  triggerDownload(
    new Blob([buf], { type: 'image/tiff' }),
    `${item.id}_${suffix}${cropTag}.tif`
  );
}

/**
 * Streams native 30 m (or finest-pyramid) COG tiles for an AOI via `@developmentseed/geotiff`
 * and exports a georeferenced Float32 °C or lossless UInt16 DN GeoTIFF.
 * Falls back transparently to `exportCalibratedGeoTiff` if no AOI or Range fetch is unavailable.
 */
export async function exportNative30mGeoTiff(opts: {
  item: StacItem;
  rendered: RenderedSceneOutput;
  preset: VisualizationPresetId;
  calibration: MtlCalibration;
  mode: 'temp-float32' | 'raw-uint16';
  aoiBbox: [number, number, number, number] | null;
}): Promise<{ isNative30m: boolean; width: number; height: number }> {
  const { item, rendered, preset, calibration, mode, aoiBbox } = opts;
  if (!aoiBbox) {
    exportCalibratedGeoTiff({ item, rendered, mode, aoiBbox: null });
    return { isNative30m: false, width: rendered.width, height: rendered.height };
  }

  const bandKey: BandKey =
    preset === 'thermal-b11'
      ? 'lwir12'
      : preset === 'swir-b7-osint' || preset === 'swir-fire'
        ? 'swir22'
        : preset === 'true-color'
          ? 'red'
          : 'lwir11';

  const win = await fetchNativeCogWindow(item, bandKey, aoiBbox, 1536).catch(() => null);
  if (!win || win.data.length === 0) {
    exportCalibratedGeoTiff({ item, rendered, mode, aoiBbox });
    return { isNative30m: false, width: rendered.width, height: rendered.height };
  }

  const outW = win.width;
  const outH = win.height;
  const isThermal = bandKey === 'lwir11' || bandKey === 'lwir12';
  const isFloat = mode === 'temp-float32' && isThermal;
  const bytesPerPixel = isFloat ? 4 : 2;
  const bitsPerSample = isFloat ? 32 : 16;
  const sampleFormat = isFloat ? 3 : 1;
  const pixelByteLen = outW * outH * bytesPerPixel;

  const numTags = 13;
  const ifdOffset = 8;
  const ifdSize = 2 + numTags * 12 + 4;
  // Align extra tag values & pixel data to 8-byte boundary (required for Float32Array & TIFF alignment)
  const scaleOff = Math.ceil((ifdOffset + ifdSize) / 8) * 8;
  const tieOff = scaleOff + 24;
  const geoKeyOff = tieOff + 48;
  const pixelDataOff = geoKeyOff + 32;

  const buf = new ArrayBuffer(pixelDataOff + pixelByteLen);
  const view = new DataView(buf);
  view.setUint8(0, 0x49);
  view.setUint8(1, 0x49);
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);

  let pos = ifdOffset;
  view.setUint16(pos, numTags, true);
  pos += 2;
  const writeTag = (tag: number, type: number, count: number, valueOrOffset: number) => {
    view.setUint16(pos, tag, true);
    view.setUint16(pos + 2, type, true);
    view.setUint32(pos + 4, count, true);
    if (type === 3 && count === 1) {
      view.setUint16(pos + 8, valueOrOffset, true);
      view.setUint16(pos + 10, 0, true);
    } else {
      view.setUint32(pos + 8, valueOrOffset, true);
    }
    pos += 12;
  };

  writeTag(256, 4, 1, outW);
  writeTag(257, 4, 1, outH);
  writeTag(258, 3, 1, bitsPerSample);
  writeTag(259, 3, 1, 1);
  writeTag(262, 3, 1, 1);
  writeTag(273, 4, 1, pixelDataOff);
  writeTag(277, 3, 1, 1);
  writeTag(278, 4, 1, outH);
  writeTag(279, 4, 1, pixelByteLen);
  writeTag(339, 3, 1, sampleFormat);
  writeTag(33550, 12, 3, scaleOff);
  writeTag(33922, 12, 6, tieOff);
  writeTag(34735, 3, 16, geoKeyOff);
  view.setUint32(pos, 0, true);

  view.setFloat64(scaleOff, win.scaleX, true);
  view.setFloat64(scaleOff + 8, win.scaleY, true);
  view.setFloat64(scaleOff + 16, 0, true);

  view.setFloat64(tieOff, 0, true);
  view.setFloat64(tieOff + 8, 0, true);
  view.setFloat64(tieOff + 16, 0, true);
  view.setFloat64(tieOff + 24, win.tieX, true);
  view.setFloat64(tieOff + 32, win.tieY, true);
  view.setFloat64(tieOff + 40, 0, true);

  const modelType = win.epsg === 4326 ? 2 : 1;
  const csKeyId = modelType === 1 ? 3072 : 2048;
  const geoKeys = [1, 1, 0, 3, 1024, 0, 1, modelType, 1025, 0, 1, 1, csKeyId, 0, 1, win.epsg];
  geoKeys.forEach((v, idx) => view.setUint16(geoKeyOff + idx * 2, v, true));

  if (isFloat) {
    const bandNum: 10 | 11 = bandKey === 'lwir12' ? 11 : 10;
    const outArr = new Float32Array(buf, pixelDataOff, outW * outH);
    for (let i = 0; i < outW * outH; i++) {
      const dn = win.data[i];
      if (dn === 0) {
        outArr[i] = -9999;
      } else {
        const c = dnToCelsius(dn, bandNum, calibration);
        outArr[i] = Number.isFinite(c) ? c : -9999;
      }
    }
  } else {
    const outArr = new Uint16Array(buf, pixelDataOff, outW * outH);
    outArr.set(win.data.subarray(0, outW * outH));
  }

  const resTag = win.isNative30m ? '_30m' : '';
  const suffix = isFloat ? `calibrated_C_float32${resTag}` : `raw_${bandKey}_uint16${resTag}`;
  triggerDownload(
    new Blob([buf], { type: 'image/tiff' }),
    `${item.id}_${suffix}_AOI.tif`
  );
  return { isNative30m: win.isNative30m, width: outW, height: outH };
}

export function exportStacGeoJson(item: StacItem, stats?: RasterStats): void {
  const payload = {
    type: 'FeatureCollection',
    features: [
      {
        ...item,
        properties: {
          ...item.properties,
          nightsight_stats: stats ?? null,
        },
      },
    ],
  };
  triggerDownload(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/geo+json' }),
    `${item.id}_stac.geojson`
  );
}

export function getFullBandDownloadUrl(item: StacItem, bandKey: BandKey | 'MTL.json'): string | null {
  if (isSentinel2Scene(item)) {
    if (bandKey === 'MTL.json') return null;
    const href = item.assets?.[bandKey]?.href;
    return href && href.startsWith('http') ? href : null;
  }
  const s3Url = getS3AssetHref(item, bandKey);
  if (!s3Url) return null;
  if (!USE_LIVE_API && bandKey === 'MTL.json') {
    return `https://landsatlook.usgs.gov/dynamic-tiler/scenes/${encodeURIComponent(item.id)}_MTL.json`;
  }
  const ext = bandKey === 'MTL.json' ? 'MTL.json' : `${BAND_METADATA[bandKey].name.split(' ')[0]}.TIF`;
  const filename = `${item.id}_${ext}`;
  return `${getApiBase()}/api/s3-asset?s3Url=${encodeURIComponent(s3Url)}&download=${encodeURIComponent(filename)}`;
}

export async function downloadNativeAsset(
  item: StacItem,
  bandKey: BandKey | 'MTL.json'
): Promise<void> {
  if (isSentinel2Scene(item)) {
    const direct = getFullBandDownloadUrl(item, bandKey);
    if (direct) window.open(direct, '_blank', 'noopener');
    return;
  }
  const s3Url = getS3AssetHref(item, bandKey);
  if (!s3Url) return;
  if (USE_LIVE_API || bandKey === 'MTL.json') {
    const direct = getFullBandDownloadUrl(item, bandKey);
    if (direct) window.open(direct, '_blank', 'noopener');
    return;
  }
  const signed = await signS3UrlDirect(s3Url);
  window.open(signed, '_blank', 'noopener');
}

export function generatePythonScript(item: StacItem, calibration: MtlCalibration): string {
  const [w, s, e, n] = item.bbox.map((v) => v.toFixed(4));

  if (isSentinel2Scene(item)) {
    const b03Url =
      item.assets?.green?.href ??
      `https://huggingface.co/datasets/spiruel/sentinel2-nighttime-cogs/resolve/main/${item.id}/B03.tif`;
    const b12Url =
      item.assets?.swir22?.href ??
      `https://huggingface.co/datasets/spiruel/sentinel2-nighttime-cogs/resolve/main/${item.id}/B12.tif`;
    return `# Reproducible ESA Sentinel-2A Nighttime Radiance Script
# Scene: ${item.id} (${item.properties.datetime})
# Source: ESA Sentinel-2A Dec 2025 Night-Time Campaign (orthorectified float32 COGs)
# Attribution: Contains modified Copernicus Sentinel data 2025

import numpy as np
import rasterio
from rasterio.windows import from_bounds

# Direct zero-auth Cloud-Optimised GeoTIFF URLs (HTTP Range streaming)
URL_B03_10M = "${b03Url}"
URL_B12_20M = "${b12Url}"

# Scene bounding box [west, south, east, north] in EPSG:4326
BBOX = (${w}, ${s}, ${e}, ${n})

def read_radiance_overview(cog_url: str, max_dim: int = 1024) -> np.ndarray:
    """Stream a decimated overview directly from the remote COG (no full download)."""
    with rasterio.open(cog_url) as src:
        scale = min(1.0, max_dim / max(src.width, src.height))
        out_h = max(1, int(src.height * scale))
        out_w = max(1, int(src.width * scale))
        arr = src.read(1, out_shape=(out_h, out_w)).astype(np.float32)
        # ESA orthorectified nighttime COGs use nodata = 65535.0
        arr[arr > 60000.0] = np.nan
        return arr

vis_b03 = read_radiance_overview(URL_B03_10M)   # 10 m Visible Green (W/m²/sr/µm)
swir_b12 = read_radiance_overview(URL_B12_20M)  # 20 m SWIR-2 2.19 µm (W/m²/sr/µm)

print(f"B03 (10m VIS)  p50={np.nanpercentile(vis_b03, 50):.4f}, p98={np.nanpercentile(vis_b03, 98):.4f}, max={np.nanmax(vis_b03):.3f} W/m²/sr/µm")
print(f"B12 (20m SWIR) p50={np.nanpercentile(swir_b12, 50):.4f}, p98={np.nanpercentile(swir_b12, 98):.4f}, max={np.nanmax(swir_b12):.3f} W/m²/sr/µm")
`;
  }

  const b10S3 = getS3AssetHref(item, 'lwir11') ?? 's3://usgs-landsat/..._B10.TIF';
  return `# Reproducible Nighttime Landsat Calibration Script
# Scene: ${item.id} (${item.properties.datetime})
# Sun Elevation: ${item.properties['view:sun_elevation']?.toFixed(2)}° (Ascending Nighttime Pass)

import json, urllib.request
import numpy as np
import rasterio

# 1. Query USGS LandsatLook STAC for this nighttime scene
stac_query = {
    "collections": ["landsat-c2l1"],
    "bbox": [${w}, ${s}, ${e}, ${n}],
    "query": {
        "view:sun_elevation": {"lt": 0},
        "platform": {"in": ["LANDSAT_8", "LANDSAT_9"]}
    }
}

# 2. Presign USGS S3 COG URL without AWS credentials via USGS dynamic-tiler
s3_b10 = "${b10S3}"
req = urllib.request.Request(
    "https://landsatlook.usgs.gov/dynamic-tiler/sign",
    data=json.dumps({"urls": [s3_b10]}).encode(),
    headers={"Content-Type": "application/json"},
)
signed_b10 = json.loads(urllib.request.urlopen(req).read().decode())["signed_urls"][0]

# 3. Stream COG directly with Rasterio & convert B10 DN -> Brightness Temperature (°C)
ML = ${calibration.radianceMult[10]}
AL = ${calibration.radianceAdd[10]}
K1 = ${calibration.k1[10]}
K2 = ${calibration.k2[10]}

with rasterio.open(signed_b10) as src:
    dn = src.read(1).astype(np.float32)
    mask = dn > 0
    radiance = np.where(mask, ML * dn + AL, np.nan)
    temp_kelvin = K2 / np.log((K1 / radiance) + 1.0)
    temp_celsius = temp_kelvin - 273.15
    print(f"Nighttime Temp Range: {np.nanmin(temp_celsius):.2f}°C to {np.nanmax(temp_celsius):.2f}°C")
`;
}

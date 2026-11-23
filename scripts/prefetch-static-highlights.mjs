import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as GeoTIFF from 'geotiff';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const HIGHLIGHTS_TS = path.join(ROOT_DIR, 'src', 'constants', 'highlights.ts');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'static-cache');
const COG_DIR = path.join(OUT_DIR, 'cog');

const USGS_STAC_SEARCH_URL = 'https://landsatlook.usgs.gov/stac-server/search';
const USGS_SIGN_URL = 'https://landsatlook.usgs.gov/dynamic-tiler/sign';

const NIGHT_BANDS = ['lwir11', 'lwir12', 'swir22', 'swir16', 'nir08'];
const DAY_BANDS = ['red', 'green', 'blue', 'swir22', 'swir16', 'lwir11'];

async function extractSceneIds() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  if (onlyArg) {
    return onlyArg
      .slice('--only='.length)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const src = await fs.readFile(HIGHLIGHTS_TS, 'utf8');
  const ids = new Set();
  for (const m of src.matchAll(/(?:sceneId|comparePartnerSceneId):\s*'([^']+)'/g)) {
    ids.add(m[1]);
  }
  return Array.from(ids);
}

async function fetchStacItems(ids) {
  const resp = await fetch(USGS_STAC_SEARCH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      collections: ['landsat-c2l1'],
      ids,
      limit: ids.length,
    }),
  });
  if (!resp.ok) {
    throw new Error(`USGS STAC lookup failed (${resp.status}): ${await resp.text()}`);
  }
  const data = await resp.json();
  return data.features ?? [];
}

async function signS3Batch(s3Urls) {
  const resp = await fetch(USGS_SIGN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ urls: s3Urls }),
  });
  if (!resp.ok) {
    throw new Error(`USGS sign failed (${resp.status}): ${await resp.text()}`);
  }
  const json = await resp.json();
  return json.signed_urls ?? [];
}

function getTrimmedPrefixLength(buffer, chosenImg) {
  const fd = chosenImg.fileDirectory;
  const offsets = fd.TileOffsets ?? fd.StripOffsets;
  const counts = fd.TileByteCounts ?? fd.StripByteCounts;
  if (!offsets || !counts || offsets.length === 0) return buffer.byteLength;

  let maxEnd = 0;
  for (let i = 0; i < offsets.length; i++) {
    const end = Number(offsets[i]) + Number(counts[i]);
    if (end > maxEnd) maxEnd = end;
  }
  return maxEnd > 0 ? Math.min(buffer.byteLength, maxEnd + 4096) : buffer.byteLength;
}

async function cacheBandOverview(item, bandKey, signedUrl) {
  const outFile = path.join(COG_DIR, `${item.id}_${bandKey}.tif`);
  try {
    const stat = await fs.stat(outFile);
    if (stat.size > 16384) return { bandKey, bytes: stat.size, cached: true };
  } catch {
    // Not cached yet
  }

  const maxBytes = 1_650_000;
  const resp = await fetch(signedUrl, {
    headers: { Range: `bytes=0-${maxBytes - 1}` },
  });
  if (!resp.ok && resp.status !== 206) {
    throw new Error(`S3 Range fetch failed (${resp.status}) for ${item.id} ${bandKey}`);
  }
  const ab = await resp.arrayBuffer();

  // Keep complete prefix covering the highest-resolution IFD that fits (typically IFD 3)
  let trimmedLength = ab.byteLength;
  try {
    const tiff = await GeoTIFF.fromArrayBuffer(ab);
    const count = await tiff.getImageCount();
    for (let idx = 0; idx < count; idx++) {
      const img = await tiff.getImage(idx);
      const fd = img.fileDirectory;
      const offsets = fd.TileOffsets ?? fd.StripOffsets;
      const counts = fd.TileByteCounts ?? fd.StripByteCounts;
      if (!offsets || !counts || offsets.length === 0) continue;
      let maxEnd = 0;
      for (let i = 0; i < offsets.length; i++) {
        const end = Number(offsets[i]) + Number(counts[i]);
        if (end > maxEnd) maxEnd = end;
      }
      if (maxEnd <= ab.byteLength) {
        trimmedLength = getTrimmedPrefixLength(ab, img);
        break;
      }
    }
  } catch {
    // Fall back to full 1.65 MB prefix
  }

  const slice = Buffer.from(ab, 0, trimmedLength);
  await fs.writeFile(outFile, slice);
  return { bandKey, bytes: slice.byteLength, cached: false };
}

async function main() {
  await fs.mkdir(COG_DIR, { recursive: true });
  const ids = await extractSceneIds();
  console.log(`Prefetching ${ids.length} USGS STAC highlight scenes for static Pages bundle...`);

  const items = await fetchStacItems(ids);
  if (items.length === 0) {
    throw new Error('Zero STAC items returned from USGS');
  }

  // Strip unused non-needed metadata stays intact; save full STAC items for client-side search & projection
  await fs.writeFile(
    path.join(OUT_DIR, 'stac-highlights.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), items }, null, 2)
  );
  console.log(`Saved stac-highlights.json (${items.length} items)`);

  // Collect all S3 band URLs to presign in a single batch
  const tasks = [];
  for (const item of items) {
    const isDay = (item.properties?.['view:sun_elevation'] ?? 0) > 10;
    const bands = isDay ? DAY_BANDS : NIGHT_BANDS;
    for (const bandKey of bands) {
      const s3Href = item.assets?.[bandKey]?.alternate?.s3?.href;
      if (s3Href) {
        tasks.push({ item, bandKey, s3Href });
      }
    }
  }

  let totalBytes = 0;
  // Sign and download in clean batches
  const SIGN_BATCH = 25;
  for (let i = 0; i < tasks.length; i += SIGN_BATCH) {
    const chunk = tasks.slice(i, i + SIGN_BATCH);
    const signedUrls = await signS3Batch(chunk.map((c) => c.s3Href));
    // Fetch 6 files concurrently per wave
    for (let j = 0; j < chunk.length; j += 6) {
      const wave = chunk.slice(j, j + 6);
      const res = await Promise.all(
        wave.map((t, k) => cacheBandOverview(t.item, t.bandKey, signedUrls[j + k]))
      );
      for (const r of res) totalBytes += r.bytes;
    }
  }

  console.log(
    `Static cache ready: ${tasks.length} band overviews (${(totalBytes / 1024 / 1024).toFixed(1)} MB) in public/static-cache`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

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

const ALL_BANDS = [
  'lwir11',
  'lwir12',
  'swir22',
  'swir16',
  'nir08',
  'red',
  'green',
  'blue',
];

const DAY_COMPANION_BANDS = [
  'red',
  'green',
  'blue',
  'lwir11',
  'swir22',
  'swir16',
];

async function extractHighlightsConfig() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const src = await fs.readFile(HIGHLIGHTS_TS, 'utf8');

  if (onlyArg) {
    const ids = onlyArg
      .slice('--only='.length)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return { ids, centers: [], isFiltered: true };
  }

  const ids = new Set();
  for (const m of src.matchAll(/(?:sceneId|comparePartnerSceneId):\s*'([^']+)'/g)) {
    ids.add(m[1]);
  }

  const centers = [];
  for (const m of src.matchAll(/center:\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]/g)) {
    const lon = Number(m[1]);
    const lat = Number(m[2]);
    // Deduplicate clusters within ~1.2 deg so multi-stage themes share 1 daytime companion
    const dup = centers.some(
      (c) => Math.abs(c[0] - lon) < 1.2 && Math.abs(c[1] - lat) < 1.2
    );
    if (!dup) centers.push([lon, lat]);
  }

  return { ids: Array.from(ids), centers, isFiltered: false };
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

async function findDaytimeCompanionForCenter(center) {
  const [cx, cy] = center;
  const resp = await fetch(USGS_STAC_SEARCH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      collections: ['landsat-c2l1'],
      bbox: [cx - 0.12, cy - 0.12, cx + 0.12, cy + 0.12],
      limit: 6,
      query: {
        'view:sun_elevation': { gt: 20 },
        platform: { in: ['LANDSAT_8', 'LANDSAT_9'] },
      },
    }),
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  const list = data.features ?? [];
  if (list.length === 0) return null;
  list.sort(
    (a, b) =>
      (a.properties?.['eo:cloud_cover'] ?? 50) -
      (b.properties?.['eo:cloud_cover'] ?? 50)
  );
  return list[0];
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

function getMaxEndForImage(img) {
  const fd = img.fileDirectory;
  const offsets = fd.TileOffsets ?? fd.StripOffsets;
  const counts = fd.TileByteCounts ?? fd.StripByteCounts;
  if (!offsets || !counts || offsets.length === 0) return Infinity;
  let maxEnd = 0;
  for (let i = 0; i < offsets.length; i++) {
    const end = Number(offsets[i]) + Number(counts[i]);
    if (end > maxEnd) maxEnd = end;
  }
  return maxEnd;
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

  // Target IFD 3 (~975x990) so all 8 bands remain compact (~300 KB optical/SWIR, ~1.3 MB thermal)
  let trimmedLength = ab.byteLength;
  try {
    const tiff = await GeoTIFF.fromArrayBuffer(ab);
    const count = await tiff.getImageCount();
    const startIdx = count > 3 ? 3 : 0;
    for (let idx = startIdx; idx < count; idx++) {
      const img = await tiff.getImage(idx);
      const maxEnd = getMaxEndForImage(img);
      if (maxEnd > 0 && maxEnd <= ab.byteLength) {
        trimmedLength = Math.min(ab.byteLength, maxEnd + 4096);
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
  const { ids, centers, isFiltered } = await extractHighlightsConfig();
  console.log(`Prefetching ${ids.length} USGS STAC highlight scenes...`);

  const highlightItems = await fetchStacItems(ids);
  if (highlightItems.length === 0) {
    throw new Error('Zero STAC items returned from USGS');
  }

  const byId = new Map(highlightItems.map((it) => [it.id, it]));
  const companionIds = new Set();

  if (!isFiltered && centers.length > 0) {
    console.log(
      `Matching clear daytime companion scenes for ${centers.length} regions...`
    );
    const companions = await Promise.all(
      centers.map((c) => findDaytimeCompanionForCenter(c))
    );
    for (const c of companions) {
      if (c && !byId.has(c.id)) {
        byId.set(c.id, c);
        companionIds.add(c.id);
      }
    }
  }

  const allItems = Array.from(byId.values());
  await fs.writeFile(
    path.join(OUT_DIR, 'stac-highlights.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), items: allItems }, null, 2)
  );
  console.log(
    `Saved stac-highlights.json (${highlightItems.length} highlights + ${companionIds.size} daytime companions = ${allItems.length} scenes)`
  );

  const tasks = [];
  for (const item of allItems) {
    const bands = companionIds.has(item.id) ? DAY_COMPANION_BANDS : ALL_BANDS;
    for (const bandKey of bands) {
      const s3Href = item.assets?.[bandKey]?.alternate?.s3?.href;
      if (s3Href) {
        tasks.push({ item, bandKey, s3Href });
      }
    }
  }

  let totalBytes = 0;
  const SIGN_BATCH = 25;
  for (let i = 0; i < tasks.length; i += SIGN_BATCH) {
    const chunk = tasks.slice(i, i + SIGN_BATCH);
    const signedUrls = await signS3Batch(chunk.map((c) => c.s3Href));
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

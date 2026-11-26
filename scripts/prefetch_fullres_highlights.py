"""Cut native-resolution (30 m) COG crops around each highlight for GitHub Pages.

These let the GPU layer stream full-resolution imagery straight from github.io
when the workers.dev proxy is blocked. Run after prefetch-static-highlights.mjs,
which writes the stac-highlights.json this reads:

    uv run --no-project --with rasterio python scripts/prefetch_fullres_highlights.py

Existing crops are kept; pass --force to rebuild them.
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import rasterio
from rasterio.io import MemoryFile
from rasterio.shutil import copy as rio_copy
from rasterio.warp import transform as warp_transform
from rasterio.warp import transform_bounds
from rasterio.windows import Window

ROOT = Path(__file__).resolve().parent.parent
HIGHLIGHTS_TS = ROOT / "src" / "constants" / "highlights.ts"
STAC_JSON = ROOT / "public" / "static-cache" / "stac-highlights.json"
OUT_DIR = ROOT / "public" / "static-cache" / "fullres"
SIGN_URL = "https://landsatlook.usgs.gov/dynamic-tiler/sign"

CROP_KM = 50.0
# Daytime companions back the "Landsat auto composite" compare view.
COMPANION_BANDS = ["red", "green", "blue"]

# Mirrors getPresetBandComposite in src/services/deckRasterPipeline.ts.
PRESET_BANDS = {
    "thermal-b10": ["lwir11"],
    "thermal-b11": ["lwir12"],
    "split-window": ["lwir11", "lwir12"],
    "swir-b7-osint": ["swir22"],
    "swir-fire": ["swir22", "swir16", "nir08"],
    "swir-thermal-fusion": ["lwir11", "swir22", "swir16"],
    "true-color": ["red", "green", "blue"],
}

GDAL_ENV = {
    "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".TIF,.tif",
    "GDAL_HTTP_MULTIRANGE": "YES",
    "GDAL_HTTP_MERGE_CONSECUTIVE_RANGES": "YES",
    "GDAL_HTTP_MAX_RETRY": "3",
    "GDAL_HTTP_RETRY_DELAY": "1",
}


def field(block: str, name: str) -> str | None:
    m = re.search(rf"\b{name}:\s*'([^']+)'", block)
    return m.group(1) if m else None


def parse_highlights() -> list[dict]:
    src = HIGHLIGHTS_TS.read_text()
    body = src[src.index("HIGHLIGHT_PINS") :]
    pins = []
    for block in re.split(r"\n  \{\n", body)[1:]:
        scene_id = field(block, "sceneId")
        center = re.search(r"center:\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", block)
        if not scene_id or not center:
            continue
        pins.append(
            {
                "id": field(block, "id"),
                "sceneId": scene_id,
                "preset": field(block, "preset"),
                "comparePreset": field(block, "comparePreset"),
                "partnerSceneId": field(block, "comparePartnerSceneId"),
                "partnerPreset": field(block, "comparePartnerPreset"),
                "center": (float(center.group(1)), float(center.group(2))),
            }
        )
    return pins


def point_in_geometry(lon: float, lat: float, geometry: dict | None) -> bool:
    if not geometry:
        return False
    polys = (
        [geometry["coordinates"]]
        if geometry["type"] == "Polygon"
        else geometry["coordinates"] if geometry["type"] == "MultiPolygon" else []
    )
    for poly in polys:
        ring = poly[0]
        inside = False
        for i in range(len(ring)):
            x1, y1 = ring[i][:2]
            x2, y2 = ring[i - 1][:2]
            if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
                inside = not inside
        if inside:
            return True
    return False


def plan_crops(pins: list[dict], items: dict[str, dict]) -> dict[tuple[str, tuple], set[str]]:
    """Map (sceneId, center) -> bands to crop."""
    plan: dict[tuple[str, tuple], set[str]] = {}

    def add(scene_id: str | None, center: tuple, bands: list[str]) -> None:
        if scene_id and scene_id in items and bands:
            plan.setdefault((scene_id, center), set()).update(bands)

    pinned_ids = {p["sceneId"] for p in pins} | {p["partnerSceneId"] for p in pins if p["partnerSceneId"]}
    for p in pins:
        add(p["sceneId"], p["center"], PRESET_BANDS.get(p["preset"], []))
        add(p["sceneId"], p["center"], PRESET_BANDS.get(p["comparePreset"], []))
        add(p["partnerSceneId"], p["center"], PRESET_BANDS.get(p["partnerPreset"] or "true-color", []))
        for item_id, item in items.items():
            if item_id not in pinned_ids and point_in_geometry(*p["center"], item.get("geometry")):
                add(item_id, p["center"], COMPANION_BANDS)
    return plan


def sign(urls: list[str]) -> list[str]:
    req = urllib.request.Request(
        SIGN_URL,
        data=json.dumps({"urls": urls}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.load(resp)["signed_urls"]


def s3_href(item: dict, band: str) -> str | None:
    asset = item.get("assets", {}).get(band) or {}
    return (asset.get("alternate") or {}).get("s3", {}).get("href")


def crop_window(src, center: tuple) -> Window:
    xs, ys = warp_transform("EPSG:4326", src.crs, [center[0]], [center[1]])
    col, row = ~src.transform * (xs[0], ys[0])
    half = CROP_KM * 1000 / 2 / abs(src.transform.a)
    col0 = max(0, int(col - half))
    row0 = max(0, int(row - half))
    col1 = min(src.width, int(col + half))
    row1 = min(src.height, int(row + half))
    return Window(col0, row0, col1 - col0, row1 - row0)


def write_crop(signed_url: str, center: tuple, out_file: Path) -> tuple[int, list[float]]:
    with rasterio.Env(**GDAL_ENV), rasterio.open(f"/vsicurl/{signed_url}") as src:
        win = crop_window(src, center)
        data = src.read(1, window=win)
        profile = {
            "driver": "GTiff",
            "width": int(win.width),
            "height": int(win.height),
            "count": 1,
            "dtype": data.dtype,
            "crs": src.crs,
            "transform": src.window_transform(win),
            "nodata": src.nodata,
        }
        bbox = list(transform_bounds(src.crs, "EPSG:4326", *rasterio.windows.bounds(win, src.transform)))
    tmp = out_file.with_suffix(".tmp.tif")
    with MemoryFile() as mem:
        with mem.open(**profile) as dst:
            dst.write(data, 1)
        with mem.open() as staged:
            rio_copy(
                staged,
                tmp,
                driver="COG",
                COMPRESS="DEFLATE",
                PREDICTOR="2",
                LEVEL="9",
                BLOCKSIZE="256",
                OVERVIEW_RESAMPLING="AVERAGE",
            )
    tmp.replace(out_file)
    return out_file.stat().st_size, bbox


def main() -> None:
    force = "--force" in sys.argv
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    items = {it["id"]: it for it in json.loads(STAC_JSON.read_text())["items"]}
    pins = parse_highlights()
    plan = plan_crops(pins, items)

    manifest_path = OUT_DIR / "manifest.json"
    old = json.loads(manifest_path.read_text())["scenes"] if manifest_path.exists() and not force else {}

    tasks = []
    scenes: dict[str, dict] = {}
    for (scene_id, center), bands in sorted(plan.items()):
        if scene_id in scenes:
            # One crop per scene; the first highlight that uses it sets the area.
            scenes[scene_id]["pendingBands"] |= bands
            continue
        scenes[scene_id] = {"center": center, "pendingBands": set(bands)}
    for scene_id, info in scenes.items():
        for band in sorted(info["pendingBands"]):
            out_file = OUT_DIR / f"{scene_id}_{band}.tif"
            prev = old.get(scene_id)
            if out_file.exists() and prev and band in prev["bands"]:
                continue
            href = s3_href(items[scene_id], band)
            if href:
                tasks.append((scene_id, band, href, info["center"], out_file))

    print(f"Full-res crops: {sum(len(s['pendingBands']) for s in scenes.values())} planned, {len(tasks)} to fetch")

    results: dict[tuple[str, str], tuple[int, list[float]]] = {}
    for i in range(0, len(tasks), 8):
        chunk = tasks[i : i + 8]
        signed = sign([t[2] for t in chunk])
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = {
                pool.submit(write_crop, url, t[3], t[4]): t for t, url in zip(chunk, signed)
            }
            for fut, t in futures.items():
                size, bbox = fut.result()
                results[(t[0], t[1])] = (size, bbox)
                print(f"  {t[0]} {t[1]}: {size / 1e6:.1f} MB")

    manifest_scenes = {}
    for scene_id, info in scenes.items():
        bands = [b for b in sorted(info["pendingBands"]) if (OUT_DIR / f"{scene_id}_{b}.tif").exists()]
        if not bands:
            continue
        bbox = next((results[(scene_id, b)][1] for b in bands if (scene_id, b) in results), None)
        if bbox is None:
            bbox = old.get(scene_id, {}).get("bbox")
        manifest_scenes[scene_id] = {"bands": bands, "bbox": [round(v, 5) for v in bbox]}

    manifest_path.write_text(
        json.dumps(
            {
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "cropKm": CROP_KM,
                "scenes": manifest_scenes,
            },
            indent=2,
        )
    )
    keep = {f"{sid}_{b}.tif" for sid, info in manifest_scenes.items() for b in info["bands"]}
    for stale in OUT_DIR.glob("*.tif"):
        if stale.name not in keep:
            stale.unlink()
            print(f"  removed unused {stale.name}")
    total = sum(p.stat().st_size for p in OUT_DIR.glob("*.tif"))
    print(f"Full-res cache ready: {len(manifest_scenes)} scenes, {total / 1e6:.0f} MB in {OUT_DIR}")


if __name__ == "__main__":
    main()

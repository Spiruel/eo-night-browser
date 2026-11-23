# Seeing the Dark Side of Earth: Why Landsat Nighttime Imagery Is Invisible in Most Browsers — and How NightSight Unlocks It

**Live App:** [NightSight — Open-Source Landsat Nighttime Imagery Browser](https://spiruel.github.io/landsat-night-browser/)

Every 16 days (every 8 days with Landsat 8 and Landsat 9 operating together), USGS/NASA satellites acquire medium-resolution imagery on **ascending nighttime passes** (`view:sun_elevation < 0°`). At night, reflected sunlight drops to zero: specular rooftops, dry soil, and sunlit cloud tops disappear, turning **`30 m` Shortwave Infrared (`SWIR 1.6 µm & 2.2 µm`)** into a razor-sharp detector of `> 400 °C` radiant heat—active wildfire fronts, volcanic fissures, industrial flares, offshore rigs, and wartime strikes—while **`100 m` Thermal Infrared (`TIRS 10.9 µm & 12.0 µm`)** exposes subtle surface heat islands, power-plant cooling ponds, and smoldering burn scars without solar heating clutter.

Yet despite over a decade of public Landsat 8/9 acquisitions stored free on AWS (`s3://usgs-landsat`), almost nobody explores nighttime Landsat in a web browser. Why? Because nighttime data breaks nearly every assumption built into standard Earth observation portals.

---

## Why Standard Satellite Viewers Hide (or Crash on) Nighttime Landsat

### 1. There Is No Level-2 Product at Night
Most modern cloud-native catalogs and web viewers (Microsoft Planetary Computer `landsat-c2-l2`, Element84 Earth Search L2 collections, and default public portal presets) serve **Collection 2 Level-2** Surface Reflectance and Surface Temperature products. Generating Level-2 Surface Temperature requires daytime solar illumination and coordinated optical inputs (such as NDVI-based surface emissivity). As a result, ascending nighttime acquisitions stop at **Collection 2 Level-1 (`L1GT` / `L1TP`)** in `landsat-c2l1`—meaning **Level-2-only portals contain zero nighttime scenes**.

### 2. The `cloud_cover = -1` Trap (and Dynamic Tiler Crashes)
Because CFMask cloud detection cannot score optical reflectance in total darkness, USGS assigns `CLOUD_COVER = -1` and often omits standard `eo:cloud_cover` in nighttime STAC metadata:
- Any search UI with a default `Cloud Cover < 20%` slider either silently filters out every nighttime pass or treats `-1` inconsistently.
- Even on USGS’s own STAC API (`landsatlook.usgs.gov`), requesting dynamic preview tiles (`/dynamic-tiler/scenes/{id}/tiles/...`) for nighttime items returns **`HTTP 500 {"detail":"'eo:cloud_cover'"}`**, while direct `https://landsatlook.usgs.gov/data/...` GeoTIFF links redirect (`302`) behind USGS ERS login.

### 3. Pitch-Black RGB Thumbnails & Uncalibrated 16-Bit Thermal Grids
Standard true-color (`B4-B3-B2`) composites are completely dark after sunset, making browse galleries look broken. Meanwhile, `B10` and `B11` ship as raw 16-bit Level-1 Digital Numbers (`DN`). Without parsing each scene’s `_MTL.json` radiometric multipliers and Planck constants (`K1`, `K2`) and applying per-scene dynamic percentile stretching (`P2–P98`), a volcanic eruption or nighttime wildfire renders as a flat gray rectangle.

### 4. Sentinel-2 Can’t Help Here Either
Could Sentinel-2 fill the gap? An audit of the global Sentinel-2 STAC archive confirms two hard physics and mission limits: Sentinel-2’s MSI payload has **no thermal infrared bands**, and ESA acquires imagery solely on daytime descending orbits (`view:sun_elevation < 0°` returns only 28 dark-current calibration test frames captured on `2017-06-26` over the Southern Ocean). **Landsat 8 & 9 OLI/TIRS remain the only open global `30 m–100 m` archive capturing Earth’s night side.**

---

## How NightSight Compares to Existing Open-Source Tools

| Project | Focus | Gap for Nighttime Landsat Browsing |
| --- | --- | --- |
| [`sentinel-hub/EOBrowser`](https://github.com/sentinel-hub/EOBrowser) | Official Copernicus / EO Browser frontend (inspired NightSight's `Search / Visualize / Compare / Pins` UX) | Designed around Sentinel Hub backend & daytime L2/custom evalscripts rather than zero-auth USGS `landsat-c2l1` nighttime browsing. |
| [`AstroDigital/libra`](https://github.com/AstroDigital/libra) | Open-source Landsat-8 browser & downloader | Pre-COG download manager built around daytime optical scenes. |
| [`Esri/imagery-exploration-apps`](https://github.com/Esri/imagery-exploration-apps) / [`Esri-Landsat-Viewer`](https://github.com/richiecarmichael/Esri-Landsat-Viewer) | ArcGIS Living Atlas `Landsat/MS` explorers | Daytime multispectral focus without ascending L1 `_MTL.json` thermal calibration + Day/Night split comparison. |
| [`radiantearth/stac-browser`](https://github.com/radiantearth/stac-browser) | General STAC metadata explorer (powers `landsatlook.usgs.gov`) | Metadata & footprint explorer rather than calibrated `B10/B11` thermal + `SWIR` pixel inspector & comparator. |
| [`Kongstad/sat-data-viewer`](https://github.com/Kongstad/sat-data-viewer) | React/Vite Planetary Computer viewer | Targets `landsat-c2-l2` (zero nighttime scenes). |
| **NightSight** (this repo) | Dedicated open-source Landsat 8/9 nocturnal thermal & SWIR browser | **Zero-auth COG overview streaming**, live `_MTL.json` Planck calibration, **Catmull-Rom `4×4` bicubic upsampling**, Day/Night split compare, and GeoTIFF/Python export right in the browser. |

---

## How NightSight Works Under the Hood

1. **Zero-Credential COG Overview Streaming:** Searches USGS `landsat-c2l1` (2013–2026) filtered by solar elevation (`view:sun_elevation < 0°`), presigns `s3://usgs-landsat/...` URLs via USGS’s CORS-open `/dynamic-tiler/sign` endpoint, and fetches only the first **~1.65 MB** (`IFD 3`) or **~5.8 MB** HD (`IFD 2`) via HTTP `Range` requests through a lightweight 140-line Cloudflare Worker proxy—never downloading 1 GB full-scene bundles just to inspect a thermal plume.
2. **In-Browser Radiometric Calibration & Catmull-Rom Bicubic Upsampling:** Parses each scene’s `_MTL.json` in `utils/calibration.ts`, resamples `100 m` TIRS (`B10`/`B11`) and `30 m` SWIR (`B7`/`B6`) using separable **$4 \times 4$ Catmull-Rom bicubic interpolation** (`Bicubic (Smooth 2×)` toggleable to `Nearest`), preserves nodata edges on tilted WRS-2 swaths without halo artifacts, and pairs crisp isotherms with MapLibre GL rendering.
3. **Interactive Exploration & Export:** Hover anywhere on a scene for live `°C / K / °F` and radiance (`W/m²·sr·µm`), sweep between nighttime thermal imagery and daytime Esri/Landsat optical passes, isolate **AOI Histograms**, or export **1600×1080 Annotated PNGs**, **Float32 Calibrated GeoTIFFs**, and **reproducible Python (`rasterio`) scripts**.

---

## Highlighted Case Studies Ready to Explore

- **Bordeaux Wildfire Progression (July–August 2026):** 4-stage sequence tracking the Médoc / Le Porge forest fire from pre-fire baseline (`2026-07-16`), `103.5 °C` peak firestorm (`2026-07-24`), and containment (`2026-08-01`) to the daytime post-fire burn scar (`2026-08-07`).
- **Ukraine Conflict & Infrastructure (2022–2023):** Nocturnal SWIR/TIRS observations over the Nova Kakhovka strike (`2022-07-11`), Black Sea *Boyko Towers* offshore gas platforms (`2022-07-02`), Southern Donetsk frontline fires (`2023-08-26`), and Zaporizhzhia NPP cooling ponds beside the drained reservoir (`2023-08-17`).
- **Global Volcanoes, Heat Islands & Gas Flares:** Kīlauea, Mount Etna, Reykjanes/Grindavík, Las Vegas, Los Angeles, Basra gas flares, plus dynamic **Pan & Search** anywhere on Earth across the 2013–2026 Landsat archive.

Try it live at **[https://spiruel.github.io/landsat-night-browser/](https://spiruel.github.io/landsat-night-browser/)** or self-host straight from this repository.

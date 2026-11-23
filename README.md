# NightSight — Landsat Nighttime Imagery Browser

A **Sentinel Hub EO Browser-inspired** web application for discovering, visualizing, calibrating, comparing, and exporting **Landsat 8 & 9 Nighttime Imagery** (ascending orbit passes, `view:sun_elevation < 0°`) over **Esri Basemaps**.

---

## Why NightSight? (And Why Existing Browsers Fail at Night)

During research across open-source EO catalogs and viewers, we found three systemic reasons why nighttime Landsat imagery is notoriously inaccessible:

1. **Level-2 Cloud Catalogs Have 0 Nighttime Scenes:**
   - **Element84 Earth Search** (`earth-search.aws.element84.com`) and **Microsoft Planetary Computer** (`landsat-c2-l2`) only index Landsat Collection 2 Level-2 (Surface Reflectance & Surface Temperature) for Landsat 8/9, which has **0 nighttime scenes** because USGS's Level-2 pipeline requires daytime optical bands (`sun_elevation > 0`) to compute ASTER NDVI surface emissivity.
   - **USGS LandsatLook (`landsatlook.usgs.gov/stac-server`)** *does* index **204,592+ nighttime scenes** under Collection `landsat-c2l1` (Level-1 TOA Radiance), right up to today.
2. **USGS's Official Dynamic Tiler Crashes on Nighttime Scenes:**
   - Querying `https://landsatlook.usgs.gov/dynamic-tiler/scenes/{id}/tiles/...` on any nighttime scene fails with **HTTP 500 `{"detail":"'eo:cloud_cover'"}`** because nighttime STAC items omit `eo:cloud_cover`.
   - Direct HTTPS data links (`landsatlook.usgs.gov/data/...`) return HTTP `302` redirects to `ers.cr.usgs.gov` login.
3. **NightSight's Zero-Auth COG Architecture:**
   - Queries `landsat-c2l1` on USGS STAC with `view:sun_elevation < 0`.
   - Presigns `s3://usgs-landsat/...` asset URLs without AWS credentials via `POST https://landsatlook.usgs.gov/dynamic-tiler/sign`.
   - Streams only the first **~1.6 MB** (or **~5.8 MB** in HD mode) of each Cloud-Optimized GeoTIFF via HTTP `Range: bytes=0-...`, which captures the TIFF header, all IFD directories, and complete internal pyramid overviews (`IFD 3` at ~954×973 px or `IFD 2` at ~1908×1946 px).
   - Decodes 16-bit rasters directly in the browser with `geotiff.js` and converts Digital Numbers to Brightness Temperature (**°C / K**) using each scene's `MTL.json` radiometric rescaling and Planck `K1`/`K2` constants.

---

## GitHub Competitive Landscape

| Project | Repository | Comparison vs. NightSight |
| --- | --- | --- |
| **Sentinel Hub EO Browser** | [`sinergise/eo-browser3`](https://github.com/sinergise/eo-browser3) | Industry-standard UX for satellite discovery, presets, and swipe comparison; requires Sentinel Hub account & focuses on daytime L2 products. |
| **Esri Landsat Explorer** | [`Esri/imagery-exploration-apps`](https://github.com/Esri/imagery-exploration-apps) / [`vannizhang/imagery-explorer-apps`](https://github.com/vannizhang/imagery-explorer-apps) | Built on ArcGIS JS SDK & Living Atlas `Landsat/MS`; standard UI omits ascending nighttime thermal calibration. |
| **STAC Browser** | [`radiantearth/stac-browser`](https://github.com/radiantearth/stac-browser) | Official Vue STAC catalog explorer (powers `landsatlook.usgs.gov`); lacks thermal `MTL.json` calibration, split-window math, and Day/Night swipe. |
| **sat-data-viewer** | [`Kongstad/sat-data-viewer`](https://github.com/Kongstad/sat-data-viewer) | React + Vite Planetary Computer viewer (`landsat-c2-l2`), which contains zero nighttime L8/L9 scenes. |
| **TiTiler & MapLibre COG** | [`developmentseed/titiler`](https://github.com/developmentseed/titiler), [`geomatico/maplibre-cog-protocol`](https://github.com/geomatico/maplibre-cog-protocol) | Core dynamic COG tiling & client-side `geotiff.js` rendering building blocks. |

---

## Features

- **EO Browser-Style 3-Tab Dock (`Discover` / `Results` / `Visualize`):**
  - Filter by Orbit / Sun Elevation (`Night Only < 0°`, `Night + Twilight < 10°`, `Daytime > 15°`, `All`), Date Range, Satellite (`Landsat 9` / `Landsat 8`), and WRS-2 Path/Row.
  - **Nighttime Hotspots Quick-Jump Gallery:** Bordeaux / Médoc Wildfire '26 (2026 Case Study), Kīlauea Volcano, Las Vegas Urban Heat Island, Basra Oil & Gas Flares, Mount Etna, Reykjanes Peninsula (Iceland), Los Angeles Basin, and English Channel / Dungeness.
  - **2026 Bordeaux / Médoc Wildfire Case Study:** Guided 4-stage narrative dock covering pre-fire baseline (`2026-07-16`), peak nocturnal firestorm (`2026-07-24` L9, `103.5 °C` B10 & saturated `65,535 DN` SWIR B7), split-screen night fire vs. cloudless `2026-08-07` daytime burn scar juxtaposition, and `2026-08-01` containment.
- **Copernicus-Style Top-Right Layers & Basemap Control:**
  - Instant `Imagery On / Hidden` toggle, `Hold to Peek` (or `Spacebar`) basemap inspection, opacity slider, `Place Labels & Borders` above/below imagery ordering, scene footprint visibility (`Active / All / Hidden`), and 2×2 Esri Basemap switcher (`Dark Gray`, `World Imagery`, `Topographic`, `Ocean`).
- **Nighttime Spectral & Calibration Presets:**
  - `Thermal B10 (10.9 µm)` & `Thermal B11 (12.0 µm)` Brightness Temperature (°C / K)
  - `Split-Window Thermal Diff (B10 − B11)` (Δ°C)
  - `SWIR Nighttime Fire & Gas Flare (B7-B6-B5)` (30m high-temp anomalies)
  - `SWIR + Thermal Fusion (B7-B6-B10)`
  - `Custom Band Math / RGB Script` (user-selectable RGB bands or `(A − B)/(A + B)` index)
- **Interactive Analysis Tools:**
  - **Day vs. Night Split-Screen Swipe Slider** with 1-click **Auto-Match Daytime** optical scene lookup.
  - **Live Pixel Inspector HUD** (`Lat/Lon`, `EPSG`, `DN`, `Radiance`, `°C / K / °F`) + click-to-pin thermal comparison markers.
  - **AOI Bounding Box Tool**, 48-bin live temperature histogram, **Auto-Stretch (P2–P98)**, and **Temperature Threshold Anomaly Masking** with $\text{km}^2$ area calculation.
- **Export Hub:**
  - 1600×1080 **Annotated PNG Snapshot** with colorbar legend, °C/K ticks, North arrow, and metadata stamp.
  - **Calibrated Float32 GeoTIFF (°C)** and **16-Bit Raw DN GeoTIFF** (georeferenced in native UTM EPSG, automatically cropped if an AOI box is drawn).
  - Direct presigned downloads for full-resolution USGS COGs (`B10`–`B2`, `MTL.json`).
  - Reproducible **Python (`rasterio` + `numpy`)** calibration script generator.

---

## Quickstart

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

Build for production:

```bash
npm run build
npm run preview
```

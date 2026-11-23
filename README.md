# NightSight — Open-Source Landsat Nighttime Imagery Browser

An **open-source, Copernicus / Sentinel Hub EO Browser-inspired** geospatial web application for discovering, radiometrically calibrating, comparing, and exporting **Landsat 8 & 9 Nighttime Imagery** (ascending orbit passes, `view:sun_elevation < 0°`) over **Esri Basemaps**.

> **Release Notes & Deep Dive:** Read [**Why Landsat Nighttime Imagery Is Invisible in Most Browsers — and How NightSight Unlocks It**](BLOGPOST.md) or launch the live app at **[`https://spiruel.github.io/landsat-night-browser/`](https://spiruel.github.io/landsat-night-browser/)**.

---

## Why NightSight Is Open Source (No Public Alternative Exists)

Across open-source web GIS catalogs and cloud EO portals, **no existing public browser provides interactive access to calibrated nighttime Landsat imagery** without logins, backend tilers, or desktop GIS tooling. NightSight is open source so researchers, OSINT analysts, fire responders, educators, and the wider public can freely explore what Earth's night side reveals:

1. **Zero Solar Clutter in Shortwave Infrared (`SWIR 1.6 µm & 2.2 µm`):**
   With zero reflected sunlight (`view:sun_elevation < 0°`), specular rooftops, dry sand, and clouds disappear into pitch black. Every bright `SWIR` pixel at night is an unambiguous radiant thermal emission source (`> 400 °C` active wildfires, conflict/depot fires, offshore gas platforms, industrial flares, or volcanic vents).
2. **True Thermal Inertia Without Solar Heating (`TIRS 10.9 µm & 12.0 µm`):**
   Daytime thermal infrared is dominated by solar surface heating. Ascending nighttime TIRS isolates true heat capacity and active heat discharge — exposing nuclear cooling ponds (such as Zaporizhzhia NPP beside the drained Kakhovka Reservoir), urban heat island gradients, coastal industrial plumes, and smoldering burn perimeters.
3. **30 m – 100 m Structural Detail vs. 375 m – 1,000 m Fire Sensors:**
   Standard public fire maps (VIIRS at `375 m`, MODIS and Sentinel-3 SLSTR at `1,000 m`) collapse entire facilities into single blurry pixels. Landsat resolves individual offshore platforms (Black Sea *Boyko Towers*), fuel depots, industrial complexes, and forest firefronts at **30 m** (SWIR) and **100 m** (TIRS resampled to 30 m).

### Why Existing Browsers Fail on Nighttime Landsat

1. **Level-2 Cloud Catalogs Have 0 Nighttime Scenes:**
   - **Element84 Earth Search** (`earth-search.aws.element84.com`), **Microsoft Planetary Computer** (`landsat-c2-l2`), and public **Sentinel Hub / Copernicus Browser** instances focus on Landsat Collection 2 Level-2 (`landsat-c2-l2`), which contains **0 nighttime scenes** because the Level-2 surface reflectance & temperature pipeline requires daytime optical bands (`sun_elevation > 0`) to compute ASTER NDVI surface emissivity.
   - **USGS LandsatLook (`landsatlook.usgs.gov/stac-server`)** *does* index **204,592+ nighttime scenes** under Collection `landsat-c2l1` (Level-1 TOA Radiance).
2. **USGS's Official Dynamic Tiler Crashes on Nighttime Scenes:**
   - Requesting `/dynamic-tiler/scenes/{id}/tiles/...` on nighttime Landsat items fails with **HTTP 500 `{"detail":"'eo:cloud_cover'"}`** because nighttime STAC items omit `eo:cloud_cover`.
   - Direct HTTPS asset links (`landsatlook.usgs.gov/data/...`) return HTTP `302` redirects to `ers.cr.usgs.gov` authentication.
3. **NightSight's Zero-Auth Client-Side COG Pipeline:**
   - Searches `landsat-c2l1` on USGS STAC with `view:sun_elevation < 0`.
   - Presigns `s3://usgs-landsat/...` asset URLs without AWS credentials via `POST https://landsatlook.usgs.gov/dynamic-tiler/sign`.
   - Streams only the first **~1.6 MB** (or **~5.8 MB** in HD mode) of each Cloud-Optimized GeoTIFF via HTTP `Range: bytes=0-...`, decoding internal overview pyramids (`IFD 3` / `IFD 2`) in the browser with `geotiff.js`.
   - Converts Digital Numbers to Brightness Temperature (**°C / K**) using each scene's `MTL.json` radiometric rescaling and Planck `K1`/`K2` constants at interactive speeds.

---

## What About Sentinel-2 Nighttime Scenes?

During development we audited the global **Sentinel-2** STAC archive (`sentinel-2-l1c` and `sentinel-2-l2a` on Element84 Earth Search) to check whether Sentinel-2 nighttime scenes could also be added:

- **No Thermal Sensor:** Sentinel-2 MSI covers `0.44 µm – 2.19 µm` (VNIR + SWIR) only; it carries **no thermal infrared bands** to observe ambient land/water temperatures or subtle `< 400 °C` thermal anomalies at night.
- **No Nighttime Acquisitions:** ESA acquires Sentinel-2 exclusively on descending daytime passes (~10:30 local solar time) and powers down the optical payload on ascending night orbits.
- **Catalog Audit Proof:** Querying `view:sun_elevation < 0` across the entire Sentinel-2 archive returns only **28 tiles** per processing level (`56` items across L1C+L2A) — every single one from a dark-current calibration test on **`2017-06-26`** over the Southern Ocean (`53°S–58°S`), containing only dark sensor noise.

Because Sentinel-2 has zero usable nighttime imagery, **Landsat 8 & 9 OLI/TIRS** serve as the uniquely irreplaceable open medium-resolution nighttime thermal + SWIR archive.

---

## GitHub Competitive Landscape

| Project | Repository | Comparison vs. NightSight |
| --- | --- | --- |
| **Copernicus / Sentinel Hub EO Browser** | [`sentinel-hub/EOBrowser`](https://github.com/sentinel-hub/EOBrowser) | Inspiration for NightSight's 4-tab layout (`Search`, `Visualize`, `Compare`, `Pins`), Theme + Highlights cards, Date Stepper, Split/Opacity Compare, and right-edge Controls; cloud catalog focuses on daytime L2. |
| **Esri Landsat Explorer** | [`Esri/imagery-exploration-apps`](https://github.com/Esri/imagery-exploration-apps) / [`vannizhang/imagery-explorer-apps`](https://github.com/vannizhang/imagery-explorer-apps) | Built on ArcGIS JS SDK & Living Atlas `Landsat/MS`; standard UI omits ascending nighttime thermal calibration. |
| **STAC Browser** | [`radiantearth/stac-browser`](https://github.com/radiantearth/stac-browser) | Official Vue STAC catalog explorer (powers `landsatlook.usgs.gov`); lacks thermal `MTL.json` calibration, split-window math, and Day/Night compare. |
| **sat-data-viewer** | [`Kongstad/sat-data-viewer`](https://github.com/Kongstad/sat-data-viewer) | React + Vite Planetary Computer viewer (`landsat-c2-l2`), which contains zero nighttime L8/L9 scenes. |
| **TiTiler & MapLibre COG** | [`developmentseed/titiler`](https://github.com/developmentseed/titiler), [`geomatico/maplibre-cog-protocol`](https://github.com/geomatico/maplibre-cog-protocol) | Core dynamic COG tiling & client-side `geotiff.js` rendering building blocks. |

---

## Features & Themes

- **Copernicus EO Browser-Aligned 4-Tab Sidebar (`Search`, `Visualize`, `Compare`, `Pins`):**
  - **Search (`Theme` + `Highlights` | `Search` + `Results`):** Curated themes with uniform Highlight cards (`Thumbnail`, `Date`, `Lat/Lon | Zoom`, `⇄ Add to compare`, expandable telemetry/description accordion) plus full USGS STAC search by Orbit (`Night Only < 0°`, `Night + Twilight`, `Daytime > 15°`, `All`), Date Range, Platform (`Landsat 9`/`Landsat 8`), and WRS-2 Path/Row.
  - **Curated Themes Included:**
    - **Wildfires & Thermal Hotspots (Bordeaux ’26):** 4-stage summer 2026 Le Porge / Médoc progression (`2026-07-16` pre-fire baseline, `2026-07-24` peak `103.5 °C` / saturated SWIR firestorm, `2026-08-01` smoldering containment, and `2026-08-07` daytime optical burn scar).
    - **Ukraine Conflict & Infrastructure (2022–2023):** Verified nocturnal Landsat 8 captures across the Nova Kakhovka strike (`2022-07-11`, `43.3 °C` B10 / `34,420 DN` SWIR B7), Northwestern Black Sea *"Boyko Towers"* offshore gas platforms (`2022-07-02`), Southern Donetsk frontline fires (`2023-08-26`, `50.6 °C` B10 / `32,705 DN` SWIR B7), and Zaporizhzhia NPP cooling pond vs. drained Kakhovka Reservoir (`2023-08-17`).
    - **Volcanic Lava & Fissure Activity:** Kīlauea Caldera, Mount Etna, Reykjanes / Grindavík.
    - **Urban Heat Islands & Corridors:** Las Vegas Valley, Los Angeles Metropolitan Basin.
    - **Gas Flares & Coastal Energy:** Basra Oil & Gas Flares, Dungeness & English Channel.
  - **Visualize:** `< YYYY-MM-DD >` chronological Date Stepper, 6-icon Header Toolbar (`Pin`, `Effects`/`Layers`, `Compare`, `Zoom`, `Hide`, `Share` permalink), 7 spectral presets (`Thermal B10`, `Thermal B11`, `Split-Window B10 − B11`, `SWIR Fire B7-B6-B5`, `SWIR + Thermal Fusion`, `True Color`, `Custom Band Math / RGB Script`), scientific colormaps, `Auto-Stretch (P2–P98)`, **Catmull-Rom `4×4` Bicubic Upsampling** (with `Nearest` toggle, matching Copernicus Browser), and `Anomaly Threshold Mask` (°C / km²).
  - **Compare:** Copernicus **Split** curtain & **Opacity** fade modes pairing active nighttime scenes with Esri Day Satellite, auto-matched USGS daytime Landsat passes, dual spectral views, or saved Pins.
  - **Pins:** Persistent (`localStorage`) bookmarked scenes & visualization states with inline rename, zoom, compare, and 1-click `Compare all`.
- **Top-Right `Layers` + Right-Edge `Controls` Rail:**
  - `Imagery On / Hidden`, `Hold to Peek` (or hold `Spacebar`), `Place Labels & Borders` z-ordering, Scene Outlines (`Active / All / Hidden`), 2×2 Esri Basemap selector (`Dark Gray`, `World Imagery`, `Topographic`, `Ocean`), and right-edge `AOI Box`, `POI Thermal Pin`, `Histogram` card toggle, `Download/Export`, `HD` toggle, and `Info` guide.
- **Export Hub:**
  - 1600×1080 **Annotated PNG Snapshot**, **Calibrated Float32 GeoTIFF (°C)**, **16-Bit Raw DN GeoTIFF** (automatically cropped to AOI when active), direct presigned full-res USGS COG downloads (`B10`–`B2`, `MTL.json`), STAC GeoJSON metadata, and **Python (`rasterio` + `numpy`)** calibration script generator.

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

---

## Deploying Statically to GitHub Pages (`spiruel.github.io`)

NightSight supports **100% static GitHub Pages deployment** (using the workflow template in [`docs/github-pages-workflow.yml`](docs/github-pages-workflow.yml)):

1. **Pre-Cached Highlight COGs (Zero CORS / Zero Backend Required):**
   - USGS LandsatLook's `/stac-server/search` and `usgs-landsat.s3.us-west-2.amazonaws.com` S3 buckets omit wildcard CORS headers, whereas `/dynamic-tiler/scenes/{id}_MTL.json` and `/dynamic-tiler/sign` return `Access-Control-Allow-Origin: *`.
   - Running `npm run build:pages` executes `scripts/prefetch-static-highlights.mjs` at CI build time, pre-caching all STAC Highlight metadata (`public/static-cache/stac-highlights.json`) and trimmed COG overview pyramids (`public/static-cache/cog/*.tif`) directly inside the static `dist/` bundle while pulling `MTL.json` calibration live from USGS.
   - All 15 Highlight scenes (Bordeaux Wildfire '26, Ukraine Conflict '22–'23, Kīlauea, Etna, Reykjanes, Las Vegas, Los Angeles, Basra, Dungeness), date stepping, Day/Night Compare, Pins, AOI Histogram, and PNG/GeoTIFF/Python exports work statically on **`https://spiruel.github.io/landsat-night-browser/`**.
2. **Optional Free Edge Proxy for Arbitrary Global STAC Search (`cloudflare-worker/`):**
   - To also enable live arbitrary viewport STAC queries anywhere on Earth directly on GitHub Pages, deploy the included Cloudflare Worker:
     ```bash
     cd cloudflare-worker && npx wrangler deploy
     ```
   - Set GitHub Actions repository variable `VITE_API_BASE_URL` to your Worker URL and re-run the Pages workflow.
   - Note: GitHub Pages on Free plans requires the repository visibility to be **Public** (Settings → Pages → Source: **GitHub Actions**).

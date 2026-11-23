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

### 3. EarthExplorer’s Solid-Black Browse Overlays & the ~1 GB Blind Download Lottery
To be completely accurate: **you *can* search nighttime scenes in [USGS EarthExplorer](https://earthexplorer.usgs.gov/)** if you know to log in, pick *Landsat Collection 2 Level-1*, open *Additional Criteria*, and flip *Day/Night Indicator* to **Night**. EarthExplorer will list footprints and offer a **"Show Browse Overlay"** button.

The catch is what appears when you click it: Collection 2 `oli-tirs` scenes only ship optical RGB browse JPEGs (`_thumb_small.jpeg` and the `1024×1024` `_thumb_large.jpeg` overlay)—there is no pre-rendered thermal quicklook. Even for a roaring **`103.5 °C` peak firestorm** (`LC09_L1GT_061215_20260724_20260724_02_T2`), the **Nova Kakhovka depot strike** (`LC08_L1GT_039216_20220711_20220722_02_T2`), or **Kīlauea’s active lava lake** (`LC09_L1GT_166197_20261113_20261113_02_T2`), the official `~9.7 KB` `1024×1024` `_thumb_large.jpeg` browse overlay is a completely featureless, dark charcoal-black tilted square.

Combined with `CLOUD_COVER = -1` (meaning cloud percentages are unknown at night), analysts in EarthExplorer face a **~1 GB blind download lottery**:
- You have **zero visual way in EarthExplorer** to tell whether a nighttime scene is crystal clear or 100% covered by thick cloud—or whether any wildfire/thermal hotspot is even visible.
- To check a single pass, you must log in, download the **~1 GB Level-1 archive bundle** (or `~65–130 MB` full-resolution 16-bit GeoTIFF bands), open desktop GIS or write Python code, parse each scene’s `_MTL.json` radiometric multipliers and Planck constants (`K1`, `K2`), and apply `P2–P98` stretching—often only to discover after downloading gigabytes of scenes that your target was obscured under cloud.

### 4. Sentinel-2 Can’t Help Here Either
Could Sentinel-2 fill the gap? An audit of the global Sentinel-2 STAC archive confirms two hard physics and mission limits: Sentinel-2’s MSI payload has **no thermal infrared bands**, and ESA acquires imagery solely on daytime descending orbits (`view:sun_elevation < 0°` returns only 28 dark-current calibration test frames captured on `2017-06-26` over the Southern Ocean). **Landsat 8 & 9 OLI/TIRS remain the only open global `30 m–100 m` archive capturing Earth’s night side.**

---

## By the Numbers: The Rate-Adjusted Funnel That Hides 99% of Nighttime Landsat

Public [USGS Landsat Project Statistics](https://www.usgs.gov/landsat-missions/landsat-project-statistics) track aggregate distribution volume across Level-1, Level-2, and ARD (exceeding hundreds of millions of scenes and 200,000+ TB cumulatively) rather than breaking out ascending-nighttime download rates separately. However, querying the live USGS Collection 2 STAC inventory (`landsatlook.usgs.gov/stac-server`) reveals the exact **rate-adjusted discoverability funnel** showing why nighttime scenes go almost completely unseen relative to how often they are acquired:

| Pipeline Stage (USGS Collection 2 — Landsat 8 & 9) | Daytime (`sun ≥ 0°`) | Nighttime (`sun < 0°`) | Nighttime Share Surviving |
| --- | --- | --- | --- |
| **Total `landsat-c2l1` scenes indexed** | `4,740,995` (97.39%) | `126,980` (2.61%) *(204,961 all missions)* | Baseline (`100%` of night) |
| **Available as Level-2 (`landsat-c2l2-sr` / `-st`)** | `4,193,701` (**88.46%**) | **`0`** (**0.00%**) | **0% — completely invisible in L2 portals** |
| **Pass Tier-1 geometric filter (`T1`)** | `3,017,008` (**63.64%**) | **`1,323`** (**1.04%**) | **1.04% — 98.95% (`125,643`) stranded in Tier 2 (`L1GT`)** |
| **Visual preview before downloading** | True-color JPEG + dynamic tiles | **~9.7 KB solid-black RGB JPEG** + `HTTP 500` tiler | **~1 GB blind download lottery** without NightSight |

Look closely at what that **rate-adjusted funnel** means:

- Even **per acquired scene**, a daytime pass is **`61×` more likely** (`63.64%` vs `1.04%`) to pass a standard `Tier 1` filter (such as Google Earth Engine `T1_L2` / `T1_TOA` or default STAC `T1` queries) because optical Ground Control Points (`GCPs`) cannot be correlated in total darkness—relegating **`98.95%`** of all nighttime Landsat 8/9 captures to `Tier 2 (L1GT)`.
- In Level-2-first browsers (Planetary Computer `landsat-c2-l2`, Earth Search, standard web portals), visibility drops to **literally zero (`0` vs `4,193,701`)**.
- And in EarthExplorer—where nighttime scenes *can* be queried under `landsat-c2l1` + *Additional Criteria → Day/Night = Night*—the combination of `CLOUD_COVER = -1` and solid-black optical browse overlays forces a **~1 GB blind download + local GIS calibration** just to see whether a pass was cloudy or clear.

### Empirical Proof of Underutilization: 2.61% of the Archive, ~0.10%–0.69% of Real-World Uptake

Nighttime Landsat is, by USGS's own account, a young and still-growing use of the mission. In the USGS EROS feature [*"Nighttime Imaging Grows Landsat's Science Value"*](https://www.usgs.gov/centers/eros/news/nighttime-imaging-grows-landsats-science-value), USGS writes: *"For more than 50 years, Landsat has imaged Earth's land and near-shore surfaces as the satellites descend in midmorning orbit, when daily sunlight is optimal. That's just what they've always done. Currently, Landsat 8 and Landsat 9 circle the globe while also making better use of their ascending paths, peering into the darkness for special requests."* Landsat Project Scientist Dr. Christopher Crawford adds: *"I've seen a noticeable uptick in the number of nighttime imaging special requests. That's a very active and innovative measurement science area for Landsat right now."* The article describes annual volcano campaigns started after Landsat 9 launched, proactive wildfire requests from the Department of Energy's Pacific Northwest National Laboratory, and urban heat mapping requests. (Search instructions: [USGS FAQ](https://www.usgs.gov/faqs/how-do-i-search-and-download-ascending-nighttime-landsat-scenes).)

USGS does not publish a day-vs-night breakdown of user downloads, and the article does not claim nighttime data is "rarely downloaded"; it describes the use as new and growing. So the evidence below is our own: two independent public ecosystem proxies for uptake relative to the `2.61%` share of the archive (`126,980` of `4,867,975` Landsat 8/9 scenes). These are rough proxies, not download statistics:

- **Scientific Literature (OpenAlex Title & Abstract Audit):** Out of **`26,705` peer-reviewed works** mentioning `"Landsat 8"` in their title or abstract (including **`3,313`** studying thermal bands), only **`28` works (`0.10%`)** explicitly center on `"nighttime Landsat"`, `"night-time Landsat"`, or `"nocturnal Landsat"`—roughly **`25×` below archive supply parity (`2.61%`)**, even though nighttime Earth observation as a field is huge (`9,010` works referencing `VIIRS` nighttime/Black Marble data).
- **Open-Source Code & Cloud Pipelines (GitHub Code Search Audit):** Across public Google Earth Engine scripts for Landsat 8 Collection 2, **`6,368` files** query `"LANDSAT/LC08/C02/T1_L2"` (`0` nighttime scenes) and **`1,546` files** query `"LANDSAT/LC08/C02/T1_TOA"` (which excludes `98.95%` of nighttime passes). Only **`254` files** even touch `"LANDSAT/LC08/C02/T2"` (where `125,643` nighttime scenes live), and just **`56` files (`0.69%` of those `8,168` GEE Collection 2 references)** combine `"LANDSAT/LC08/C02/T2"` with `"SUN_ELEVATION"`—with only **`82` files** globally pairing STAC `"landsat-c2l1"` with `"sun_elevation"`.

### Why Replacing the ~1 GB Blind Download With In-Browser Viewing Changes Everything

Removing the friction between **catalog query → calibrated visual inspection** shifts nighttime Landsat from an obscure specialist pipeline into an everyday analytical layer:

1. **`~600×` Smaller Time-to-First-Look (`~1.65 MB` vs a `~1 GB` Blind Download):** Analysts can pan across a wildfire perimeter, offshore platform, or power plant, immediately see clouds vs. thermal hotspots calibrated to **°C / K**, and decide in ~1 second whether a pass is even worth exporting—ending the blind-download lottery.
2. **Instant Discovery of the Stranded 98.95% `Tier 2` Archive:** Searching `landsat-c2l1` (`2013–2026`, T1 + T2, zero cloud-cover gate) automatically surfaces the **`126,980`** Landsat 8/9 nighttime scenes that mainstream filters drop by default.
3. **Side-by-Side Context Instead of Isolated Black Boxes:** Pairing `100 m` TIRS (smoothed via `4×4` Catmull-Rom bicubic upsampling) and `30 m` SWIR directly with a synchronized daytime Esri or Landsat split-curtain turns opaque Level-1 archives into immediately readable physical maps for journalists, firefighters, researchers, and OSINT analysts.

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

## What Nighttime Landsat Unlocks (That Daytime Optical & Coarse 375 m–1 km Sensors Miss)

Even among remote-sensing practitioners, nighttime Landsat OLI/TIRS remains surprisingly underused. Most people picture Earth-observation thermal mapping as coarse `375 m–1 km` active-fire dots from VIIRS or MODIS. Yet at `30 m` (SWIR `B7 2.2 µm` / `B6 1.6 µm`) and `100 m` (TIRS `B10 10.9 µm` / `B11 12.0 µm`), nocturnal Landsat bridges the gap between wide-area monitoring and facility-level forensics—with direct clickable examples you can open straight in your browser:

### 1. Conflict & Critical Infrastructure OSINT (Ukraine, 2022–2023)
During nighttime hours, zero reflected sunlight eliminates false positives from bright roofs or bare fields, while `30 m` SWIR pinpoints high-temperature combustion far more tightly than a `375 m` VIIRS FIRMS pixel (an area `>150×` coarser). At the same time, `100 m` TIRS isolates thermal water mass and cooling infrastructure without solar heating:

- [**Nova Kakhovka — Nocturnal Depot Strike & Fires (`2022-07-11`)**](https://spiruel.github.io/landsat-night-browser/?highlight=ukraine-nova-kakhovka-2022) *(scene `LC08_L1GT_039216_20220711_20220722_02_T2`)*: Captured at `19:28 UTC` (`22:28` local, sun `−14.2°`), resolving a peak **`43.3 °C` (`35,896 DN`)** Band 10 plume and saturated **`34,420 DN`** `2.2 µm` SWIR core (`34` pixels `>6,500 DN`) centered at `[33.378, 46.761]`.
- [**Black Sea “Boyko Towers” — Offshore Gas Platforms (`2022-07-02`)**](https://spiruel.github.io/landsat-night-browser/?highlight=ukraine-boyko-towers-2022) *(scene `LC08_L1GT_040216_20220702_20220707_02_T2`)*: Separates individual burning Chornomornaftohaz drilling platforms (`SWIR B7: 10,553 DN`, `B10: 25.8 °C` at `[30.927, 45.375]`) east of Snake Island cleanly against cold open Black Sea water.
- [**Southern Donetsk Corridor — Frontline Fires & Heavy Industry (`2023-08-26`)**](https://spiruel.github.io/landsat-night-browser/?highlight=ukraine-donetsk-frontline-2023) *(scene `LC08_L1GT_036217_20230826_20230905_02_T2`)*: Captured at `sun −23.8°`, exposing intense SWIR combustion clusters (`32,705 DN`, `45` hot pixels `>6,500 DN`) and **`50.6 °C` (`39,553 DN`)** Band 10 anomalies along the Donetsk / Volnovakha sector.
- [**Zaporizhzhia NPP & Drained Kakhovka Reservoir (`2023-08-17`)**](https://spiruel.github.io/landsat-night-browser/?highlight=ukraine-zaporizhzhia-kakhovka-2023) *(scene `LC08_L1GT_037217_20230817_20230825_02_T2`)*: A textbook demonstration of nocturnal **thermal inertia**—two months after the June 2023 Kakhovka Dam breach, exposed reservoir silt loses heat rapidly after sunset while the isolated Zaporizhzhia Nuclear Power Plant cooling pond at Enerhodar stands out starkly in Band 10 brightness temperature (scene max `31.8 °C`).

### 2. Measuring Industrial Output, Gas Flaring & Energy Plumes
During daytime, sunlit concrete, desert sand, and metal roofs wash out thermal contrast and trigger false `SWIR` reflections. At night, ambient terrain stays near the OLI dark-current floor (`~5,000 DN`), so virtually every elevated `2.2 µm` / `1.6 µm` signal tracks active `> 400 °C` industrial combustion (flaring stacks, blast furnaces, kilns), while `B10` maps port corridors and thermal water discharges:

- [**Basra Oil & Gas Flares (`2026-11-02`)**](https://spiruel.github.io/landsat-night-browser/?highlight=basra-oil-flares) *(scene `LC09_L1GT_032205_20261102_20261102_02_T2`)*: Resolves individual flaring stacks across Southern Iraq’s Rumaila and Zubair oilfields simultaneously in `30 m` SWIR and `100 m` Thermal fusion.
- [**Los Angeles Metropolitan Basin & Port Corridor (`2026-11-16`)**](https://spiruel.github.io/landsat-night-browser/?highlight=los-angeles-basin) *(scene `LC09_L1GT_139207_20261116_20261116_02_T2`)* & [**Dungeness & English Channel (`2023-12-01`)**](https://spiruel.github.io/landsat-night-browser/?highlight=dungeness-channel) *(scene `LC08_L1GT_059220_20231201_20231209_02_T2`)*: Track retained urban-basin industrial heat around the Port of Long Beach and coastal maritime/nuclear cooling water temperature contrasts along the English Channel.

### 3. Nighttime Wildfire Intelligence Through Dense Smoke (Bordeaux, Summer 2026)
Wildfire smoke plumes scatter visible light (`B4-B3-B2`), frequently blinding daytime optical inspections—while solar-heated clearings complicate daytime thermal interpretation. At `2.2 µm`, **SWIR penetrates dry smoke plumes**, letting firefighters inspect the active `30 m` flaming front against a `10.9 µm` TIRS smoldering heat envelope:

- [**Stage 1 — Pre-Fire Baseline (`2026-07-16`)**](https://spiruel.github.io/landsat-night-browser/?highlight=bordeaux-prefire-2026-07-16): Undisturbed Médoc / Landes pine canopy cooling to `16–19 °C` at night (`B7 max: 5,076 DN`, `0` fire pixels).
- [**Stage 2 — Peak Firestorm (`2026-07-24`)**](https://spiruel.github.io/landsat-night-browser/?highlight=bordeaux-peak-2026-07-24): Active nocturnal firefront near Le Porge / Salaunes hitting **`103.5 °C` (`376.6 K`)** in Band 10 with saturated **`65,535 DN`** SWIR Band 7 across `6,853` pixels (`>6,000 DN`).
- [**Stage 3 — Smoldering Containment (`2026-08-01`)**](https://spiruel.github.io/landsat-night-browser/?highlight=bordeaux-containment-2026-08-01): Eight days later, lingering embers hold Band 10 at `30.7 °C` and SWIR Band 7 at `8,078 DN` around `[-1.146, 44.812]` inside the cooling perimeter.
- [**Stage 4 — Daytime Post-Fire Burn Scar (`2026-08-07`)**](https://spiruel.github.io/landsat-night-browser/?highlight=bordeaux-scar-2026-08-07): Cloud-free (`0.01%`) daytime Landsat 9 `L1TP` capture wired directly into NightSight’s **Split/Opacity** comparator against the July 24 nighttime firefront.

Plus active volcanoes ([Kīlauea](https://spiruel.github.io/landsat-night-browser/?highlight=kilauea-volcano), [Mount Etna](https://spiruel.github.io/landsat-night-browser/?highlight=mount-etna), [Reykjanes / Grindavík](https://spiruel.github.io/landsat-night-browser/?highlight=reykjanes-grindavik)), urban heat islands ([Las Vegas](https://spiruel.github.io/landsat-night-browser/?highlight=las-vegas-valley)), and **Pan & Search** anywhere across Earth's 2013–2026 Landsat archive.

---

## How NightSight Fits Into OSINT Workflows

If you investigate strikes, industrial outages, sanctions evasion, or energy infrastructure using **NASA FIRMS**, **Sentinel-2**, or commercial imagery, nighttime Landsat fills an overlooked tactical gap in five concrete ways:

1. **Pinpoint Burning Infrastructure `>150×` Sharper Than FIRMS:** A single `375 m` VIIRS FIRMS pixel spans `140,625 m²`—telling you *which facility* is hot, not *which tank farm, ammo bunker, or refinery unit* is burning. Landsat `30 m` nighttime SWIR (`900 m²` pixels) isolates individual burning structures with zero daytime solar glare.
2. **Separate Routine Gas Flares from Strikes (and Spot Unscheduled Shutdowns):** One of the most common FIRMS mistakes on oil refinery strike reporting is confusing a routine flare stack with a drone hit. With NightSight’s **`< YYYY-MM-DD >` Date Stepper** and **Compare** queue, you can step across prior nighttime passes in seconds to confirm whether a `30 m` SWIR source is a stationary flare stack vs. a new strike—or detect a sudden industrial shutdown when a persistent flare disappears.
3. **Measure Cooling-Pond Thermal Plumes Without Solar Clutter:** Daytime surface temperature measurements over nuclear and thermal power-plant cooling ponds are confounded by sun-warmed shallow banks. Ascending nighttime `TIRS B10 (10.9 µm)` eliminates solar heating, letting you inspect calibrated discharge temperatures (`°C / K`) directly with the **Live Pixel Inspector** and **POI Thermal Pins**.
4. **Geolocate Targets Through Smoke & Darkness:** Thick fuel or munitions smoke blinds daytime optical sensors while `2.2 µm` SWIR cuts right through dry smoke plumes. Swiping NightSight’s **Split Curtain** directly over daytime Esri World Imagery aligns the exact `30 m` heat signature with roads, buildings, and rail sidings in seconds—no `~1 GB` blind download required.
5. **Reproducible, Paywall-Free Evidence for Reports & Threads:** Share exact scene states via URL permalink (`?scene=...&preset=...`), export **`1600×1080` Annotated PNGs** ready for publication, download **Float32 Calibrated GeoTIFFs** for QGIS, or copy auto-generated **Python (`rasterio`)** calibration scripts backed directly by public USGS Collection 2 scenes.

> **Operational Caveat:** Unlike VIIRS (which images globally every night), Landsat 8/9 nighttime passes are **targeted/campaign acquisitions** rather than continuous daily coverage. NightSight works best as a high-resolution verification microscope paired with FIRMS alerts, Sentinel-1 SAR, and daytime optical imagery—not a standalone 24/7 alert feed.

Try it live at **[https://spiruel.github.io/landsat-night-browser/](https://spiruel.github.io/landsat-night-browser/)** or self-host straight from this repository.

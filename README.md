# NightSight

A web browser for nighttime satellite imagery. It searches, calibrates and displays Landsat 8/9 night passes and the ESA Sentinel-2A December 2025 night-time campaign, all in the browser.

Live app: https://spiruel.github.io/eo-night-browser/

Landsat images the night side of the Earth on ascending passes, but most EO browsers only index the daytime Level-2 products, so these scenes are hard to find. At night there is no reflected sunlight, so any bright SWIR pixel is a heat source (fires, gas flares, lava), and the thermal bands show heat that is not just leftover solar warming.

## Highlights

- Search the USGS Landsat Collection 2 Level-1 catalogue for night passes (`view:sun_elevation < 0`) anywhere in the world.
- Brightness temperature in °C from the thermal bands (B10/B11), calibrated with each scene's `MTL.json`.
- Band presets: thermal B10/B11, split-window, SWIR fire (B7-B6-B5), SWIR + thermal fusion, true colour and custom band maths.
- Sentinel-2A night-time scenes (10 m visible, 20 m SWIR) streamed from a Hugging Face mirror, plus Landsat vs Sentinel-2A split-screen comparisons.
- Split or opacity comparison against daytime Landsat, Esri imagery or another night scene.
- Time series, animated timelapses, histograms, AOI and point tools, pins and shareable permalinks.
- Export to annotated PNG, calibrated Float32 GeoTIFF, raw 16-bit GeoTIFF, STAC GeoJSON or a Python calibration script.
- Load your own Cloud-Optimised GeoTIFF from any CORS-enabled URL.
- Curated examples, including the 2026 Bordeaux wildfire, the Ukraine conflict (Nova Kakhovka, Chernihiv, Boyko Towers, Zaporizhzhia), Mauna Loa, Etna, Reykjanes, Gulf gas flares and the Jeju squid-fishing fleet.

## How it works

The front end is React, TypeScript and Vite. MapLibre draws the basemap and deck.gl-raster renders COG tiles on the GPU with WebGL2. There is no tile server.

1. Search goes to the USGS LandsatLook STAC API (`landsat-c2l1`), filtered on sun elevation.
2. Asset URLs (`s3://usgs-landsat/...`) are signed through the LandsatLook `dynamic-tiler/sign` endpoint, which needs no credentials.
3. The browser reads the COGs with HTTP range requests and decodes them with `geotiff.js`.
4. Digital numbers become radiance and then brightness temperature using the scene's rescaling factors and the Planck constants K1/K2.

The USGS STAC search and S3 bucket do not send CORS headers, so a small proxy sits in between:

- In development, Vite middleware handles it (`vite.config.ts`).
- In production, it is the code in `cloudflare-worker/worker.js`, run on Cloudflare Workers or on Google Cloud Run (`cloud-run/`).

If the proxy can't be reached, the curated highlights still load from a static cache that is bundled at build time, and the app shows a notice saying live search is unavailable.

Sentinel-2A scenes are `float32` radiance COGs (W/m²/sr/µm) hosted at [`spiruel/sentinel2-nighttime-cogs`](https://huggingface.co/datasets/spiruel/sentinel2-nighttime-cogs). They need no proxy.

### Layout

```
src/
  App.tsx                 app state, URL sync, scene loading
  components/             map, sidebar and modals
  services/               STAC search, raster pipeline, proxy health, custom COGs
  utils/                  calibration, colormaps, exporters, projection
  constants/              highlights, basemaps, layer presets
scripts/                  static cache prefetch, thumbnails, gh-pages deploy
cloudflare-worker/        CORS proxy for Cloudflare Workers
cloud-run/                the same proxy for Google Cloud Run
docs/                     GitHub Pages workflow template
```

## Running locally

Requires Node 22.

```bash
npm install
npm run dev        # http://127.0.0.1:5173, proxy built in
```

Production build:

```bash
npm run build
npm run preview
```

## Deployment

### GitHub Pages

`npm run build:pages` prefetches the highlight STAC metadata and COG overviews into `public/static-cache/`, then the full-resolution highlight crops, then runs the normal build. The crop step needs [uv](https://docs.astral.sh/uv/), which runs rasterio.

To deploy:

- **From CI:** copy `docs/github-pages-workflow.yml` to `.github/workflows/` and set Settings → Pages → Source to GitHub Actions.
- **From your machine:** run `npm run deploy:pages`. It builds and force-pushes `dist/` to the `gh-pages` branch.

### Proxy

Cloudflare Workers:

```bash
cd cloudflare-worker
npx wrangler deploy
```

Google Cloud Run (scales to zero, max 2 instances):

```bash
PROJECT=<gcp-project-id> REGION=us-west1 ./cloud-run/deploy.sh
```

The Cloud Run server only accepts requests whose origin is in `ALLOWED_ORIGINS`. The default allows `https://spiruel.github.io` and localhost, so set it to your own domain if you host the app elsewhere.

### Build-time environment variables

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Primary proxy URL. Defaults to the hosted Cloud Run proxy in production builds and to the same origin in dev. |
| `VITE_API_FALLBACK_URL` | Optional second proxy, used if the primary fails. |
| `VITE_FEEDBACK_ENDPOINT` | Optional endpoint for the in-app feedback form. |

In GitHub Actions, set `VITE_API_BASE_URL` as a repository variable.

## Data and attribution

- Landsat 8/9 Collection 2 Level-1 data courtesy of the U.S. Geological Survey.
- Contains modified Copernicus Sentinel data 2025.
- Basemaps: Esri, OpenStreetMap contributors, OpenFreeMap.

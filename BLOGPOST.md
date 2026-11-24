Landsat 8 and 9 image the ground at night too. On night passes there is no reflected sunlight, so the 30 m shortwave infrared band picks out fires, flares and hot industry, and the 100 m thermal bands show surface temperature with no solar clutter.

Almost nobody looks at them:

- The USGS archive holds 126,980 nighttime Landsat 8/9 scenes. Level-2 portals index none of them.
- EarthExplorer's browse images for night scenes are solid black, and cloud cover is recorded as -1. Checking one scene means downloading about 1 GB and calibrating it by hand.
- 98.95% of nighttime scenes sit in Tier 2, so standard Tier 1 filters drop them by default.

So I built NightSight, an open-source browser for these scenes. It streams each scene's overview straight from S3 (about 1.65 MB, not the 1 GB bundle), applies the Planck calibration from the scene metadata, and shows temperatures in °C on the map.

What it shows:

- **Bordeaux, 24 July 2026:** a firefront peaking at 103.5 °C in thermal band 10. The same area's pre-fire night baseline was 16–19 °C.
- **Nova Kakhovka, 11 July 2022:** a depot strike with a 43.3 °C thermal peak.
- **Zaporizhzhia, August 2023:** the nuclear plant's cooling pond stands out clearly against the drained reservoir.

One caveat: night passes are targeted acquisitions, not daily coverage. NightSight is a high-resolution check to pair with FIRMS and SAR, not a 24/7 alert feed.

Try it: https://spiruel.github.io/landsat-night-browser/
Source: https://github.com/Spiruel/landsat-night-browser

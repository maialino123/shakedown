# Screenshots and lossless PNG helpers

Capture generic canvas or page screenshots using the current owned browser session: `<active-skill-dir>/scripts/ab --session "<run-session>" screenshot "<run>/screen.png"`. Do not rely on fixture-only capture hooks. Establish canvas readiness independently; unsupported or unproven readiness is a blocker, not a black-screen product defect. Record the page URL, state and viewport with the screenshot.

A lossless crop can clarify evidence without changing pixels:

```sh
node "<skill-dir>/scripts/png-crop.mjs" --input "<run>/screen.png" --rect '{"x":10,"y":20,"width":200,"height":100}' --out "<run>/detail.png"
```

Coordinates and dimensions are integer PNG pixels; the crop has scale 1, no resampling, and bounds of at most 1024×1024. Keep the original. PNG decoding supports dimensions up to 4096×4096.

Comparison is optional and requires explicitly chosen same-size PNGs, matching state and viewport, a region of interest, masks and thresholds. For example:

```sh
node "<skill-dir>/scripts/vision-compare.mjs" --baseline "<run>/before.png" --current "<run>/after.png" --policy '{"roi":{"x":0,"y":0,"width":200,"height":100},"masks":[],"threshold":0.1,"include_aa":true,"max_diff_pixels":0}' --out "<run>/comparison.json" --diff "<run>/diff.png"
```

ROI and masks use integer image coordinates; masks must fit inside ROI and cannot mask every pixel. Comparison composites alpha over black and counts differing effective pixels with pixelmatch; `exceeded` uses a strict greater-than limit. No resizing is performed. A pixel difference alone is not a product bug: compare against independent intent and inspect both images. Never overwrite someone else's baseline or screenshot.

The helper needs the skill's pinned `pngjs@7.0.0` and `pixelmatch@7.1.0`; browser captures need `agent-browser@0.45.0` through the skill wrapper and its Chrome for Testing cache. The observed browser route is macOS; other platforms require separate verification.

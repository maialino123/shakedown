# Measurements

Use measurements to support quantitative layout claims, not as independent proof of a defect. Save the actual result in the run directory and cite it in the report's measurement paths; attach the check ID, state and viewport and retain the returned URL and units. The report validator checks the evidence contract, not the truth of the interpretation. Compare against an independent requirement or other established expectation.

For a centering expectation, capture the target and visible scroll-container rectangles in the same coordinate space, viewport and scroll offset; compare their centers, including a scrolled state where relevant. A deviation is a candidate, not a defect without an independent expectation or invariant.

With the existing owned browser session already on the correct page and state, run the probe; the script evaluates it in that session through the wrapper and writes the wrapper's JSON envelope to `--out`. The target directory must already exist:

```sh
node "<absolute-skill-dir>/scripts/measure.mjs" --probe horizontal-overflow --selector '#plan-usage' --session "<run-session>" --out "<run>/probe-response.json"
```

The written envelope is the pinned CLI's JSON response: consume it only when the command exited 0, check `success`, then retain `data.result` with the check ID and state in measurement evidence. A failed attempt writes its diagnostic to `<out>.error.json` instead; the scripts never overwrite an existing file, so give each attempt a new `--out` path. Do not navigate or launch a second browser to measure; verify the URL and viewport in the result. `--other-selector` is required for `element-overlap`; `--explorers` accepts a JSON array of explorer origins. Each selector must match exactly one element. Missing, ambiguous or hidden targets do not establish a clean result.

For an accepted design lock, use `design-properties` and deterministic comparison as described in [design](design.md); retain `data.result`, blocked attempts and the exact URL, state and selected identities.

Seven probes are available: `horizontal-overflow`, `element-overlap`, `text-clipping`, `contrast`, `unlinked-hex`, `technical-error`, and `number-format`. Overflow and truncation may be intentional; a geometric intersection does not prove occlusion or harm. Color contrast reports unsupported when compositing, images, gradients, effects or overlapping content prevent reliable computation; computed colors do not establish WCAG conformance. Numeric locale, token meaning, compact notation and exponents need authority. Hex candidates may be shortened or copy-only controls; link intent requires context. Visible technical errors and all pattern matches are candidates, not semantic verdicts.

Independent test-fixture expectations are 80 CSS px overflow and 400 square CSS px overlap in seeded state at both 1280×800 and 390×844, with zero for both clean controls. These are fixture-specific facts, not universal thresholds. Screenshots can help explain a measured issue, but do not substitute for a saved measurement.

The browser wrapper uses locally pinned `agent-browser@0.45.0` and its Chrome for Testing cache. Existing verification is on macOS; other platforms need their own runtime evidence.

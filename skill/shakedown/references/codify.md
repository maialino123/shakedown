# Optional regression tests

After scope lock and only when `--codify` is requested, validate the completed report and run eligibility **before writing or running any regression spec**:

When `--codify` is requested, eligibility uses the completed report defined in [evidence and report](evidence-report.md), not the tester handback.

```sh
node <skill-dir>/scripts/codify.mjs --report <run>/report.json --artifacts <run> --out <run>/codify-plan.json
```

For a v5 report, record `codify-plan.json` in the top-level `codify_plan` field; for v4, record it as the eligibility output path in `added_exploration`. Then validate and render the updated report. Review its eligible findings and their expected source and quote independently: the helper validates structure, not semantic independence. Write specs only for eligible Confirmed `confirmed defect` failures with usable reproduction, evidence and an independent expectation. A usability invariant without an independent source, an observed value, a hypothesis or a tooling blocker is not a test oracle. Source code can guide selectors and flow, never manufacture the expected outcome. Write only requested tests under the target's existing conventions; do not fix product code or import Shakedown into the test. The executable [example](../templates/regression.spec.mjs) illustrates the shape, not a target-specific expectation.

Discover the existing Playwright runner, configuration and package manager. If missing, explain the exact proposed devDependency `@playwright/test@1.65.1` and any required config; propose the matching command (`npm install --save-dev --save-exact @playwright/test@1.65.1`, `pnpm add -D -E @playwright/test@1.65.1`, or `yarn add -D -E @playwright/test@1.65.1`). Obtain user confirmation before changing a product manifest, config or installing. If missing or declined, report codification blocked and retain the local report; do not claim test success.

Run the authored spec with the existing runner. Record command, exit, output and whether a failure is the intended independent assertion or infrastructure/readiness failure. Do not rewrite expectations to pass an unfixed defect. Preserve the assessed context unchanged, record authorized test/config paths separately, and capture a separate post-codify context for the final freshness review. Review product source changes separately; do not treat authorized test writes as product changes or introduce a classifier.

# Synthetic test fixtures

Everything under this directory is synthetic test-only material. It is never installed as part of the skill and is not evidence of product accuracy. The vision fixture's independent `expected.json` and mutation recipes support a reproducible local Playwright regression proof; its Playwright dependency is fixture-local, not a product dependency.

The `design/` fixture is a synthetic authored contract, not a Figma capture. Its requirements and provenance are independent of the served pages; only the two HTML pages and their stylesheet are exposed by the loopback server.

The interactive `scenarios/` fixture has independent requirements and evaluator-only controls. For consumer runs, copy only `server.mjs` and `scenarios/{index.html,app.js,styles.css}` into a temporary fixture directory, run that server from the copy, and supply the requirements separately in a disposable project without access to this repository.

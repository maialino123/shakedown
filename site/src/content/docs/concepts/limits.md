---
title: What it does not do
description: The boundaries of a Shakedown run, stated plainly so a report is not read as more than it is.
sidebar:
  order: 2
---

- **It never changes product code.** The only files it may add are the regression tests you request with `--codify`.
- **It tests only the locked checks.** Anything outside the accepted scope needs a scope revision and your renewed acceptance. A closed checklist is not coverage of the whole product.
- **Viewports without design authority need human eyes.** Where no design covers a viewport, Shakedown proposes structural expectations it can see (connected lines, aligned rows, unclipped labels) or treats that viewport as observation-only. Visual judgement beyond that is yours.
- **It does not prove behavior with structure alone.** Storybook stories do not prove integration behavior, layout claims need measurements, and report validation checks structure and evidence paths, not truth.
- **It does not write to staging or production without asking.** Each such write or destructive action needs separate confirmation; unauthorized form submits run behind a verified network guard.

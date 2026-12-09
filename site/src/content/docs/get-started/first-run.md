---
title: Your first run
description: What to prepare, what happens between the first question and the report, and where to start.
sidebar:
  order: 2
---

1. Start the product locally or on staging, and have a test account ready. You log in yourself in the Shakedown browser window; the agent never reads credentials.
2. Have the requirements at hand: the ticket, PR description, spec or design link. Shakedown does not invent expected behavior; without a source, a check stays a question or an observation.
3. In a fresh session in your project, run `/shakedown pr` (or `/shakedown explore checkout`).
4. Answer the questions. The agent gathers context, confirms the authentication strategy, checks each proposed URL in the browser, and proposes a checklist: each item is one verifiable outcome with its source, plus the viewports, states, budget and exclusions.
5. Accept the scope when it is right. The agent writes `scope-lock.json` with who accepted it and how (`accepted_by`) and when (`accepted_at`). Nothing deep runs before this.
6. The tester runs every locked cell, captures evidence and reviews each screen. Statuses are `passed`, `failed`, `blocked` and `untested`; blocked is never a pass.
7. Confirmed defects go to the verifier, then the report is validated and rendered. Read `report.md`; open the cited evidence for anything you want to check.

The examples on these pages use `/shakedown`, the name an `install.sh` install gives the skill. If you installed through the Claude Code plugin, the command carries the plugin prefix: `/shakedown:shakedown pr` instead of `/shakedown pr` (to be confirmed on the first real install).

What each run leaves behind is listed in [What a run writes](/shakedown/reference/run-directory/).

## Good starting points

Good starting points: `/shakedown pr` for a pull request (add `--scenarios` for risky changes), and `/shakedown explore <feature> --scenarios` for one feature. Narrow, per-feature runs reach far more defects than one whole-app run.

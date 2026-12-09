---
title: Migrating from Testpilot
description: How to move a project or user install from the private Testpilot skill to Shakedown.
sidebar:
  order: 5
---

Shakedown 5.0.0 is the public release of the private Testpilot 4.8.1 skill under a new name. Reports written by Testpilot 4.x keep validating. To migrate a project or user install:

1. Install Shakedown with `./install.sh <project>` or `./install.sh --user`. The installer notices an old `.agents/skills/testpilot` install, prints a one-line notice and leaves it alone.
2. Move `.testpilot/config.json` to `.shakedown/config.json`.
3. Move `~/.testpilot/profiles` to `~/.shakedown/profiles`, or simply log in again on the first run.
4. New runs write to `artifacts/shakedown/` instead of `artifacts/testpilot/`; update `.gitignore`.
5. Role agents are now `shakedown-scenario`, `shakedown-tester`, `shakedown-verifier` and `shakedown-planner` (used only with `--plan`); update any `roles.<role>.agent` preference or runtime model override that named `testpilot-*`.
6. Remove the old install: `.agents/skills/testpilot`, `.claude/skills/testpilot`, `~/.omp/agent/skills/testpilot` (user scope) and the `testpilot-*.md` role agents in `.claude/agents` and `.omp/agents` (or `~/.omp/agent/agents`).
7. New scope locks record `accepted_by`; locks written by Testpilot lack it and fail `--require-trace`.

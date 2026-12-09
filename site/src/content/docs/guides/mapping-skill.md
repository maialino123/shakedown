---
title: Mapping skill
description: The separate read-only understand skill, which maps product behavior instead of judging it.
sidebar:
  order: 4
---

A separate read-only skill in `kit/` that builds a product behavior inventory (domain → flow → action, with source or UI citations) instead of a QA verdict. `pr` and `explore` never load it.

- **Claude Code:** `claude --plugin-dir /path/to/shakedown/kit` from the target project. The plugin is named `shakedown-kit`, so the skill runs as `/shakedown-kit:understand`. A distinct name keeps it from replacing an installed `shakedown` plugin for that session.
- **omp:** `sh /path/to/shakedown/kit/install-omp.sh "$PWD"`, then start a fresh session. The skill runs as `/shakedown:understand`.

Run `/shakedown-kit:understand project` in Claude Code or `/shakedown:understand project` in omp; add `feature "invoice filtering"` instead of `project` to map one feature, as in `/shakedown-kit:understand feature "<name>"`. The map goes to `artifacts/shakedown-understand/<run-id>/map.md`; pass it to a fresh `/shakedown explore` session if you want a map-first run.

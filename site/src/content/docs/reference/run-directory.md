---
title: What a run writes
description: The files in a run directory and how to recheck a report yourself.
sidebar:
  order: 2
---

Each run gets a fresh directory, `artifacts/shakedown/<run-id>/`, or your project's QA-artifact convention:

| File | Content |
| --- | --- |
| `context.json`, `environment.json` | Source revision and environment identity |
| `scope-lock.json` | The accepted scope: checks, viewports, auth strategy, budget, acceptance record, scenario links and exclusions |
| `plan.json`, `plan.md` | Only with `--plan` |
| `scenarios.json` | Scenario candidates and verdicts (only with `--scenarios`) |
| `evidence/` | Screenshots, DOM and network captures, `probe-<screen>-<viewport>.json` screen probes |
| `report.json`, `report.md` | The validated machine-readable report and its rendering |
| `codify-plan.json`, `issue.md` | Only with `--codify` or `--issue` |

To recheck a report yourself:

```sh
node <skill-dir>/scripts/validate-report.mjs --report <run>/report.json --artifacts <run> --require-trace
node <skill-dir>/scripts/render-report.mjs --report <run>/report.json --out <run>/report.md
```

Review and redact evidence before sharing a run outside your team.

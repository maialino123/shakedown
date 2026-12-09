---
title: Commands and flags
description: Every Shakedown operation and option, and what each one does.
sidebar:
  order: 1
---

| Command or flag | What it does |
| --- | --- |
| `/shakedown` | Asks whether you want `pr` or `explore`. |
| `/shakedown pr` | Assesses the current change (Git diff against its base) in the running product. |
| `/shakedown explore [domain]` | Investigates a feature, a flow or the whole app (`explore app`, still bounded by the scope you accept). Works without Git. |
| `--interview` | Deeper questions about logic, state and roles before the lock. |
| `--plan` | With `pr` or `explore`: runs the opt-in read-only [planner](/shakedown/guides/planner/), which proposes a test plan (`plan.json`, `plan.md`) before the scope proposal. |
| `--scenarios` | Adds a bounded pre-lock scenario discovery pass over 12 dimensions. You choose which candidates become checks. |
| `--iterations N` / `--saturation` | With `--scenarios`: run exactly N iterations (1–25), or stop after two consecutive iterations with nothing new (bound 25). |
| `--focus <dimension>` | With `--scenarios`: prioritize one dimension. |
| `--codify` | After the report, prepares Playwright regression tests for eligible confirmed defects only; adding a runner to your project needs your approval. |
| `--issue` | Creates at most one reviewed, redacted GitHub issue from actionable confirmed defects. |
| Figma frame link | Opts into read-only Figma MCP design conformance against a spec you accept. |
| `--tester-model`, `--scenario-model`, `--verifier-model MODEL` | Per-run model preference for one role; see [Configuration](/shakedown/reference/configuration/). |

Through the Claude Code plugin, `/shakedown` carries the plugin prefix: `/shakedown:shakedown` (to be confirmed on the first real install).

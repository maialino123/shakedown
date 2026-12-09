---
title: Configuration
description: The optional project configuration file, its fields and their defaults.
sidebar:
  order: 3
---

Configuration is optional. Without configuration Shakedown uses the `economy` preset, `verify: auto` and normal delegation. To set preferences, create `.shakedown/config.json` in the project root (only the root is read):

```json
{
  "preset": "economy",
  "delegation": "auto",
  "verify": "auto",
  "roles": {
    "tester": { "model": "<available-tester-model>" },
    "verifier": { "model": "<available-verifier-model>" }
  }
}
```

| Field | Values | Effect |
| --- | --- | --- |
| `preset` | `economy` (default), `balanced` | Economy: small scenario, standard tester, strong verifier. Balanced: standard scenario, otherwise the same. |
| `delegation` | `auto` (default), `off` | `auto` dispatches each role to its installed role agent (`shakedown-scenario`, `shakedown-tester`, `shakedown-verifier`, and `shakedown-planner` with `--plan`) when the runtime lists it; `off` runs every role in the main session. |
| `verify` | `auto` (default), `off` | `off` skips the verifier. |
| `roles.<role>.model` / `.agent` | runtime identifiers | Explicit preference for `tester`, `scenario` or `verifier`; overrides the preset. The planner has no `roles` entry in this version. |

Unsupported model hints never block QA; the report records them. Never put credentials in configuration. Full rules: [configuration reference](https://github.com/maialino123/shakedown/blob/main/skill/shakedown/references/config.md).

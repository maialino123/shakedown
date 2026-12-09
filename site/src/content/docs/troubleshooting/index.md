---
title: Troubleshooting
description: Common symptoms, what causes them, and how to report a bug that is not listed here.
---

| Symptom | Cause and action |
| --- | --- |
| Something is missing (dependencies or browser) | Run `node <skill-dir>/scripts/doctor.mjs` from the project root; if it reports something missing, run `node <skill-dir>/scripts/doctor.mjs --fix`. See [doctor](/shakedown/reference/doctor/). |
| Skill directory is not writable | `doctor --fix` cannot repair this copy in place. Install Shakedown with `install.sh` from a clone of the repository; see [Install](/shakedown/get-started/install/). |
| Installer exits 2 | A destination file is unowned or edited. Review it; rerun with `--force` only if you accept a backup and replacement. |
| `/shakedown` not found | Start a new session; check the printed path for your runtime. |
| `shakedown: close --all also closes browsers other agents own` | Close your own session: `<skill-dir>/scripts/ab --session <name> close`. |
| `record who accepted the scope and how` | The scope lock lacks `accepted_by`. Have the user accept the scope again and record who and how. |
| `accepted scenario … has no mapped check` | Each accepted scenario needs at least one locked check. |
| `unreviewed retained hit …` | Every screen-probe hit needs a `probe_reviews` entry. |
| `new runs require schema_version 5` | `--require-trace` is for new runs; validate archived reports without it. |
| Session expired mid-run | The agent asks you to log in again; affected cells are `blocked`. |

## Reporting a bug

If your problem is not in the table, open an issue with the [Bug report form](https://github.com/maialino123/shakedown/issues/new/choose) on GitHub. The form asks for the output of `node <skill-dir>/scripts/doctor.mjs` run without flags, not the output of `--fix`.

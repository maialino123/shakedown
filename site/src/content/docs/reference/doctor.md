---
title: doctor
description: The setup check that every channel runs before the first use, and how its repair mode works.
sidebar:
  order: 5
---

`doctor` checks that an installed copy of the skill can run. Run it from your project root:

```sh
node <skill-dir>/scripts/doctor.mjs
node <skill-dir>/scripts/doctor.mjs --fix
```

The skill runs the first command itself before anything else. It runs `--fix` only after you agree.

## Checks

| Check | What it looks at |
| --- | --- |
| `node` | The Node.js version is 22 or newer. |
| `lockfile` | `agent-browser` is pinned and the lockfile matches `package.json`. |
| `dependencies` | The skill's dependencies are installed inside the skill directory. |
| `wrapper` | The browser wrapper `scripts/ab` runs and reports its `agent-browser` version. |
| `browser` | A Chrome for Testing build is installed, and which one. |
| `writable` | The skill directory is writable. |
| `installs` | The installer copies and links each runtime reads, at user and project scope. |

The `installs` check lists every install it can find for each runtime, with its scope and its role agents, and fails on a dangling link. Plugin installs live in the runtime's own cache and are not listed.

## Exit codes

`doctor` exits 0 when every check passes and 1 when something is missing or broken. When a check fails, the output ends with what to do next.

## Repair with `--fix`

`--fix` repairs only what failed. If the dependencies and the wrapper already pass, it skips `npm ci`; otherwise it runs `npm ci` inside the skill directory. Then it runs `scripts/ab install` if the browser is missing, which downloads Chrome for Testing (about 190 MB), and runs the checks again.

If the skill directory is not writable, or the lockfile does not match, the copy cannot be repaired in place: install Shakedown with `install.sh` from a clone of the repository instead.

## Sharing the output

The output of the checks shows paths relative to `~` or `<project>` and never an absolute path, so you can paste it into an issue. With `--fix`, the output can also include what `npm ci` and the browser installer print, so paste the output of the check without `--fix`. The [bug report form](https://github.com/maialino123/shakedown/issues/new/choose) asks for it.

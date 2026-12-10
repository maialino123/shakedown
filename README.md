# Shakedown

[![test](https://github.com/maialino123/shakedown/actions/workflows/test.yml/badge.svg)](https://github.com/maialino123/shakedown/actions/workflows/test.yml) [![release](https://img.shields.io/github/v/release/maialino123/shakedown)](https://github.com/maialino123/shakedown/releases) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Shakedown is an evidence-first product QA skill for coding agents (Claude Code, omp, Codex and Antigravity, experimental). Point it at a change (`/shakedown pr`) or a product area (`/shakedown explore <domain>`) and it:

1. **agrees the scope with you first,** with each expected behavior tied to an independent source and your acceptance recorded in a scope lock;
2. **tests in a real browser,** a dedicated Chrome for Testing profile that keeps screenshots, DOM facts and network evidence;
3. **verifies its own findings,** with a separate read-only verifier that upholds, downgrades or rejects each confirmed defect;
4. **leaves a durable report,** validated against a schema and kept with its evidence in the run directory.

A report shows what was checked and how, with evidence, and what was blocked or left out. Shakedown is not a generic browser-automation tool, a test-suite runner, or an accuracy guarantee.

[![Shakedown on a live 3D site: a real recording of Hearth and the findings from the run, 42 seconds](site/public/showcase/hearth-demo-poster.jpg)](https://maialino123.github.io/shakedown/showcase/hearth/)

A 42-second film of one `explore` run on a live WebGL site: 34 checks across desktop and phone, 5 confirmed findings, each with evidence. [Watch it and read the run summary](https://maialino123.github.io/shakedown/showcase/hearth/).

Current version: **5.1.0** ([CHANGELOG](CHANGELOG.md)).

Verified on macOS (arm64) and in CI on Ubuntu 24.04. Windows is unverified.

## Install

You need Node.js 22 or newer, npm, Git, and about 190 MB for Chrome for Testing on first install.

### Claude Code

```text
/plugin install shakedown --marketplace maialino123/shakedown
```

Type this in a Claude Code session (version 2.1.275 or later).

### Antigravity (experimental)

```sh
agy plugin install https://github.com/maialino123/shakedown
```

Antigravity support is experimental: no complete run has been recorded yet.

### Codex and omp

Clone the repository:

```sh
git clone https://github.com/maialino123/shakedown.git
cd shakedown
```

Then install for one project:

```sh
./install.sh /absolute/path/to/your-project
```

or for every project of your user:

```sh
./install.sh --user
```

### Command name, setup check and updates

- **Command name:** through the Claude Code plugin the skill runs as `/shakedown:shakedown`; installed with `install.sh` it runs as `/shakedown`.
- **Setup check:** on first use the skill runs `doctor` and asks you before it runs `--fix`. To check by hand, run `node <skill-dir>/scripts/doctor.mjs`.
- **Updates:** plugins install from the repository's default branch. Claude Code updates an installed plugin when its manifest version changes and you update the plugin, or turn on automatic updates. After an update, `doctor` may report missing dependencies again; run `--fix` again after you agree.

Details for each runtime: [Install](https://maialino123.github.io/shakedown/get-started/install/).

## Quick start

- `/shakedown pr` assesses the current change in the running product.
- `/shakedown explore <feature>` investigates one feature or flow.
- `--scenarios` adds a bounded scenario discovery pass before the scope lock.
- `--plan` adds the opt-in planner, which proposes a test plan before the scope.

You accept the scope before any deep testing runs. The report is written to `artifacts/shakedown/<run-id>/report.md`.

## Documentation

The full documentation is at <https://maialino123.github.io/shakedown/>:

- [Get started](https://maialino123.github.io/shakedown/get-started/install/): requirements, install and your first run.
- [Concepts](https://maialino123.github.io/shakedown/concepts/how-it-works/): how a run works, its limits and its safety boundaries.
- [Guides](https://maialino123.github.io/shakedown/guides/planner/): the planner, time and cost, non-interactive runs, the mapping skill and migrating from Testpilot.
- [Showcase](https://maialino123.github.io/shakedown/showcase/): published cases.
- [Reference](https://maialino123.github.io/shakedown/reference/commands-and-flags/): commands and flags, the run directory, configuration, runtimes and `doctor`.
- [Troubleshooting](https://maialino123.github.io/shakedown/troubleshooting/): symptoms, causes and how to report a bug.

Shakedown never changes product code, tests only the checks you accept, and does not write to staging or production without asking; see [What it does not do](https://maialino123.github.io/shakedown/concepts/limits/).

## Contributing

- [CONTRIBUTING.md](CONTRIBUTING.md): development setup, tests and pull requests.
- [SECURITY.md](SECURITY.md): how to report a vulnerability.
- [ROADMAP.md](ROADMAP.md): what remains before a wide launch.
- [CHANGELOG.md](CHANGELOG.md): changes in each release.

## License

MIT; see [LICENSE](LICENSE). Third-party attributions are in [skill/shakedown/NOTICE.txt](skill/shakedown/NOTICE.txt).

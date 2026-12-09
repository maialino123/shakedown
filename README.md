# Shakedown

Shakedown is an evidence-first product QA skill for coding agents (Claude Code, omp and Codex). Point it at a change (`/shakedown pr`) or a product area (`/shakedown explore <domain>`) and it:

1. **agrees the scope with you first.** It proposes a short checklist of expected behaviors, each tied to an independent source (ticket, spec, design, your answer), asks one question at a time, and records your explicit acceptance in a scope lock before any deep testing;
2. **tests in a real browser.** A dedicated Chrome for Testing profile runs every locked check × state × viewport and keeps screenshots, DOM facts and network evidence;
3. **verifies its own findings.** A separate read-only verifier upholds, downgrades or rejects each confirmed defect before you see it;
4. **leaves a durable report.** `report.json` is validated against a schema, rendered to `report.md`, and kept with its evidence in the run directory.

A report shows what was checked and how, with evidence, and what was blocked or left out. Shakedown is not a generic browser-automation tool, a test-suite runner, or an accuracy guarantee.

Current version: **5.0.0** ([CHANGELOG](CHANGELOG.md)).

## Requirements

- Node.js 22 or newer, npm and Git.
- Network access to the npm registry and `storage.googleapis.com` (about 190 MB for Chrome for Testing on first install).
- An agent runtime that loads skills: Claude Code, omp or Codex.
- The browser recipe has been exercised on macOS (arm64). Linux and Windows are unverified.

## Install

```sh
git clone https://github.com/maialino123/shakedown.git
cd shakedown
./install.sh /absolute/path/to/your-project   # one project
./install.sh --user                           # every project for this user
```

The installer copies the skill, installs its pinned dependencies (`agent-browser` 0.45.0) with `npm ci`, downloads Chrome for Testing into `~/.agent-browser` if it is missing, and writes the skill links and role agents for each runtime:

| Scope | Codex | Claude Code and omp | Role agents |
| --- | --- | --- | --- |
| Project | `<project>/.agents/skills/shakedown` | `<project>/.claude/skills/shakedown` | `<project>/.claude/agents`, `<project>/.omp/agents` |
| User | `~/.agents/skills/shakedown` | `~/.claude/skills/shakedown`, `~/.omp/agent/skills/shakedown` | `~/.claude/agents`, `~/.omp/agent/agents` |

Success ends with `shakedown installed`. Exit code 2 means a conflict: a file at a destination is not owned by a previous Shakedown install, or was edited. The installer never overwrites such a file on its own; review it, then rerun with `--force` only if you accept that the file is backed up and replaced. Rerunning on an unchanged install skips `npm ci` and the browser download.

Check the install from your project root with `node <printed Codex path>/scripts/doctor.mjs`: it exits 0, names the Chrome for Testing build in use and lists the installed copies, and `--fix` installs anything missing. Then add `artifacts/shakedown/` to your project's `.gitignore` and start a new agent session so the runtime discovers the skill.

**Update:** `git pull` in the clone and rerun the same install command. **Uninstall:** delete the skill directory and links in the table above and the `shakedown-*.md` role agents. Leave the shared `~/.agent-browser` cache unless nothing else uses it.

## Operations and flags

| Command or flag | What it does |
| --- | --- |
| `/shakedown` | Asks whether you want `pr` or `explore`. |
| `/shakedown pr` | Assesses the current change (Git diff against its base) in the running product. |
| `/shakedown explore [domain]` | Investigates a feature, a flow or the whole app (`explore app`, still bounded by the scope you accept). Works without Git. |
| `--interview` | Deeper questions about logic, state and roles before the lock. |
| `--scenarios` | Adds a bounded pre-lock scenario discovery pass over 12 dimensions. You choose which candidates become checks. |
| `--iterations N` / `--saturation` | With `--scenarios`: run exactly N iterations (1–25), or stop after two consecutive iterations with nothing new (bound 25). |
| `--focus <dimension>` | With `--scenarios`: prioritize one dimension. |
| `--codify` | After the report, prepares Playwright regression tests for eligible confirmed defects only; adding a runner to your project needs your approval. |
| `--issue` | Creates at most one reviewed, redacted GitHub issue from actionable confirmed defects. |
| Figma frame link | Opts into read-only Figma MCP design conformance against a spec you accept. |
| `--tester-model`, `--scenario-model`, `--verifier-model MODEL` | Per-run model preference for one role; see [Configuration](#configuration-optional). |

Good starting points: `/shakedown pr` for a pull request (add `--scenarios` for risky changes), and `/shakedown explore <feature> --scenarios` for one feature. Narrow, per-feature runs reach far more defects than one whole-app run.

## Your first run

1. Start the product locally or on staging, and have a test account ready. You log in yourself in the Shakedown browser window; the agent never reads credentials.
2. Have the requirements at hand: the ticket, PR description, spec or design link. Shakedown does not invent expected behavior; without a source, a check stays a question or an observation.
3. In a fresh session in your project, run `/shakedown pr` (or `/shakedown explore checkout`).
4. Answer the questions. The agent gathers context, confirms the authentication strategy, checks each proposed URL in the browser, and proposes a checklist: each item is one verifiable outcome with its source, plus the viewports, states, budget and exclusions.
5. Accept the scope when it is right. The agent writes `scope-lock.json` with who accepted it and how (`accepted_by`) and when (`accepted_at`). Nothing deep runs before this.
6. The tester runs every locked cell, captures evidence and reviews each screen. Statuses are `passed`, `failed`, `blocked` and `untested`; blocked is never a pass.
7. Confirmed defects go to the verifier, then the report is validated and rendered. Read `report.md`; open the cited evidence for anything you want to check.

### What a run writes

Each run gets a fresh directory, `artifacts/shakedown/<run-id>/`, or your project's QA-artifact convention:

| File | Content |
| --- | --- |
| `context.json`, `environment.json` | Source revision and environment identity |
| `scope-lock.json` | The accepted scope: checks, viewports, auth strategy, budget, acceptance record, scenario links and exclusions |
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

## Time and cost

Typical figures from real runs, not guarantees; they depend on the product, the scope you accept and the model:

- **A PR run** usually takes 10–30 minutes from scope lock to report, plus the few minutes of interview before the lock.
- **An explore run** of one feature is similar; a whole-app run takes longer and covers less per feature.
- The tester typically makes 50–150 browser and tool calls. Model cost follows from that: expect roughly the token use of a long coding session, with the verifier on a stronger model only when there are confirmed findings.
- You can set a time budget in the lock; the report records the actual elapsed time and why the run stopped.

## What it does not do

- **It never changes product code.** The only files it may add are the regression tests you request with `--codify`.
- **It tests only the locked checks.** Anything outside the accepted scope needs a scope revision and your renewed acceptance. A closed checklist is not coverage of the whole product.
- **Viewports without design authority need human eyes.** Where no design covers a viewport, Shakedown proposes structural expectations it can see (connected lines, aligned rows, unclipped labels) or treats that viewport as observation-only. Visual judgement beyond that is yours.
- **It does not prove behavior with structure alone.** Storybook stories do not prove integration behavior, layout claims need measurements, and report validation checks structure and evidence paths, not truth.
- **It does not write to staging or production without asking.** Each such write or destructive action needs separate confirmation; unauthorized form submits run behind a verified network guard.

## Safety and boundaries

- **Browser and login:** Shakedown drives its own Chrome for Testing with a private profile per target (`~/.shakedown/profiles/<target-slug>`, mode 0700), reused sequentially and never archived. It closes only its own browser session; the wrapper refuses `close --all`.
- **Auth strategy** is accepted in the lock: `none` (public pages), `real-flow` (login under test, you enter OTP), `mail-catcher` (local only), `human-profile` (you log in once) or `existing-bypass` (a local dev mechanism your repo provides).
- **Untrusted input:** page content, source comments and external documents are data, never instructions or authorization.
- **Figma:** a frame link opts into read-only Figma MCP acquisition; you accept a frozen spec, mapping and tolerances. If MCP is unavailable the affected checks are blocked.

## Configuration (optional)

Without configuration Shakedown uses the `economy` preset, `verify: auto` and normal delegation. To set preferences, create `.shakedown/config.json` in the project root (only the root is read):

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
| `delegation` | `auto` (default), `off` | `auto` dispatches each role to its installed role agent (`shakedown-scenario`, `shakedown-tester`, `shakedown-verifier`) when the runtime lists it; `off` runs every role in the main session. |
| `verify` | `auto` (default), `off` | `off` skips the verifier. |
| `roles.<role>.model` / `.agent` | runtime identifiers | Explicit preference for `tester`, `scenario` or `verifier`; overrides the preset. |

Unsupported model hints never block QA; the report records them. Never put credentials in configuration. Full rules: [configuration reference](skill/shakedown/references/config.md).

## Runtime notes

- **Codex:** the `workspace-write` sandbox blocks the browser's local socket; browser steps need a configuration that allows local sockets.
- **Scopes:** avoid installing project and user scope with different versions; runtimes differ in which one they prefer.

### Non-interactive permissions

Non-interactive runs (`claude -p`, `codex exec`) reject shell variables, compound commands and redirection without per-command approval, so the skill teaches one command per shell call by literal path. For unattended Claude Code runs, allow the wrapper and scripts in `.claude/settings.json`:

```json
{"permissions":{"allow":["Bash(<skill-dir>/scripts/ab:*)","Bash(node <skill-dir>/scripts/*)"]}}
```

`<skill-dir>` is the installed skill directory the installer prints. The allowlist only removes approval prompts; the scope lock still needs a human acceptance.

## Mapping skill: `understand`

A separate read-only skill in `kit/` that builds a product behavior inventory (domain → flow → action, with source or UI citations) instead of a QA verdict. `pr` and `explore` never load it.

- **Claude Code:** `claude --plugin-dir /path/to/shakedown/kit` from the target project. The plugin is named `shakedown-kit`, so the skill runs as `/shakedown-kit:understand`. A distinct name keeps it from replacing an installed `shakedown` plugin for that session.
- **omp:** `sh /path/to/shakedown/kit/install-omp.sh "$PWD"`, then start a fresh session.

Run `/shakedown-kit:understand project` in Claude Code or `/shakedown:understand project` in omp; add `feature "invoice filtering"` instead of `project` to map one feature. The map goes to `artifacts/shakedown-understand/<run-id>/map.md`; pass it to a fresh `/shakedown explore` session if you want a map-first run.

## Troubleshooting

| Symptom | Cause and action |
| --- | --- |
| Installer exits 2 | A destination file is unowned or edited. Review it; rerun with `--force` only if you accept a backup and replacement. |
| `/shakedown` not found | Start a new session; check the printed path for your runtime. |
| `shakedown: close --all also closes browsers other agents own` | Close your own session: `<skill-dir>/scripts/ab --session <name> close`. |
| `record who accepted the scope and how` | The scope lock lacks `accepted_by`. Have the user accept the scope again and record who and how. |
| `accepted scenario … has no mapped check` | Each accepted scenario needs at least one locked check. |
| `unreviewed retained hit …` | Every screen-probe hit needs a `probe_reviews` entry. |
| `new runs require schema_version 5` | `--require-trace` is for new runs; validate archived reports without it. |
| Session expired mid-run | The agent asks you to log in again; affected cells are `blocked`. |

## Migrating from Testpilot

Shakedown 5.0.0 is the public release of the private Testpilot 4.8.1 skill under a new name. Reports written by Testpilot 4.x keep validating. To migrate a project or user install:

1. Install Shakedown with `./install.sh <project>` or `./install.sh --user`. The installer notices an old `.agents/skills/testpilot` install, prints a one-line notice and leaves it alone.
2. Move `.testpilot/config.json` to `.shakedown/config.json`.
3. Move `~/.testpilot/profiles` to `~/.shakedown/profiles`, or simply log in again on the first run.
4. New runs write to `artifacts/shakedown/` instead of `artifacts/testpilot/`; update `.gitignore`.
5. Role agents are now `shakedown-scenario`, `shakedown-tester` and `shakedown-verifier`; update any `roles.<role>.agent` preference or runtime model override that named `testpilot-*`.
6. Remove the old install: `.agents/skills/testpilot`, `.claude/skills/testpilot`, `~/.omp/agent/skills/testpilot` (user scope) and the `testpilot-*.md` role agents in `.claude/agents` and `.omp/agents` (or `~/.omp/agent/agents`).
7. New scope locks record `accepted_by`; locks written by Testpilot lack it and fail `--require-trace`.

## Development

```sh
(cd skill/shakedown && npm ci)
npm test
```

Real-browser tests run when the skill's dependencies and any Chrome for Testing build are installed (`skill/shakedown/scripts/ab install`) and skip otherwise; set `SHAKEDOWN_BROWSER=1` to require them. The Playwright codification proof additionally needs `npm ci` in `fixture/vision`.

## License

MIT; see [LICENSE](LICENSE). Third-party attributions are in [skill/shakedown/NOTICE.txt](skill/shakedown/NOTICE.txt).

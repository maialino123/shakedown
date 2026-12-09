# Contributing to Shakedown

Issues and pull requests are welcome, from a one-line fix in a reference to a new check in the validator. Shakedown is released under the [MIT License](LICENSE), and every contribution is accepted under the same terms.

## Ground rules

- Write documentation, code, comments and commit messages in English.
- Write in your own words. Do not paste text from third-party sources whose license does not allow it. Material adapted under a compatible license must be credited in [skill/shakedown/NOTICE.txt](skill/shakedown/NOTICE.txt), with the license text in `skill/shakedown/licenses/`.
- Keep credentials, customer names, private data and personal machine paths out of code, fixtures, evidence and examples. The fixture app in `fixture/` exists so that tests never need real product data.
- A number about Shakedown's results (defects found, accuracy, speed) states its denominator, its false positives and its run time, or it does not go in.
- The user always accepts the scope of a run. No role, flag or automation accepts it on the user's behalf.

## Development setup

You need Node.js 22 or newer. From a clone of the repository:

```sh
(cd skill/shakedown && npm ci)
npm test
```

Real-browser tests run when the skill's dependencies and any Chrome for Testing build are installed (`skill/shakedown/scripts/ab install`) and skip otherwise. Set `SHAKEDOWN_BROWSER=1` to make them required instead of skipped. The Playwright codification proof additionally needs `npm ci` in `fixture/vision`.

To check your environment, run `node <skill-dir>/scripts/doctor.mjs`; in a clone, `<skill-dir>` is `skill/shakedown`.

## Repository layout

- `skill/shakedown/`: the skill itself: `SKILL.md`, `references/`, `scripts/`, and the role agent templates in `skill/shakedown/templates/agents/`.
- `skill/shakedown/agents/`: role agents rendered for Claude Code.
- `agents/`: role agents rendered for Antigravity (experimental).
- `install.sh`: the installer for project and user scope.
- `kit/`: companion skills that ship alongside Shakedown.
- `fixture/`: a synthetic sample app and its material, used only by tests.
- `tests/`: the repository test suite run by `npm test`.

## Role agents

Edit only the templates in `skill/shakedown/templates/agents/`; never edit a rendered copy by hand. After changing a template, render the copies again:

```sh
node tests/support/render-agents.mjs
```

This rewrites `skill/shakedown/agents/` and `agents/`. The test "committed role agents equal their rendering" in `tests/runtimes.test.mjs` fails until every committed copy matches its template.

## Writing skill references

Every command a reference teaches the agent is one command per shell call, with the literal path `<skill-dir>/scripts/...`. No shell variables, no `&&` chains, no pipes and no redirects: agents run these lines as written, and composition makes them fragile and harder to approve. `tests/v45-shell-shape.test.mjs` enforces this rule.

## Versioning

Each release adds a `- X.Y.Z:` entry at the top of [CHANGELOG.md](CHANGELOG.md). `metadata.version` in `skill/shakedown/SKILL.md` must equal the newest release in the changelog, and a test fails when they drift apart. The version in each plugin manifest must equal that same version.

## Docs site

The documentation site is an Astro Starlight project in `site/`, with its own `package.json` and lockfile; the root test suite does not touch it. Pages live in `site/src/content/docs/`.

```sh
npm ci --prefix site
npm run dev --prefix site
npm run build --prefix site
```

The first command installs the site's dependencies, the second serves a local preview and the third builds it into `site/dist/`. The site is served under `/shakedown/`, and Astro does not add that prefix to links written in Markdown, so every internal link starts with `/shakedown/`, for example `/shakedown/reference/doctor/`. A change to `site/` is built on every pull request and deployed to GitHub Pages once it reaches `main`.

## Commits and pull requests

- Open pull requests against `main`.
- Use conventional commit messages, for example `fix: ...`, `feat: ...` or `docs: ...`.
- Keep one topic per pull request.
- A change in behavior comes with a test that covers it.
- Run `npm test` before you open the pull request.

## Reporting bugs

Use the "Bug report" issue form. It asks for the output of `node <skill-dir>/scripts/doctor.mjs`, the check itself and not `--fix`, so please run it before you file. Report security vulnerabilities privately as described in [SECURITY.md](SECURITY.md), never in a public issue. Planned work is listed in [ROADMAP.md](ROADMAP.md).

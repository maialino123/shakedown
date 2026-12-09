# Roadmap

This file tracks the work that remains before Shakedown is ready for a wide launch. The tracking issue is <https://github.com/maialino123/shakedown/issues/1>. Items are listed in dependency order; the order is not a promise of dates.

## In 5.1.0

- An install channel as a Claude Code plugin, through this repository's plugin marketplace.
- An Antigravity plugin, experimental.
- `install.sh` for Codex and omp, as before.
- `doctor`, which checks an install and, with your consent, bootstraps what is missing on first use.
- Any installed Chrome for Testing build is accepted.
- Real-browser tests run and pass in CI on Ubuntu 24.04.
- An opt-in planner role for `/shakedown pr` and `/shakedown explore`, enabled with `--plan`.
- Documentation site in `site/`, published to GitHub Pages from `main`.

## Next

- Record one complete Antigravity run on the sample app. Until then, Antigravity stays experimental.
- Compare runs with and without the planner on the sample app and on Toolshop.
- Make the planner the default for `/shakedown pr` if that comparison supports it. Until then, it stays opt-in with `--plan`.
- After the release reaches `main`, install from the GitHub URL on a clean machine through the Claude Code plugin and the Antigravity plugin, check that `doctor` exits 0, and confirm the command name the Claude Code plugin gives the skill.
- Showcase reruns on the new version: the sample app, Toolshop, Gitea, a Figma design-conformance case and a scenario-discovery case. Each one publishes the planner's plan, the scope lock, `report.md`, compressed evidence and a scorecard anyone can reproduce. Check the licences before publishing Toolshop and Gitea screenshots.
- A public Figma file for the sample app.
- A report screenshot in the README, taken from a published showcase run.
- A short demo video with captions, and a GIF for the README.
- A banner and a social preview image, after a licence review of the image-generation terms.
- Enable GitHub Discussions.
- Label concrete starter issues as "good first issue".
- Tag and publish the 5.1.0 release.
- A friendly round with early users, then launch posts and directory listings.

## Not planned

- Documentation in Vietnamese.
- A universal `npx` installer.
- Windows support; Windows stays unverified.
- Case studies from private projects.
- Commercial features.

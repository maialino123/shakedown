# Security policy

## Supported versions

Security fixes go into the latest minor release line only, 5.1.x. If you run an older version, upgrade to the latest release before reporting, and check whether the problem is still there.

## Reporting a vulnerability

Report vulnerabilities privately through GitHub private vulnerability reporting: open the repository's Security tab and choose "Report a vulnerability", or go straight to <https://github.com/maialino123/shakedown/security/advisories/new>.

Do not open a public issue, pull request or discussion for a vulnerability. Include the affected version, the runtime and install channel, the steps that reproduce the problem and what an attacker could achieve. Responses and fixes are best effort.

## Scope

In scope:

- `install.sh`.
- The scripts in `skill/shakedown/scripts/`, including the `scripts/ab` browser wrapper and `doctor.mjs`.
- Instructions in `SKILL.md` and `references/` that could lead an agent into an action the user did not allow, for example writing to staging or production without asking, or reading credentials.
- Handling of the browser profile directory `~/.shakedown/profiles`.

Out of scope:

- Vulnerabilities in `agent-browser` or Chrome for Testing; report those to their upstream projects.
- Vulnerabilities in the agent runtime that loads the skill.

## Handling evidence

A run's evidence and report can contain screenshots, DOM snapshots and network data from the product under test. Review and redact them before you share them with anyone. Never attach unredacted evidence to a public report, a public issue or a security advisory that will be published.

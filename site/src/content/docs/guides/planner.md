---
title: Planner (opt-in)
description: How the optional planner drafts a test plan before you accept the scope, and what that plan contains.
sidebar:
  order: 1
---

The planner is an optional role that drafts a test plan from what the run has already learned, before Shakedown proposes a scope. It is off unless you ask for it.

## Turning it on

Add `--plan` to either operation:

```text
/shakedown pr --plan
/shakedown explore checkout --plan
```

Without `--plan`, nothing planner-related happens: no planner worker starts, no planner instructions are loaded and no plan files are written.

## When it runs

The planner runs once per run, after route preflight and before the scope proposal. In `pr` that is after the routes have been checked in the browser and before the charter is drafted; in `explore` it is after discovery, preflight and the map review, and before the scope is drafted by journey. If you also pass `--scenarios`, the planner goes first and scenario discovery keeps its usual place.

## What the planner may do

The planner only reads. Its role agent, `shakedown-planner`, has the tools Read, Glob and Grep: it opens no browser, runs no command, writes no file and does not search the web. Main gives it a packet with the route preflight results, the full text of each requirement source and the authentication facts, never secret values. The planner returns its plan as JSON to the main session.

The main session then saves it and checks it:

```sh
node <skill-dir>/scripts/validate-plan.mjs --plan <run>/plan.json
node <skill-dir>/scripts/render-plan.mjs --plan <run>/plan.json --out <run>/plan.md
```

Main also opens the original of every citation to confirm that the quoted text is there and supports the expectation. An expectation without that support becomes a question for you, not a check.

## What a plan contains

`plan.json` follows the [plan schema](https://github.com/maialino123/shakedown/blob/main/skill/shakedown/references/plan.schema.json):

- **Requirement sources**, each with a citation that points to the source and quotes it word for word.
- **Readiness**: whether the app is reachable (taken from the preflight), a proposed authentication strategy or `undecided`, and whether the needed data and mocks exist.
- **Gaps**: what is still missing, which proposed checks each gap blocks, and the question that would settle it.
- **Proposed checks**, each with an expectation, a reason and a priority from `P1` to `P3`.
- **Deliberately excluded**: what was left out and why, always present even when empty.

## You still accept the scope

The plan is a proposal. Its checks feed the scope draft, `plan.md` is shown beside it, and you are asked one question at a time as usual. Acceptance is recorded in `scope-lock.json` with your name and how you accepted; the planner never accepts the scope and never edits the lock.

The planner stays opt-in until runs with and without it have been compared; see the [roadmap](https://github.com/maialino123/shakedown/blob/main/ROADMAP.md).

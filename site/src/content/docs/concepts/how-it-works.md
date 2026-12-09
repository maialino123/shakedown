---
title: How it works
description: The four stages of a Shakedown run, from an accepted scope to a verified, durable report.
sidebar:
  order: 1
---

Shakedown is an evidence-first product QA skill for coding agents (Claude Code, omp, Codex and Antigravity, experimental). Point it at a change (`/shakedown pr`) or a product area (`/shakedown explore <domain>`) and it:

1. **agrees the scope with you first.** It proposes a short checklist of expected behaviors, each tied to an independent source (ticket, spec, design, your answer), asks one question at a time, and records your explicit acceptance in a scope lock before any deep testing;
2. **tests in a real browser.** A dedicated Chrome for Testing profile runs every locked check × state × viewport and keeps screenshots, DOM facts and network evidence;
3. **verifies its own findings.** A separate read-only verifier upholds, downgrades or rejects each confirmed defect before you see it;
4. **leaves a durable report.** `report.json` is validated against a schema, rendered to `report.md`, and kept with its evidence in the run directory.

A report shows what was checked and how, with evidence, and what was blocked or left out. Shakedown is not a generic browser-automation tool, a test-suite runner, or an accuracy guarantee.

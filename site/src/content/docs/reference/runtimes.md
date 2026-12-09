---
title: Runtimes
description: Where each agent runtime finds the skill and its role agents, and what differs between runtimes.
sidebar:
  order: 4
---

| Runtime | Status | Channel | Skill (project) | Skill (user) | Role agents (project) | Role agents (user) |
| --- | --- | --- | --- | --- | --- | --- |
| Claude Code | supported | plugin | `<project>/.claude/skills/shakedown` | `~/.claude/skills/shakedown` | `<project>/.claude/agents` | `~/.claude/agents` |
| Codex | supported | installer | `<project>/.agents/skills/shakedown` | `~/.agents/skills/shakedown` | none | none |
| omp | supported | installer | `<project>/.claude/skills/shakedown` | `~/.omp/agent/skills/shakedown` | `<project>/.omp/agents` | `~/.omp/agent/agents` |
| Antigravity | experimental | plugin | `<project>/.agents/skills/shakedown` | `~/.gemini/config/skills/shakedown` | `<project>/.agents/agents` | `~/.gemini/config/agents` |

The paths are the ones `install.sh` writes for a project or user install. A plugin install lives in the runtime's own plugin cache instead. Antigravity paths are written only when `~/.gemini/config` exists as a real directory and no directory on the way to an Antigravity output is a symlink; otherwise `install.sh` skips them with a notice and installs the other runtimes.

The role agents are `shakedown-scenario`, `shakedown-tester`, `shakedown-verifier` and `shakedown-planner`; the planner runs only with `--plan`.

## Runtime notes

- **Codex:** the `workspace-write` sandbox blocks the browser's local socket; browser steps need a configuration that allows local sockets.
- **Scopes:** avoid installing project and user scope with different versions; runtimes differ in which one they prefer.

## Antigravity

Antigravity support is experimental. No complete run has been recorded yet, and the model tier and tool mapping for its role agents is inferred, not measured. If the plugin does not work for you, install with `install.sh` instead.

## Plugin channel

Plugin installs, for Claude Code and for Antigravity, come from the repository's default branch. Claude Code updates an installed plugin when the version in its manifest changes and the user updates the plugin, or turns on automatic updates. After a plugin is updated, `doctor` may report missing dependencies again; run `doctor --fix` again after the user agrees.

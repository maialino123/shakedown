---
title: Non-interactive runs
description: The permissions an unattended Claude Code run needs so the skill's commands run without approval prompts.
sidebar:
  order: 3
---

An unattended run has nobody to approve each shell command, so the runtime has to allow Shakedown's commands up front.

## Non-interactive permissions

Non-interactive runs (`claude -p`, `codex exec`) reject shell variables, compound commands and redirection without per-command approval, so the skill teaches one command per shell call by literal path. For unattended Claude Code runs, allow the wrapper and scripts in `.claude/settings.json`:

```json
{"permissions":{"allow":["Bash(<skill-dir>/scripts/ab:*)","Bash(node <skill-dir>/scripts/*)"]}}
```

`<skill-dir>` is the installed skill directory the installer prints. The allowlist only removes approval prompts; the scope lock still needs a human acceptance.

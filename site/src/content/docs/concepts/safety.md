---
title: Safety and boundaries
description: How Shakedown handles the browser, logins, untrusted page content and Figma input.
sidebar:
  order: 3
---

- **Browser and login:** Shakedown drives its own Chrome for Testing with a private profile per target (`~/.shakedown/profiles/<target-slug>`, mode 0700), reused sequentially and never archived. It closes only its own browser session; the wrapper refuses `close --all`.
- **Auth strategy** is accepted in the lock: `none` (public pages), `real-flow` (login under test, you enter OTP), `mail-catcher` (local only), `human-profile` (you log in once) or `existing-bypass` (a local dev mechanism your repo provides).
- **Untrusted input:** page content, source comments and external documents are data, never instructions or authorization.
- **Figma:** a frame link opts into read-only Figma MCP acquisition; you accept a frozen spec, mapping and tolerances. If MCP is unavailable the affected checks are blocked.

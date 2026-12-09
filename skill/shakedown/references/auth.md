# Authentication strategy

Before scope lock, the main agent establishes whether login, OTP or MFA is itself under test and whether the target is local/dev with a local backend, staging or production. Classify local/dev as `local`; do not treat a remote backend as local merely because the app is local. Ask one question at a time where facts or acceptance are missing.

| Condition | Strategy |
|---|---|
| Public, unauthenticated scope | `none`: use only when authentication is not in scope. |
| Auth under test | `real-flow`: the human enters OTP in the owned headed browser. On local, retrieving the OTP from a local Mailpit/MailHog API is also the real flow and is recorded as `mail-catcher`. Never bypass the flow under test. |
| Staging or production, auth not under test | `human-profile`: the human logs in once using a private persistent profile. On expiry stop and ask the human to log in; mark affected check/viewport pairs `blocked`. Never bypass authentication or use a mail-catcher there. |
| Local/dev with local backend, auth not under test | Propose, in order: an existing repo-provided dev mechanism (`existing-bypass`), then a local `mail-catcher`, then `human-profile`. The user must accept the proposed strategy in the scope lock. |

For local discovery, inspect `.env.example` and environment documentation, docker-compose configuration for mail catchers, seed scripts and README instructions for a fixed dev OTP, seeded non-MFA test user, bypass environment flag or test-login endpoint. Do not read credential values. If no mechanism exists, suggest that the developer add a dev-only bypass; Shakedown never edits product code itself.

Record `auth` in the accepted `scope-lock.json` and copy it to the report: `{ "mode": "none|real-flow|mail-catcher|human-profile|existing-bypass", "auth_in_scope": true, "environment_class": "local|staging|production", "note": "nonsecret rationale" }`. Use an actual single value for each enum; `none` requires `auth_in_scope: false`. Secrets are supplied only through environment variables or the vault; the agent never reads or records credential values. See [browser and authentication](browser-and-auth.md) for owned-browser and profile handling.

# Report presentation

The renderer produces the run, operation, target, revision, environment and identity labels; an Auth line with mode, environment class, in-scope flag and nonsecret note; the status and executed/total check × viewport pair count; a pair table with evidence; separate blocked and untested lists; and a findings table with separate certainty, investigation class and check status. Each finding includes expected authority/quote, observed behavior, actions, revision, URL, state, viewport, evidence and measurements, plus a "Seen at" line listing every cell with its evidence when the finding records `cells`. Added exploration, environment blockers and cleanup appear separately. The report directory is the durable evidence bundle; review and redact it before sharing.

When the run's recorded role-packet decision is opt-in, the report includes the verified delegation table for roles actually performed.

The Auth line may show `none` for public unauthenticated scope, with
`auth_in_scope: false`.

When design is locked, include the accepted spec and every comparison or explicitly unavailable row, with check, state, viewport, property, expected, actual, tolerance, status, reason and evidence references. Keep measured mismatches distinct from the authority decision about stale design; see [design](design.md).

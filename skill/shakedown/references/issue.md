# Optional issue publication

Only on explicit `--issue`, validate the completed report, review its evidence and redact sensitive data. Select actionable Confirmed `confirmed defect` findings with expected, observed and reproduction details; no actionable finding means no issue. Before any external write, perform the report freshness review and PR head check; unresolved stale results block publication. Confirm the target GitHub repository and signed-in identity without printing tokens.

Check `<run>/publication.json` for an existing issue URL and reuse it. Otherwise compose one reviewed `<run>/issue.md` covering all selected findings, expected/observed behavior, reproduction, revision and safe evidence references. Never upload raw profiles, authentication state or screenshots. Create at most one issue for the entire run:

```sh
gh issue create --repo <owner/repo> --title <title> --body-file <run>/issue.md
```

Immediately store the returned URL in `<run>/publication.json`. If authentication, network, or creation outcome is uncertain, report publication blocked rather than retrying blindly and risking a duplicate. Do not auto-close unrelated issues. PR report attachment is separate and never requires `--issue`.

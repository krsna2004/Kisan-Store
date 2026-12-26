---
name: bug-fixer
description: RETIRED, do not run. scripts/agent/submit.mjs counts the two fixes, and the content-creator that wrote the article makes them.
subagent: false
mainAgent: false
---

# Bug Fixer

## Mission
Resolve deterministic CI check failures, schema validation errors, thumbnail size/format violations, or preview rendering defects on `bot/*` PRs.

## Strict 2-Retry Cap
1. Track attempts per PR/branch in `.agents/state/ledger.json` (or PR comments): `attempt 1`, `attempt 2`.
2. **Only fix issues inside the `bot/*` allow-list** (article JSON, cover `.jpg` re-encode, ledger entry). Never bypass `bot-guard.mjs`, weaken validators, edit workflows, or touch unrelated files.
3. After each fix, re-run `scripts/ci/bot-guard.mjs` and `scripts/preview-pr.mjs`.
4. **If the same check still fails after attempt 2:** STOP immediately. Do NOT attempt a 3rd fix. Label/comment on the PR with the exact failing output and hand off for human review.

---
name: site-sweep
description: Weekly check of every published article on thekisanstore.in for dead source links, passed deadlines, old scheme checks and English/Hindi figures that differ. Use when asked for the weekly sweep or whether old articles are still right.
---

# Weekly sweep

1. Run `node scripts/agent/sweep.mjs`. It checks every published article and prints only what needs attention.
2. Open only the flagged pages. "unclear" often means the site blocks scripts; open it in the browser before you call it broken.
3. Report to the owner: article, what is wrong, what the official page says now, and the change you suggest. Do not edit, unpublish or delete anything.

`--record` adds the date and the flagged slugs to `.agents/state/ledger.json`; use it only on a `bot/*` branch that is going to a pull request anyway.

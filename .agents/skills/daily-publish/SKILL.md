---
name: daily-publish
description: The scheduled run for thekisanstore.in. Writes and publishes what is due today, one buying guide and one government scheme a day and one Astawan article a week. Use for the daily automation, or when asked to run today's articles.
---

# Today's articles

Nobody is watching this run. Never ask a question and wait. When something fails, leave it for the owner and go on.

1. `git switch main && git pull --ff-only && node scripts/agent/due.mjs`. If it fails, stop and report. On STOP or "Nothing to write", go to step 4.
2. Start one `content-creator` for each DUE line, **all in the same step**, each with only its category. Add no other agent. If agents cannot be started here, follow `.agents/agents/content-creator/agent.md` yourself, once for each line.
3. When all are back, publish everything that was sent with one command:
   `node scripts/release-pr.mjs <number> <number> --wait`
   Never add `--supervised-confirm` here. BLOCKED or WAITS: leave that pull request open.
4. Report one line for each article: the live link, or why there is none. Do not open or re-read the articles. Then stop.

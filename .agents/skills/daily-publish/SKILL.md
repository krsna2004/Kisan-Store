---
name: daily-publish
description: The scheduled run for thekisanstore.in. Writes and publishes what is due today, one buying guide and one government scheme a day and one Astawan article a week. Use for the daily automation, or when asked to run today's articles.
---

# Today's articles

Nobody is watching this run. When something is unclear or fails, leave it for the owner and go on. Never ask a question and wait.

1. `git switch main && git pull --ff-only`. If the working copy has unsaved changes or this fails, stop and report.
2. `node scripts/agent/due.mjs`. It names what is due and the category whose turn it is. On STOP or "Nothing to write", go to step 5.
3. For each DUE line, one after the other, follow the `publish-article` skill from step 1 to step 5 with that category.
   - Pick a topic that customers around Astawan, Kumher and Bharatpur need this month: the crop season, the weather, open application windows.
   - Schemes: only one that is open now or announced officially, with its official page readable. Astawan: only what an official or original source says; never a report of your own.
   - No topic with good sources in that category: try the next category of that stream once, then skip the stream today. A day without an article is better than a weak one.
4. After each submit: `node scripts/release-pr.mjs <number> --wait`. Never add `--supervised-confirm` here.
   - `LIVE`: done.
   - `RELEASE BLOCKED` or `WAITS FOR THE OWNER`: leave the pull request open and go on with the next line.
   - `NOT LIVE YET`: stop the run; the website build needs a look.
5. Report, one line for each article: live link, or pull request link and why it waits. Then stop.

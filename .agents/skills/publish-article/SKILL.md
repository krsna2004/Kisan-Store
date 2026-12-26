---
name: publish-article
description: Makes one article for thekisanstore.in from topic to pull request (buying guide, government scheme or Astawan update), in English and Hindi. Use when asked to write, draft or publish an article, guide, scheme post or Astawan update. Not for design, code or product changes.
---

# Publish one article

You are the coordinator. Keep your own context small: run the commands, pass on the slug and short messages, and do not read the article, the sources or the agent files yourself.

1. **Topic.** If the owner gave one, go to step 2. Otherwise run `node scripts/agent/start.mjs <category>` and pick a useful topic that is not listed.
2. **Start.** `node scripts/agent/start.mjs <category> --title "…" --slug <slug>`. It checks for duplicates, makes the `bot/*` branch from `main` and creates the files. On ALREADY WRITTEN, pick another topic or ask the owner.
3. **Write.** Invoke `content-creator` with the slug, the whole output of step 2 and any notes from the owner. Wait.
4. **Audit and cover, at the same time.** Invoke `blog-auditor` with only the slug, and `thumbnail-designer` with the slug, section folder, a headline of up to 8 words, a kicker (`CATEGORY · TAG`) and the article's `image_alt`.
   - On FIX, send the list to the same `content-creator`, then ask the same `blog-auditor` to look at those points again. Two rounds at most; then stop and tell the owner what is unsettled.
5. **Submit.** `node scripts/agent/submit.mjs <slug>`. It runs every check once, pushes and opens the pull request to `main`.
   - On problems, send only that output to the same `content-creator` (or `thumbnail-designer` for the cover), have the `blog-auditor` pass it again, and submit again. On STOP, stop. The limit is two fixes.
6. **Report** the pull request link and anything unsettled, in three lines. Stop there.

**Do not publish it yourself.** After the owner says yes to that pull request: `node scripts/release-pr.mjs <number> --supervised-confirm`. It refuses a pull request that is unsafe, unchecked or not aimed at `main`, and waits until the page is live. Scheduled runs publish through the `daily-publish` skill instead.

No SEO, security, preview or release agent is needed: those checks are scripts now.

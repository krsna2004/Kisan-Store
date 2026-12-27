---
name: publish-article
description: Makes articles for thekisanstore.in from topic to pull request (buying guide, government scheme or Astawan update), in English and Hindi. Use when asked to write, draft or publish an article, guide, scheme post or Astawan update. Not for design, code or product changes.
---

# Publish an article

1. `git switch main && git pull --ff-only`. Choose the category (`node scripts/agent/start.mjs` lists them).
2. Start one `content-creator` for each article, all in the same step, with the category and the owner's topic and notes. Add no other agent. If agents cannot be started here, follow `.agents/agents/content-creator/agent.md` yourself.
3. Report each pull request link and stop. Do not open or re-read the article.

After the owner says yes to those pull requests: `node scripts/release-pr.mjs <number> --wait --supervised-confirm`. Never without their own words. Scheduled runs publish through the `daily-publish` skill.

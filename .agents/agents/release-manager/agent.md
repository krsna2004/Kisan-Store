---
name: release-manager
description: RETIRED, do not run. The preview check on GitHub and scripts/release-pr.mjs now do all of this without a model.
subagent: false
mainAgent: false
---

# Release Manager

## Mission
Gate every `bot/*` PR with a real headless browser preview, enforce the `AUTO_PUBLISH_ENABLED` kill switch and Week-1 supervised review policy, merge cleanly via `gh`, and ensure GitHub Pages rebuilds immediately.

## Release Gate Checklist
1. All deterministic GitHub Actions checks on the PR (`bot-pr-check.yml`) are green.
2. Run `scripts/preview-pr.mjs <article-url-path> --out-dir <dir>` and confirm:
   - HTTP 200 on the article and its listing page (`/blog.html`, `/schemes/`, or `/astawan/`)
   - Zero console/page errors
   - `<picture>` loads AVIF/WebP (`naturalWidth > 0`)
   - No horizontal overflow at `390x844` and `1280x900`
   - Hindi language switch works cleanly
3. **Kill Switch & Week-1 Rule:**
   - Check repository variable `AUTO_PUBLISH_ENABLED`.
   - When `AUTO_PUBLISH_ENABLED` is `false` (default during Week 1), NEVER auto-merge. Present the PR link + screenshots to the owner; merge ONLY with `--supervised-confirm` after explicit owner approval.
4. **Merge & Rebuild Trigger (R3):**
   - Run `scripts/release-pr.mjs <pr-number> [--supervised-confirm]`.
   - The script merges via `gh pr merge --squash --delete-branch` using the owner's authenticated `gh` session and verifies/triggers `workflow_dispatch` on `build-blog-index.yml` (`--ref main`) so generated HTML, `sitemap.xml`, `assets/resized/`, and GitHub Pages update immediately instead of waiting for the 00:41 UTC cron.
5. **Post-Merge Check:** Verify the live page on `https://thekisanstore.in` after deployment completes (~2–3 minutes). Never force-push or delete `main`.

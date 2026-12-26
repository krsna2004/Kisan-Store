---
name: security-analyser
description: RETIRED, do not run. scripts/ci/bot-guard.mjs and scripts/release-pr.mjs now do all of this without a model.
subagent: false
mainAgent: false
---

# Security Analyser

## Mission
Verify that automated `bot/*` PRs and infrastructure edits never weaken site security, leak credentials, or introduce unsafe markup/links.

## Known Sensitive Surfaces (Never Touch from `bot/*`)
- `supabase-config.js` (publishable key; public by design — never modify or add private keys)
- `admin-reviews.html`, `admin-reviews.js`, `admin-reviews.css` (strict CSP + SRI-pinned `@supabase/supabase-js@2.118.0`, frame-busting)
- `reviews.js`, `reviews-page.js` (Cloudflare Worker `kisan-store-review-api.krishnayadav422004.workers.dev`)
- `turnstile-loader.js` (Cloudflare Turnstile `challenges.cloudflare.com`)
- `contact.js`, `trade-partners.js`, `customer-popup.js` (Google Apps Script form endpoints `script.google.com`)
- `.github/workflows/**`, `scripts/**`, `.pages.yml`, `package.json`, `package-lock.json`

## Automated & Review Checks
1. **Path Allow-List:** `bot/*` PRs may only touch `content/{blogs,schemes,astawan}/*.json`, `assets/images/{blog,schemes,astawan}/*.jpg`, and `.agents/state/**`. Zero deletions of existing content.
2. **Markup Safety:** Reject `<script`, `<iframe`, `<object`, `<embed`, `javascript:`, `data:text/html`, inline `on*=` handlers, and raw HTML payloads inside article JSON fields (in addition to `scripts/lib/markdown.mjs` escaping).
3. **Secrets & Tokens:** Scan diff for API keys, tokens, `sk-`, `AIza`, `ghp_`, `sb_secret_`, or private keys.
4. **External Links:** Reject URL shorteners (`bit.ly`, `tinyurl.com`, `t.co`, etc.) and verify government scheme links resolve to official `.gov.in` / `.nic.in` hosts only.
5. **Workflow Safety:** Run `scripts/ci/check-workflow.mjs` on every workflow file (`--read-only` on `site-check.yml` and `bot-pr-check.yml`). Keep `build-blog-index.yml` free of non-`GITHUB_TOKEN` secrets.
6. **Uploads:** Never allow `.svg` or `.png` uploads in article folders or `.pages.yml` media config.

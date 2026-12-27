# SEO Tools & External Connections

Status and setup instructions for every search, indexing, local-presence and Core Web Vitals tool connected to The Kisan Store (`https://thekisanstore.in`).

## 1. Semrush MCP

Checked live on 27 December 2026:

- **Local Presence (`local_presence` → `business_locations`):** Returned `setup_required`: *"No business locations in this account yet. Add your first location in the Local Dashboard: connect your Google Business Profile or set it up manually."*
  - Setup link: https://www.semrush.com/kb/1391-semrush-local?utm_medium=antigravity&utm_source=mcp
- **Keyword Research, Organic Research, Site Audit, Backlinks, Position Tracking, Competitors Research, Traffic Overview:** Connected, currently returning `available: false` (*"The user's Semrush account has no API units left for this report."*).
  - Access / units page: https://www.semrush.com/mcp-access
- **AI Overview Prompt Tracking (`aio_prompt_tracking`):** Account does not have Enterprise AIO access rights.

Once Semrush Local is configured with the Google Business Profile, re-run read-only reports (`business_location`, `listings`, `reviews_overview`, `gbp_metrics`).

## 2. Google Search Console API (`scripts/seo/gsc-report.mjs`)

Read-only Node 22 script pulling striking-distance keywords (positions 5–25), CTR gap pages (< 3% CTR, ≥ 10 impressions), Devanagari/question queries, and sitemap health.

When data is available, it saves `.agents/tmp/gsc-opportunities.json` (gitignored), which `scripts/agent/start.mjs` reads automatically to surface demand signals for new articles.

Activation steps:
1. Enable `searchconsole.googleapis.com` on Google Cloud project `the-kisan-store` (or pass `GSC_QUOTA_PROJECT`).
2. Verify `https://thekisanstore.in/` (or `sc-domain:thekisanstore.in`) in Google Search Console under the same account, or provide `GSC_ACCESS_TOKEN` / `GOOGLE_APPLICATION_CREDENTIALS` (`webmasters.readonly` scope).
3. Run:
   ```sh
   node scripts/seo/gsc-report.mjs
   ```

Use `node scripts/seo/gsc-report.mjs --check` to test connectivity without failing automation.

## 3. PageSpeed Insights v5 & CrUX Field Data (`scripts/seo/psi-crux-check.mjs`)

Checks real-user 75th-percentile Chrome UX Report field metrics (LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1) and Lighthouse scores for `/`, `/products.html`, `/products/boring-pipes/`, `/blog/borewell-pipe-size-guide/`, and `/schemes/rajasthan-krishi-yantra-subsidy/`.

Unauthenticated requests to PageSpeed Insights hit HTTP 429 on shared quota. Set `PSI_API_KEY` (or `GOOGLE_API_KEY`) and run:
```sh
PSI_API_KEY=... node scripts/seo/psi-crux-check.mjs
```

## 4. IndexNow (`scripts/integrations/indexnow.mjs`)

Uses the root verification key file `85d981b5800835702143fa7cecccc0c5.txt` to notify Bing, ChatGPT Search, Microsoft Copilot, DuckDuckGo, and Yandex when pages are published or updated.

- Preview payload without network calls:
  ```sh
  node scripts/integrations/indexnow.mjs --all --dry-run
  ```
- Automated hooks:
  - `scripts/release-pr.mjs` submits newly live URLs (and paired `/hi/` URLs) after verifying HTTP 200.
  - `scripts/ci/commit-generated.sh` submits changed `sitemap.xml` URLs (`--since HEAD~1`) after pushing to `main` in GitHub Actions (skipped on local test runs).

## 5. Atom Feed & AI Knowledge Base

Generated deterministically on every `node scripts/build.mjs`:
- `/feed.xml` (`scripts/build-feed.mjs`): Atom 1.0 feed of the latest 50 published guides, schemes, and Astawan updates. Submit `https://thekisanstore.in/feed.xml` in Google Search Console and Bing Webmaster Tools.
- `/llms.txt` and `/llms-full.txt` (`scripts/build-llms.mjs`): concise overview and full plain-text reference of store details, products (with verified specs and confirmed prices only), guides, schemes (with `.gov.in`/`.nic.in` source links), and Astawan updates.

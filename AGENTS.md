# AGENTS.md — Multi-Agent Content Automation Guide (`krsna2004/Kisan-Store`)

This repository powers **https://thekisanstore.in** (The Kisan Store — Hardware, Sanitaryware & Pipes, Astawan, Kumher, Bharatpur, Rajasthan). It is a hand-written HTML/CSS/JS site with a custom Node.js (ESM) static site generator (`node scripts/build.mjs`), Pages CMS (`.pages.yml`), and legacy GitHub Pages hosting from `main`.

> **Brand Scope Rule (Locked):** Do **NOT** publish general `technology`, AI news, or `business` news to this repository. Those belong exclusively in the separate repository for `news.thekisanstore.in`.

---

## 1. Active Content Streams (3 Streams)

| Stream | Source Path | Built URL | Categories / Topics | Strict Source Rule |
|---|---|---|---|---|
| **Daily Buying Guides** | `content/blogs/<slug>.json` | `/blog/<slug>/` | `buying-guides`, `plumbing`, `sanitaryware`, `hardware`, `borewell-irrigation`, `engine-oil-lubricants`, `tractor-spares`, `home-improvement`, `store-news` (`BIS` as tag) | Optional `sources[]` for standards/manufacturer specs (strongly encouraged; include `checked: "YYYY-MM-DD"`) |
| **Government & Farmer/MSME Schemes** | `content/schemes/<slug>.json` | `/schemes/<slug>/` | `content/scheme-categories/*.json` (`central-farmer-schemes`, `rajasthan-farmer-schemes`, `irrigation-solar-subsidies`, `farm-machinery-implements`, `rural-housing-water`, `msme-rural-business`) | **Mandatory** `>= 1` official `.gov.in` / `.nic.in` URL + `checked: "YYYY-MM-DD"` on every source. Non-official URLs fail the build. |
| **Weekly Astawan & Local Area Hub** | `content/astawan/<slug>.json` | `/astawan/<slug>/` | `content/astawan-topics/*.json` (`agriculture-farming`, `weather-climate`, `markets-mandi-prices`, `government-schemes-notices`, `local-news-updates`, `businesses-shops`, `events-community`, etc.) | **Mandatory** linked source + `checked: "YYYY-MM-DD"` for `Official announcement or government scheme` and `Based on other sources`. `Official announcement or government scheme` must cite `.gov.in` / `.nic.in`. |

### Editorial & Bilingual Requirements
- **Author:** Automated drafts MUST use `"author": "the-kisan-store-desk"` (`content/authors/the-kisan-store-desk.json`). Never attribute automated posts to a real person unless that person explicitly wrote and approved the article.
- **Bilingual (English + Hindi):** Every automated post MUST include natural Hindi translations for `title_hi`, `description_hi`, and `content_hi` (word count >= 25% of English body so `hindiStatus()` returns `"complete"`).
- **Filename rule:** Every new article JSON file MUST be named `<slug>.json` to match `.pages.yml`.
- **Reserved slugs:** Never use `category` or `page` as an article slug (reserved for `/blog/category/<slug>/` and `/*/page/<n>/`).
- **Thumbnails:** Final cover images MUST be `1200x675` (16:9) JPEG under **100 KB** (`assets/images/{blog,schemes,astawan}/<slug>.jpg`) produced by `scripts/thumbnails/compose-thumbnail.mjs` (hybrid Sharp + SVG `KH` mark compositor). Raw `.png` artwork MUST NEVER be committed.

---

## 2. Branch Naming & Ownership Boundaries

| Actor / Branch | Allowed Paths | Purpose |
|---|---|---|
| **Content Bots** (`bot/<category-or-stream>-YYYY-MM-DD[-suffix]`) | `content/blogs/*.json`, `content/schemes/*.json`, `content/astawan/*.json`, `assets/images/blog/*.jpg`, `assets/images/schemes/*.jpg`, `assets/images/astawan/*.jpg`, `.agents/state/**` | Automated daily/weekly content PRs. Must NOT edit HTML/CSS/JS, `scripts/`, `.pages.yml`, `assets/resized/`, or delete published posts. |
| **Pages CMS** (`main` direct commits) | Configured `.pages.yml` entries & media folders | Owner edits from mobile/desktop. |
| **`github-actions[bot]`** (`main` direct commits) | Only paths in `scripts/lib/generated-paths.mjs` | Rebuilt HTML, indexes, `sitemap.xml`, `llms.txt`, `assets/resized/`, `content/reports/health.json`. |
| **Claude Code (`claude/*`) & Human Developers** | Full repo (code, UI, templates, `scripts/`, `tests/`, `.pages.yml`, `AGENTS.md`) | Infrastructure and design changes. Do NOT modify the same content file concurrently with an open `bot/*` PR. |

Allowed `<category-or-stream>` prefixes for `bot/*` branches:
`buying-guides`, `plumbing`, `sanitaryware`, `hardware`, `borewell-irrigation`, `engine-oil-lubricants`, `tractor-spares`, `home-improvement`, `store-news`, `schemes`, `astawan`.

---

## 3. Hybrid Runtime & Guardrails

- **Antigravity (VM / scheduled triggers):** Researches official sources, drafts bilingual JSON, generates artwork outside the repo, composites `1200x675` JPG via `scripts/thumbnails/compose-thumbnail.mjs`, runs `scripts/preview-pr.mjs` (Playwright EN/HI mobile & desktop checks), and opens PRs on `bot/*`.
- **GitHub Actions (`.github/workflows/bot-pr-check.yml`):** Strictly read-only (`contents: read`, `persist-credentials: false`, zero secrets). Runs `scripts/ci/bot-guard.mjs` + full throwaway build + validation, SEO, CMS config/coverage, and Markdown tests.
- **Branch Protection (`main`):** Soft protection only (no force-push / no branch deletion) so Pages CMS direct commits and `github-actions[bot]` rebuild commits continue working without interruption.
- **Kill Switch (`AUTO_PUBLISH_ENABLED`):** GitHub Actions repository variable (`vars.AUTO_PUBLISH_ENABLED`). Default is `false` (Week-1 supervised mode). When `false`, `scripts/release-pr.mjs` refuses to merge unless `--supervised-confirm` is explicitly passed by a human operator.
- **Rebuild After Merge (R3):** Merges made with `GITHUB_TOKEN` do not trigger `build-blog-index.yml`. `scripts/release-pr.mjs` merges via the owner's `gh` login and triggers `gh workflow run build-blog-index.yml --ref main` if needed so new pages deploy immediately.
- **Agent State:** All deduplication ledgers, retry counters, and sweep logs live in `.agents/state/` — NEVER under `content/` (which would fail `scripts/check-cms-coverage.mjs`).

---

## 4. Agent Team (`.agents/agents/`)

1. [`content-creator`](.agents/agents/content-creator/agent.md) — Researches verified facts and writes bilingual JSON articles.
2. [`thumbnail-designer`](.agents/agents/thumbnail-designer/agent.md) — Generates uncluttered artwork and runs the Sharp+SVG compositor.
3. [`blog-auditor`](.agents/agents/blog-auditor/agent.md) — Daily PR fact/citation/Hindi audit + weekly full-site sweep.
4. [`seo-checker`](.agents/agents/seo-checker/agent.md) — Verifies titles, meta descriptions, canonicals, JSON-LD, categories, pagination, and sitemap.
5. [`security-analyser`](.agents/agents/security-analyser/agent.md) — Reviews diffs against sensitive site surfaces, CSP, Markdown safety, and `bot/*` allow-lists.
6. [`bug-fixer`](.agents/agents/bug-fixer/agent.md) — Fixes deterministic CI failures with a strict **2-retry cap**.
7. [`release-manager`](.agents/agents/release-manager/agent.md) — Runs Playwright preview, checks kill switch & PR checks, merges via `gh`, and verifies post-merge deploy.

---

## 5. Browser & CSS Compatibility Rules
- Every root `.js` file (`blog.js`, `schemes.js`, `astawan.js`, `home.js`, `website-search-panel.js`, etc.) MUST remain ES2018-compatible (no `?.`, `??`, `.flatMap(`, `\p{`, `.replaceAll(`, `.at(`, `||=`, `&&=`).
- Every root `.css` file using `clamp()`, `min()`, or `max()` MUST declare a plain fallback value right before it, and avoid `inset`, `margin-inline`, and `padding-inline`.
- `package.json` MUST keep `"sharp"` as its sole devDependency; never add runtime npm packages.

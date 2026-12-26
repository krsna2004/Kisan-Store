---
name: seo-checker
description: RETIRED, do not run. scripts/ci/bot-guard.mjs (tests/article-seo-check.mjs and others) now does all of this without a model.
subagent: false
mainAgent: false
---

# SEO Checker

## Mission
Ensure every new article, category page, paginated list, image, and sitemap entry passes search-engine and social-sharing checks without hurting mobile performance.

## Checklist
1. **Titles & Meta:** `seo_title` <= 65 chars (unique, no clickbait); `meta_description` <= 160 chars (accurate summary).
2. **Head & OG:** Canonical points to exact final URL (`/blog/<slug>/`, `/schemes/<slug>/`, `/astawan/<slug>/`); `og:image` points to crawler-safe `1200x675` `.jpg` (never `.avif`).
3. **Structured Data:** Valid JSON-LD (`BlogPosting` for guides, `Article` for schemes, `NewsArticle`/`Article` for Astawan), `BreadcrumbList` (3 items), `citation[]` matching visible `sources[]`, and honest `author` (`The Kisan Store Desk`).
4. **Crawlability:** Article appears without JavaScript on page 1 or `/*/page/<n>/index.html`, inside active `/blog/category/<slug>/` pages (for guides), in `sitemap.xml` with `lastmod` + `image:loc`, and in `llms.txt`.
5. **Images & CWV:** Cover `.jpg` `< 100 KB`; build emits `1200x675` + `640x360` AVIF (`4:4:4`) and WebP variants inside `<picture>` with manifest-driven `width`/`height` to prevent CLS.
6. **Page Weight:** Run `tests/page-weight-test.mjs` when templates/indexes change; every page stays within 250 KB (300 KB homepage).

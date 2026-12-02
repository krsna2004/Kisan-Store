# Phase 4 report: blog and Astawan publishing, article SEO

Branch `cms-seo-restructure`. Not merged and not deployed: `main` is unchanged at `f8121f9`, and the live site still runs the Phase 1–3 version.
**4E (C1/C2, the UPVC table corrections) was not done.** The owner has not approved it.

## What changed

| Sub-phase | Commits | Result |
|---|---|---|
| 4A | `25fca6b`, `8cb2787`, `23cb7da` | Article text is converted to HTML at build time, safely; raw HTML in an article is shown as text. New CMS lists: Blog Categories, Astawan Topics (8 existing + 2 approved), Authors. A reversible migration moved the articles to these lists. New phone-friendly forms. |
| 4B | `284681a` | Astawan pages on the shared builder:<br>• bilingual cards;<br>• topic grid generated from the topic list;<br>• list readable without JavaScript;<br>• content type and sources shown on the page;<br>• NewsArticle/Article + BreadcrumbList. |
| 4C | `9c4001a` | Static guides at `/blog/<slug>/`. Old `blog-post.html?slug=` links forward to them. Internal links, indexes and the sitemap now use the new addresses, and article URLs carry `lastmod`. The blog-index file shrank from 148 KB to 30 KB. |
| 4D | `8058fdb`, `724feb3` | Build-stopping checks:<br>• missing category, topic or author;<br>• missing, invalid or duplicate web address;<br>• official or externally sourced Astawan article without a source link.<br>New warnings, `tests/articles-test.mjs`, `docs/articles.md`, keyboard-scrollable tables. |
| Phone test | `e4e7dc2`, `303e630` | Titles are trimmed before building the page title (found in the phone test). The two phone-test pages were removed (owner approved). |
| 4F | `a6e0269`, `85c5c46` and this report | Verification tools, a blog language-switch test, plain-language CMS validation messages, and a catalogue test that checks seeded values only. |

**Owner decisions recorded:**
- Static `/blog/<slug>/` pages, with the old links forwarded.
- No Hindi URLs.
- An Authors list.
- 2 new Astawan topics.
- Content type "Original report":
  - the owner confirmed it for the test article "test 2", which they then deleted in the CMS;
  - the only remaining Astawan article, "Mustard Sowing Delayed…", also has "Original report" (set by the migration). It was not changed in 4F.

## Verification (4F, on the final commit)

### 1. Existing blog and Astawan URLs, old-link forwarding
- **Baseline URLs:** all 36 Phase 0 URLs still resolve locally. That includes the 4 `blog-post.html?slug=` URLs, which are served by `blog-post.html`.
- **Old links in a browser** (phone and desktop): each of the 4 old links ends on `/blog/<slug>/`, and a `#hash` is kept.
- **Unknown slug:** stays on `blog-post.html` and shows "Article not found" with the list of guides. Its canonical is set to `/blog.html` and it gets `noindex, follow` in the browser. The raw HTML has no static `noindex`, so Google can still follow the forwarding.
- **Live site:** only the 4 new `/blog/<slug>/` URLs return 404. This is expected, because they are not deployed yet.

### 2. Language switching
- **Every blog article:**
  - the Hindi title is shown;
  - complete Hindi text replaces the English;
  - partial Hindi is shown with its note;
  - an article with no Hindi text shows the English article plus the Hindi-only note;
  - the choice is kept on the next article;
  - switching back to English works.
- **Astawan article:** the title, body and date switch.
- **Astawan list and the blog list:** switch as before (smoke test).

### 3. Canonical, Open Graph and structured data
`tests/article-seo-check.mjs`: 571 checks over 5 article pages, the list pages, indexes and sitemap. **0 problems.**
- **Canonical:** equals the page's own URL.
- **Open Graph:**
  - `og:url` equals the canonical;
  - `<title>` and `og:title` come from the SEO title, or "Title | The Kisan Store" (blog) or "Title | Astawan Local Information";
  - `og:type` is article, `og:image` exists, and `article:published_time` is set.
- **Article structured data:**
  - BlogPosting for guides; NewsArticle for Original report / Interview / Official announcement, otherwise Article;
  - `headline` equals the h1;
  - dates equal the CMS dates;
  - author equals the visible byline ("The Kisan Store" when there is no author);
  - the publisher logo exists;
  - every citation is one of the article's sources;
  - `keywords` appear only when tags exist.
- **BreadcrumbList:** Home › Buying Guides (or Astawan) › title, ending at the canonical. Every item resolves.
- **Duplicates:**
  - `/blog/index.html` and `/astawan/index.html` point their canonical to the main list page;
  - `blog-post.html` has no static canonical.

The checker was mutation-tested: a changed canonical, a broken breadcrumb, a wrong date, removed article text, a broken link and a `?slug=` URL in the sitemap were each detected.

### 4. Article text without JavaScript

| Page | Words in raw HTML (SEO snapshot) | Phase 0 |
|---|---|---|
| `/blog/upvc-vs-cpvc-vs-pvc-pipes/` | 2,069 | 15 (`?slug=` page) |
| `/blog/how-to-choose-the-right-pipes/` | 1,448 | 15 |
| `/blog/choose-right-plumbing-path/` | 361 | 15 |
| `/blog/happy-diwali-wishes-the-kisan-store/` | 232 | 15 |
| `/astawan/mustard-sowing-delay-astawan-farmers/` | 929 | rendered |

For every article, the first and last plain paragraphs of the CMS text appear in the raw HTML, and at least 90 % of its words are present. Both lists (`blog.html`, `astawan.html`) contain links to all published articles without JavaScript.

### 5. Sitemap, search index, internal links, listings
- **Sitemap:** 23 URLs, all resolving locally, with no `?slug=` URLs and no drafts. Article URLs equal the published articles and carry `lastmod` (last updated date, else publication date).
- **Search indexes** (`blog-index.json`, `astawan-index.json`): exactly the published articles, with no article text. Every `url` resolves, and categories are names, not slugs.
- **Site search** finds a guide and links to `/blog/<slug>/` (smoke test, phone and desktop).
- **Homepage guides carousel:** links to `/blog/<slug>/` only.
- **Internal links and images:** every internal `href`/`src` on the article pages, the list pages and the forwarder resolves to a file.

### 6. Pages CMS configuration and phone editing
- **Field check:** `tests/cms-config-check.mjs` passes (53 files). Every stored key has a field, so a save never drops data. Every select value and pattern holds, every reference points to an existing entry, and the Astawan "Type of Article" choices equal the build's list.
- **Re-checked against the current Pages CMS documentation** (pagescms.org, 1 Dec 2026):
  - `reference` with `collection`, `value`, `label`, `search` (the searched fields exist in the target lists) and `multiple`;
  - `filename` object with a template and `field: false` (`{fields.slug}` is a documented token);
  - `view` with `primary`, `fields`, `search`, `sort` and `default.sort`/`default.order`;
  - `create.label`;
  - date `default: ""` (empty instead of today);
  - string `list: true`;
  - object `list`;
  - select `default`;
  - `pattern`.
  - **New in 4F:** `pattern` is now in its documented `{regex, message}` form. A phone user who types an invalid web address or source link sees a plain explanation instead of a generic refusal. The rules themselves are unchanged.
- **Phone workflow** (form order, top to bottom): title, category/topic, type (Astawan), summary, cover image + alt text, article text, sources (Astawan), author, dates, status (Draft by default), featured, tags, related items, Hindi fields, then the SEO fields at the bottom. Required fields are kept to the minimum. Guide: `docs/articles.md`.
- **Owner's phone test on the branch** (1 Dec 2026, checked in the GitHub commits):

  | What was saved | What the build did |
  |---|---|
  | Published a blog article | Page, list, index, sitemap and forwarder created |
  | Published an Astawan "Original report" without a source | Page created (correct: no source needed) |
  | Deleted both | Removed from lists, index, sitemap and forwarder; pages reported as stale, then removed with approval |
  | Hindi brand name for Trilok | Shown on the product page in Hindi mode |

  All builds were green.

### 7. Remaining warnings, errors and untested behaviour

**Content check: 0 errors, 0 stale pages, 15 warnings.** All 15 are content gaps for the owner; none blocks publishing.

| Warning | Item |
|---|---|
| Missing alt text | Products High Pressure Shower, Valve, Water Tank; guide "how to choose the right plumbing path" |
| Missing SEO title and meta description | the same 3 products; the same guide |
| All-lowercase title | "how to choose the right plumbing path" (C4) |
| Hindi title without Hindi text | "how to choose the right plumbing path" |
| Hindi text under a quarter of the English | "How to Choose the Right Pipes…" (C3) |

**Accessibility** (axe, phone and desktop, English and Hindi), compared with Phase 0:
- the `list` violation on the article page is gone;
- the colour-contrast, label-mismatch and link-in-text-block findings come from the site-wide header, footer and hero, are unchanged, and are planned for Phase 9;
- no new violations.

**Not tested, or limited:**
- **From the phone:** the Draft stage, the source rule (official notice without a source stops the build) and the Author picker. Each is covered by `tests/articles-test.mjs` on real build output.
- **Google's handling of the JavaScript forwarding** can only be confirmed after deployment, in Search Console. Moving the 4 guides in search results may take weeks. No ranking or AI-visibility outcome is claimed.
- **Rich Results Test / Schema validator:** not run (they need the deployed URLs). The structured data follows schema.org types and the checks above. Run Google's Rich Results Test on one guide and one Astawan article after deployment.
- **Astawan article cover image** has no `width`/`height`. Measured layout shift is 0, and Lighthouse CLS is 0. It is left for Phase 9 (same as before Phase 4).
- **Hindi share data:** Open Graph is English only (one URL per article, as decided).

**Visual comparison with `main`** (390/1280 px, English/Hindi):
- homepage, blog list and catalogue: pixel-identical;
- Astawan page: taller, because of the 2 new topics;
- Astawan article: changes only in the info line (author, type);
- the product "Boring Pipes" in Hindi shows the owner's "त्रिलोक" brand name.

The new guide pages were compared side by side with the old `?slug=` rendering, which was reviewed in 4C. They have the same design, plus:
- a breadcrumb line;
- the byline;
- readable dates;
- real tables and lists.

**Lighthouse, local lab, mobile:** 1 run in 4F against the median of 3 in Phase 0, so differences of a few points are noise.
- Blog article performance 75 → 99, with 9 → 7 requests.
- Blog list 90 → 99.
- Other pages within ±3.
- SEO 100 everywhere.
- Layout shift 0 on all article and list pages (5 loads each).

### 8. Article wording, images and content unchanged
`tests/content-integrity-check.mjs` compares `f8121f9` (before Phase 4) with the branch: 95 checks, **0 problems**.

**Byte-identical in every existing article** (4 guides, 1 Astawan article):
- title, Hindi title, summary, Hindi summary;
- article text and Hindi article text;
- image and alt text;
- dates, web address, SEO fields, status, featured.

**Only the documented migration changes**, each showing the same value on the site:
- category → slug of the same category;
- author → slug of the same author;
- tags as a list;
- Astawan `content_type` added.

**Other proofs:**
- No file under `assets/` was added, changed or deleted.
- The UPVC article still has the 3 English rows with the extra empty cell (C1) and the Hindi table as HTML in a code fence (C2), exactly as before.
- The check was mutation-tested: a one-word change and a simulated C1 fix were both detected.

## Test suite (final commit)

| Test | Result |
|---|---|
| build-check (generated files identical to committed) | reproducible |
| smoke (phone + desktop) | 29/29 |
| articles-test | 9/9 |
| markdown-test | 63/63 |
| settings-test | 4/4 |
| catalogue-test | 8/8 |
| ci-concurrency-test | 10/10 |
| cms-config-check | pass, 53 files |
| article-seo-check | 571 checks, 0 problems |
| content-integrity-check | 95 checks, 0 problems |
| content check | 0 errors, 0 stale, 15 warnings |
| url-inventory | 36 local OK; only the 4 new URLs are missing on the live site (not deployed) |
| a11y, CLS, Lighthouse, visual comparison | see above |
| GitHub Actions run on the branch | green |

**Phase 0 baseline files** in `tests/baseline/` were not overwritten. The 4F measurements were kept outside the repository and are summarised here.

## Rollback
- **Code:** revert the Phase 4 commits. `blog-post.html` returns to the full browser renderer.
- **Article data:** `node scripts/migrate/articles.mjs --reverse` restores the old field shapes (the lists are kept).
- **Leftover pages:** generated `/blog/` folders would then be reported as stale. They are deleted only with approval.

## Open decisions for the owner
1. **4E (C1, C2):** not approved, not done.
2. **C3, C4 and the 15 warnings:** content edits for the owner in Pages CMS.
3. **Merge into `main`** (which deploys): needs explicit approval. Before merging, reconcile `content/blogs`, `content/astawan` and `content/brands` on `main` with `f8121f9`, as in the earlier merge protocol.

## Update: 4E done (owner approved, 2 Dec 2026)

`scripts/migrate/upvc-tables.mjs` corrected the guide "UPVC vs CPVC vs PVC Pipes":

- **C1:** the English rows "Full form", "Composition" and "Structure" lost their extra empty cell, so each value now sits under the right pipe. No word was changed.
- **C2:** the first Hindi comparison table was HTML inside a code block, so the page showed code. It is now a Markdown table, and all 32 cells were compared one by one with the old table.

Everything else in the article is byte-identical: `tests/content-integrity-check.mjs` compares it against the original with exactly these corrections applied.

**Follow-up (owner approved, same day):**
- **C5:** the English section-7 lines ("Requirement | Recommended option", 8 rows) were separate paragraphs and are now a table.
- **C2b:** the matching Hindi section-7 table (HTML inside a code block) is now a Markdown table.

All 104 table cells were compared with the original article. The page now shows 4 real tables (2 English, 2 Hindi) and no code blocks.

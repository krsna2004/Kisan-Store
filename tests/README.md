# Website test and measurement tools

These scripts check the website before and after every change. They only read the
repository (and, for some checks, the live site). They never change website files
and are not loaded by any page.

| Script | What it checks | Needs |
|---|---|---|
| `build-check.mjs` | Runs the build like the GitHub workflow in a temporary copy and lists every generated file that differs from the committed one. | Node |
| `url-inventory.mjs` | Lists every public URL (sitemap, pages, generated pages, links, data files) and checks it locally and on the live site. | Node, Playwright |
| `smoke.mjs` | Existing behaviour at 390 px and 1280 px: navigation, language switch, search, catalogue filter, product pages, blog, Astawan, carousels, pop-up, phone/WhatsApp links. | Node, Playwright |
| `seo-snapshot.mjs` | Titles, descriptions, canonicals, Open Graph, JSON-LD, headings and images per page, with and without JavaScript. | Node, Playwright |
| `a11y-baseline.mjs` | Automated accessibility rules (axe-core, WCAG 2.1 A/AA) in English and Hindi. | Node, Playwright, axe-core |
| `cls-check.mjs` | Layout shift measured directly in the browser, 5 loads per page, live and local; `--throttle` adds slow-4G and a 4× slower CPU. | Node, Playwright |
| `perf-baseline.mjs` | Lighthouse lab measurements (mobile), live and local. | Node, Lighthouse |
| `ci-concurrency-test.mjs` | Runs the workflow's build-and-commit script against a throwaway local Git remote, with simulated Pages CMS saves landing during the build. Checks that no edit or generated output is lost, that broken content publishes nothing, and that only generated files are committed. | Node, Git |
| `settings-test.mjs` | Business settings: every seeded value existed in the baseline; changing every detail updates all pages, generated pages, scripts and structured data; invalid settings stop the build; a second build changes nothing. | Node, Git |
| `cms-config-check.mjs` | Every key in each file Pages CMS edits has a field in `.pages.yml` (otherwise a CMS save would delete it), and stored select values and patterns are valid. Also the phone-friendly setup: at most 5 sidebar groups, "Add …" buttons and default sorting, media file types, and the sidebar buttons' workflows. | Node, python3 + PyYAML |
| `settings-diff.mjs` | What changed in the website output compared with a baseline revision, ignoring marker attributes. | Node, Git |
| `visual-compare.mjs` | Full-page screenshots of a baseline revision and the working tree (390/1280 px, English/Hindi), compared pixel by pixel. | Node, Playwright, pixelmatch, pngjs |
| `catalogue-test.mjs` | Product catalogue: adding a category, brand and product; renames; drafts; missing references; specifications and price; one `<h1>` and breadcrumbs on every product page; migration round trip with edge cases; seed provenance. | Node, Git |
| `articles-test.mjs` | Blog and Astawan publishing, on the real build output: draft vs published, generated page head/structured data/links, Hindi notes, renames, deleted author, source rule, duplicate web addresses, unpublishing, migration round trip. | Node, Git |
| `product-discovery-test.mjs` | Product discovery outputs: the ChatGPT feed adapter (price, brand, photo, stock status, market gate, CSV escaping, Hindi text) and, on real builds, adding/editing/deleting a product in Pages CMS, drafts, Product/Offer structured data, sitemap, and that a second build changes nothing. | Node, Git, python3 + PyYAML |
| `markdown-test.mjs` | The article Markdown renderer: every feature, unsafe links and HTML stay inert, the current articles render. | Node |
| `article-seo-check.mjs` | Read-only check of the built article pages: canonical, Open Graph, title, BlogPosting/NewsArticle/Article and BreadcrumbList against the CMS fields; article text present without JavaScript; internal links and images resolve; indexes, sitemap and old-link forwarder list exactly the published articles. | Node |
| `advanced-seo-test.mjs` | Read-only gate for zero orphan sitemap URLs, unique titles/descriptions, Discover/Atom feed parity, connected Schema.org entity graph (`#store` ↔ `#owner` ↔ `#website`), bilingual `/hi/` pages & reciprocal `hreflang`, `feed.xml`, `llms-full.txt`, and IndexNow dry-run (see `docs/seo-tools.md`). | Node, python3 |
| `regressions-test.mjs` | Bugs found in the December 2026 check stay fixed: focus, filter and language races, expiry dates in Indian time, pop-up timing, photo viewer, "page not found" page, admin page protection. | Node, Playwright |
| `content-integrity-check.mjs` | One-off migration proof, not a routine test: later edits in Pages CMS are listed as differences. Proves article wording, images and content were not changed since a revision (default `f8121f9`): text fields byte-identical, only the documented migration changes, no asset changes, UPVC tables (C1/C2) as before. | Node, Git |
| `homepage-test.mjs` | Pages CMS "Homepage" and "Page Titles & Descriptions" on real build output: texts in both languages, head tags, carousel categories and featured items, banner, build-stopping errors, migration round trip, and home.js in a browser. | Node, Git, Playwright |
| `seo-extras-test.mjs` | Phase 8: every kind of content error stops the build and changes nothing; large-image and missing-description warnings; sitemap photos, drafts and hidden pages; robots.txt and llms.txt follow the settings. | Node, Git |
| `agent-workflow-test.mjs` | Article automation: figures, units, names, Hindi, dates, sources and duplicates compared with the source pages; no false alarms on the published articles; unsafe merges refused; agent files loadable and short; two articles sent at the same moment and published together in a throwaway clone with a pretend GitHub (docs/agent-workflow.md). | Node, Git, python3 + PyYAML |
| `images-test.mjs` | Responsive images: every srcset file exists and is smaller than its original; a build without the image tool gives the same pages; a replaced photo falls back to the original; a new photo gets versions; unchanged photos are skipped. | Node, Git, sharp (npm ci) |
| `homepage-top-test.mjs` | Homepage top photos and video: build output for every kind of entry, content-check messages, and in a browser: own files for phone and computer, data saver, reduce motion, a video that cannot play. | Node, Playwright |
| `page-weight-test.mjs` | What a phone downloads per page against a budget (homepage 300 KB, others 250 KB); photo sizes repeated in page scripts match the build; no script or CSS that phones from 2018 cannot read. | Node, Playwright |
| `liquid-glass-test.mjs` | Liquid Glass: which devices get it, what others see, removal when scrolling stutters, and 4.5:1 text contrast on the glass while pages scroll. | Node, Playwright, `sharp` |
| `admin-reviews-test.mjs` | Review admin: sign-in and access, approve/reject/undo, blocked and failed changes, search and filters, long lists, layout from 320 to 1280px and accessibility. Uses the real Supabase library with a simulated database; the live project is never contacted. | Playwright, axe-core, `@supabase/supabase-js@2.118.0` in `TEST_TOOLS_DIR` |
| `deps-report.mjs` | Which files reference each asset, data file and script, missing files, and byte-identical duplicates. | Node |

## Running

```sh
node tests/build-check.mjs
node tests/url-inventory.mjs            # add --no-live to skip the live-site check
node tests/smoke.mjs                    # --viewport mobile|desktop|both
node tests/seo-snapshot.mjs
node tests/deps-report.mjs
node tests/ci-concurrency-test.mjs     # ONLY=3,4 runs selected scenarios
node tests/settings-test.mjs
node tests/catalogue-test.mjs
node tests/articles-test.mjs
node tests/homepage-test.mjs
node tests/seo-extras-test.mjs
node tests/regressions-test.mjs
node tests/images-test.mjs              # npm ci first for all scenarios
node tests/homepage-top-test.mjs
node tests/page-weight-test.mjs
node tests/liquid-glass-test.mjs
node tests/markdown-test.mjs
node tests/product-discovery-test.mjs
node tests/agent-workflow-test.mjs
node tests/article-seo-check.mjs        # after node scripts/build.mjs
node tests/advanced-seo-test.mjs        # after node scripts/build.mjs
node tests/content-integrity-check.mjs  # --ref <revision>
node scripts/migrate/catalogue.mjs --check   # migration round trip on the current content/products.json
node tests/cms-config-check.mjs
node tests/settings-diff.mjs 3a04587    # compare with a baseline revision
TEST_TOOLS_DIR=/tmp/test-tools node tests/visual-compare.mjs --ref 3a04587   # needs: npm i pixelmatch@5 pngjs@7
node tests/cls-check.mjs                # add --throttle --out tests/baseline/cls-throttled.json

# Lighthouse and axe are installed outside the website, in any folder:
mkdir -p /tmp/test-tools && (cd /tmp/test-tools && npm init -y && npm i lighthouse@12 axe-core@4)
TEST_TOOLS_DIR=/tmp/test-tools node tests/a11y-baseline.mjs
TEST_TOOLS_DIR=/tmp/test-tools node tests/admin-reviews-test.mjs   # needs: npm i @supabase/supabase-js@2.118.0
TEST_TOOLS_DIR=/tmp/test-tools node tests/perf-baseline.mjs --target both --runs 3
```

Playwright must be available to `require("playwright")`. `CHROME_PATH` overrides the
Chromium binary used by Lighthouse.

## Notes

- Local runs serve the repository like GitHub Pages and **block every third-party
  request**. Supabase reviews, Turnstile, Google Apps Script forms, YouTube and maps
  are not exercised locally.
- Lighthouse results are **lab** data from one machine, not real-user (field) data.
  Interaction to Next Paint cannot be measured in a lab page load; Total Blocking
  Time is shown as its lab stand-in.
- Results from Phase 0 are stored in `tests/baseline/`. Later phases compare against them.

The migration scenarios in `articles-test.mjs`, `homepage-test.mjs` and `settings-test.mjs` read old commits. In a shallow clone, run `git fetch --unshallow` first.

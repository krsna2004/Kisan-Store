# Phase 0 baseline report

Baseline commit: **`3c95858`** (`main`, 1 Dec 2026). Branch: `cms-seo-restructure`.
The live site serves exactly this commit: 8 key files (HTML, JS, CSS, sitemap, generated pages and
data) were checked by SHA-256 against `https://thekisanstore.in` and are byte-identical.

Every number below is labelled:

- **Measured (live)**: measured against `https://thekisanstore.in` from this cloud machine.
- **Measured (local)**: measured against the repository served locally like GitHub Pages.
- **Estimate**: derived from reading source code or file sizes, not measured in a browser.
- **Not available**: could not be measured; not guessed.

Raw data is in `tests/baseline/`. The commands to repeat each measurement are in `tests/README.md`.

---

## 1. Build reproducibility (measured)

`node tests/build-check.mjs` runs the GitHub workflow's five build scripts, in the same order,
on a clean copy of `3c95858`. Result: **the generated files are identical to the committed files**
(build time 218 ms). Any difference after a later phase is therefore caused by that phase.

## 2. URL inventory (measured): `tests/baseline/urls.json`

36 URLs, collected from the sitemap, hand-written pages, generated folders, links in every HTML
file, links that only appear after JavaScript runs, and JSON files fetched by scripts.

| Group | Count | Local | Live |
|---|---:|---|---|
| Sitemap URLs | 23 | all 200 | all 200 |
| Hand-written pages (incl. `admin-reviews.html`, `privacy.html`, `astawan.html`) | 12 | all 200 | all 200 |
| Generated product pages + `/products/` | 10 | all 200 | all 200 |
| Generated Astawan pages + `/astawan/` | 2 | all 200 | all 200 |
| Data files read by the website (`content/*.json`) | 8 | all 200 | all 200 |

No broken internal link was found. Facts recorded for later phases:

- Blog articles exist only as `blog-post.html?slug=…` (4 URLs). These URLs stay unchanged.
- `privacy.html`, `/products/` and `astawan.html` are reachable but not in the sitemap. `/products/` is
  a generated copy of `products.html`, and `astawan.html` is the template copied to `/astawan/`.
- `admin-reviews.html` is public and carries `noindex, nofollow`.

## 3. Smoke tests (measured, local): `tests/baseline/smoke-results.json`

`node tests/smoke.mjs`: **25 of 25 passed** (13 checks at 390 px mobile and 12 at 1280 px desktop; the
drawer check runs on mobile only). Each check runs in a fresh browser.

| Check | Mobile | Desktop |
|---|---|---|
| 14 key pages load with HTTP 200 and no uncaught JavaScript errors | ✅ | ✅ |
| Exactly one *visible* `<h1>` per page | ✅ | ✅ |
| Navigation drawer opens, Explore submenu, closes | ✅ | n/a |
| Language switch to Hindi, translation, persists to next page, switches back | ✅ | ✅ |
| Site search finds a product ("boring") and an article ("CPVC") | ✅ | ✅ |
| Catalogue shows all 9 products; the Plumbing filter shows exactly the 2 Plumbing products | ✅ | ✅ |
| All 9 product pages: name, image, WhatsApp enquiry link, Hindi switch | ✅ | ✅ |
| Phone and WhatsApp links use +91 96675 40112 on every page | ✅ | ✅ |
| Blog list shows all 4 articles; each `?slug=` URL renders its title and body | ✅ | ✅ |
| Astawan hub lists the article; article page switches language | ✅ | ✅ |
| Homepage hardware, plumbing, guides and brand carousels are populated | ✅ | ✅ |
| Gallery and updates pages render | ✅ | ✅ |
| First-visit enquiry pop-up appears (after 9 s), closes, and stays closed for the session | ✅ | ✅ |

**Not covered, because the external services are blocked in local tests:**
- Supabase reviews (loading and submitting);
- Cloudflare Turnstile;
- Google Apps Script forms (enquiry, Trade Partner, contact);
- YouTube and Google Maps embeds.

These need a manual check on the live site after any phase that touches them; none of the planned
phases do.

While building the tests, two of my own test bugs were found and fixed: a shared language
setting between tests, and a mobile viewport that was not applied. Neither was a website bug.

## 4. SEO and markup snapshot (measured, local): `tests/baseline/seo.json`

`node tests/seo-snapshot.mjs` measured 27 public pages twice:
- **raw**: the HTML as served, without running JavaScript. This is what crawlers that don't run JavaScript see, including many AI crawlers.
- **rendered**: after JavaScript has run, as Google sees the page after rendering.

**Correct today:**
- No duplicate titles or descriptions across pages.
- Every page has a title, a description and exactly one *visible* `<h1>`.
- Canonicals are present on every page except `blog-post.html` (below).
- `/products/` and `/astawan.html` both point their canonical to the main URL.
- No image is missing an `alt` attribute.

**Problems measured:**

| Finding | Pages | Evidence |
|---|---|---|
| **Blog articles are almost empty without JavaScript.** Raw HTML has 15 words, the generic title "Buying Guide \| Kisan Hardware & Sanitary Store", no canonical, no Open Graph image and no structured data. | 4 articles | raw: 15 words; rendered: 222–2,116 words |
| Blog titles ignore the CMS SEO title; the script uses `title + " \| Kisan Hardware & Sanitary Store"` (up to 116 characters) | 4 articles | rendered titles |
| No structured data on blog articles (rendered or raw) | 4 articles | JSON-LD count 0 |
| Two `<h1>` in the HTML of every product page (one hidden) | 9 products | `h1Total` 2 |
| Brand name inconsistent in `og:site_name`: "The Kisan Store" (10 pages), "Kisan Hardware & Sanitary Store" (10), "The Kisan Store: Hardware & Sanitary & Boring Pipes" (1), missing (6) | 27 | rendered |
| No `og:image` on the Astawan hub, the blog articles or the privacy page; no Twitter card on 19 pages | 8 / 19 | rendered |
| JavaScript-rendered images without `width`/`height` (layout-shift risk): homepage 10, blog list 4, gallery 1, Astawan 1, blog cover 1 | 5 pages | rendered |
| Trade Partners description is 323 characters (English and Hindi combined) | 1 | raw |
| `html lang="en"` on every page, also when Hindi is selected (switched only by JavaScript); no `hreflang` (expected, since there are no separate Hindi URLs) | all | raw |
| Thin pages without JavaScript: gallery 24 words, updates 25 words, blog list 48 words | 3 | raw |

Structured data that exists is valid JSON:
- homepage: HardwareStore + WebSite;
- product pages: Product;
- Astawan article: Article.

The content-level problems in the product schema were listed in Stage A: an Offer with no price, and OutOfStock as the default.

## 5. Performance (measured, lab): `tests/baseline/perf.json`

**Data type: LAB only.** Lighthouse 12, mobile preset (412×823 screen, simulated slow 4G and 4× slower CPU), 3 runs per
page, median shown. These numbers describe one test machine, not real visitors.

- **Interaction to Next Paint (INP)** cannot be measured in a lab page load. Total Blocking Time (TBT) is its lab stand-in.
- **Field data (real users): not available** (see §8).

### Live site (measured, live)

| Page | Perf score | FCP | LCP | TBT | CLS | Transfer | Requests | A11y | Best practices | SEO |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Home | 100 | 0.9 s | 1.5 s | 80 ms | 0.001 | 725 KB | 31 | 96 | 96 | 100 |
| Products catalogue | 100 | 1.1 s | 1.1 s | 0 ms | 0 | 956 KB | 17 | 96 | 100 | 100 |
| Product page | 100 | 0.9 s | 1.6 s | 0 ms | 0 | 158 KB | 6 | 95 | 100 | 100 |
| Blog list | 100 | 1.1 s | 1.7 s | 0 ms | 0 | 535 KB | 12 | 96 | 100 | 100 |
| Blog article | 99 | 0.9 s | 2.0 s | 26 ms | 0 | 228 KB | 9 | 91 | 100 | 100 |
| Astawan article | 99 | 0.9 s | 2.2 s | 8 ms | 0 | 277 KB | 7 | 90 | 100 | 100 |
| Contact | 100 | 1.1 s | 1.1 s | 0 ms | 0 | 47 KB | 7 | 95 | 100 | 100 |

Every page is within Google's "good" lab thresholds for LCP (≤ 2.5 s) and TBT. Performance scores ranged 95–100 across runs.

### Local copy (measured, local): the comparison baseline for later phases

Served locally with gzip like GitHub Pages; transfer sizes match live within 1%.

| Page | Perf | LCP | TBT | CLS | Transfer |
|---|---:|---:|---:|---:|---:|
| Home | 99 | 2.1 s | 88 ms | 0.001 | 723 KB |
| Products catalogue | 95 | 1.2 s | 49 ms | **0.142** | 955 KB |
| Product page | 100 | 1.8 s | 19 ms | 0 | 157 KB |
| Blog list | 90 | 1.5 s | 0 ms | **0.215** | 533 KB |
| Blog article | 75 | 2.3 s | 0 ms | **0.769** | 226 KB |
| Astawan article | 97 | 2.6 s | 37 ms | 0 | 276 KB |
| Contact | 100 | 1.2 s | 30 ms | 0.001 | 47 KB |

### Layout shift (CLS) needs care, because the measurements disagree

| Method | Blog article | Blog list | Catalogue |
|---|---:|---:|---:|
| Lighthouse, live (median of 3) | 0 | 0 | 0 (one trial run: 0.142) |
| Lighthouse, local (all 3 runs) | 0.71–0.77 | 0.21 | 0.13–0.14 |
| Browser at 390 px, 5 loads, live and local (`tests/baseline/cls.json`) | 0–0.052 | 0 | 0 |
| Same, with slow-4G and 4× slower CPU, 3 loads (`cls-throttled.json`) | 0.052 | 0 | 0 |

Lighthouse names the elements that shift:
- blog article: the whole article section, plus "media element lacking an explicit size";
- blog list: the notice below the list, pushed down when the cards arrive.

The source code confirms the cause: the cover image `#postCover` has no `width`/`height` and is shown only after the article data loads, and the blog cards are inserted above existing content.

**Conclusion:** the layout shift is real but **depends on timing**. Whether visitors experience it can only be confirmed with real-user (field) data, which is not available. It is cheap to prevent by reserving space, so it is a Phase 9 item.

### Lighthouse improvement suggestions (measured, lab)

| Suggestion | Pages | Largest estimated saving |
|---|---|---|
| Properly size images (`uses-responsive-images`) | home, product, blog list, blog article, Astawan article | 750 ms (blog and Astawan article covers) |
| Eliminate render-blocking resources (CSS in `<head>`) | 6 of 7 | 290 ms |
| Serve images in modern formats | product page (JPG) | 150 ms |
| Minify CSS | catalogue, blog list, contact | 150 ms |

### Estimates from source code (not measured)

- The homepage downloads `content/blog-index.json` (**95 KB** uncompressed, full text of all 4 articles) to show 4 article cards, and the full `content/products.json` (**39 KB**). Site search downloads the same blog index. The size grows with every article published.
- The catalogue transfer (956 KB) is mostly full-size product photos (up to 175 KB each) shown as small thumbnails.

## 6. Accessibility (measured, local): `tests/baseline/a11y.json`

axe-core 4 (WCAG 2.0/2.1 A + AA rules), 13 pages, 390 px, in English **and** Hindi.
Automated rules catch only part of accessibility problems; keyboard and screen-reader use were
not tested.

| Rule | Impact | Elements (EN) | Pages | Cause |
|---|---|---:|---:|---|
| `color-contrast` | serious | 43 | 13 | Light grey small text: the footer tagline (every page), category labels on catalogue cards (16 on `products.html`), Astawan topic counts (10), Astawan breadcrumb and meta line, owner location line, an optional-field label on Trade Partners |
| `label-content-name-mismatch` | serious | 39 | 13 | The logo link's `aria-label` ("The Kisan Store – home") does not contain its visible text, in the header and footer of every page. The language button's label does not match its visible text ("हिन्दी"). |
| `list` | serious | 9 | 1 | The blog article Markdown renderer produces invalid `<ul>` markup (`blog-post.js`). This is the same renderer that drops links (Phase 4). |
| `link-in-text-block` | serious | 2 | 1 | Astawan breadcrumb links are distinguished by colour only |

Results are the same in Hindi (EN 93 / HI 92 elements), except one list element.
**Lighthouse accessibility scores: 90–96** (live, see §5).

## 7. Dependency report (measured)

See `docs/unused-files-report.md`. 60 of 66 files are in use. 6 are not used by the website: 4 PNG
originals (7.9 MB total), 1 duplicate carousel slide, and the unused `content/product-pages/` file.
One referenced file is missing: `content/settings.json` (CMS config only). **Nothing was deleted.**

## 8. Facts found during Phase 0 that affect later phases

1. **Pages CMS leaves a 0-byte file** when every item in a list file is removed
   (`content/homepage-promotions.json` is 0 bytes today). The homepage handles this, but
   `build-product-catalog.mjs` and `build-product-pages.mjs` would crash on an empty
   `products.json`. The Phase 1 validator must handle empty files.
2. **The live site is served directly by GitHub Pages** (`server: GitHub.com`, `cache-control:
   max-age=600`), with no CDN in front. After a deploy, visitors can see the old version for up
   to 10 minutes.
3. **Every product page has two `<h1>` elements in its HTML** (English and hidden Hindi). Only one is
   visible at a time, so the smoke test passes. Fixing this is planned in Phase 3.
4. **Field data (real users):** **not available.** The PageSpeed Insights API returned HTTP 429
   without an API key, and a site with this traffic is unlikely to be in the Chrome UX Report.
   Google Search Console's Core Web Vitals report is the place to look if you have access.

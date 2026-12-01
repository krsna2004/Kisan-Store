# The Kisan Store — Codebase Audit Report

**Site:** https://thekisanstore.in · **Repository:** krsna2004/Kisan-Store
**Working branch:** `codebase-audit-refactoring` (created from `main` @ `e365225`)
**Backup branch:** `backup-before-refactoring` (identical to `main` @ `e365225`, untouched)
**Audit date:** 1 December 2026

---

## Summary

**What was wrong**

1. **The header broke the page width on laptops and tablets.** Nine nav links, a search box, the language button and a CTA did not fit. At 820, 1280, 1366 and 1440 px the page was 77–103 px wider than the screen: it scrolled sideways, and "Contact us" and the language button were cut off. This was the sizing problem you saw.
2. The mobile menu was a plain list dropped under the header with no grouping, no focus handling and no scroll lock.
3. **Trade Partners form bugs:**
   - Two submit handlers ran on every submit. Visitors got two WhatsApp tabs, or a "pop-ups blocked" error that skipped the Google Sheet submission.
   - The status message element both handlers wrote to did not exist, so visitors never saw any feedback.
   - The page rendered in Times serif, and its hero was stretched to one column on desktop.
4. **Silent validation failure.** The phone-number `pattern` attributes on all three forms were invalid in current browsers, so phone validation was skipped.
5. **Console errors on every page:**
   - Site search requested two files that do not exist (404).
   - The homepage threw a JSON error because `homepage-promotions.json` is empty.
   - Article images on the Astawan hub were broken (404).
6. **Performance:**
   - The search feature downloaded ~14 files (7 full HTML pages + 7 JSON files) on every page view.
   - Product photos were 1.7–2.1 MB PNGs and the homepage portrait was 741 KB.
   - The Turnstile captcha loaded and ran on every homepage view.
   - The brand strip forced a layout read on every animation frame.
7. **Maintainability:**
   - `style.css` had 4–5 stacked, conflicting copies of the same components, held together with 140 `!important`s.
   - About 1,300 lines of CSS and 600 lines of JS were pasted inline into pages.
   - The header and footer were copy-pasted into 11 pages and had drifted apart (different labels, one empty link, a privacy page with no navigation).

**What changed:** a shared, responsive header/footer (single source of truth); a new desktop dropdown and mobile drawer; a mobile-first CSS rewrite; inline code moved into cacheable files; the bug fixes above; image optimisation; lazy loading of search and captcha; SEO hygiene (robots.txt, canonicals, social tags, schema); and SRI on the admin page's CDN script.

**Measured results** (local server, uncompressed, external services blocked):

| Page | Before | After |
|---|---|---|
| Products | 6.78 MB / 29 requests | 1.04 MB / 15 requests |
| Product page (Boring Pipes) | 2.11 MB / 19 | 0.21 MB / 5 |
| Gallery | 2.49 MB / 21 | 0.20 MB / 7 |
| Trade Partners | 1.19 MB / 21 | 0.19 MB / 7 |
| Contact | 418 KB / 18 | 97 KB / 6 |
| Homepage (375 px) | 2.03 MB / 44 | 0.94 MB / 28 |

**Tests:**
- 76/76 functional checks pass.
- 364/364 page × width × language checks show no horizontal overflow and no element outside the viewport.
- Every internal link, asset and sitemap URL resolves.
- All five content build scripts run and produce identical content output.

**Not testable here:** real devices and Safari/Firefox engines; the live Supabase, Cloudflare Worker, Turnstile and Google Apps Script endpoints; Lighthouse. See [§14](#14-testing-results).

**Owner decisions (approved 1 Dec 2026, applied):** `/products/` canonicalised to `products.html`, 11 unused images deleted, local-SEO titles and homepage description applied, privacy notice rewritten from what the site actually does. The branch was then merged into `main`.

> **Push status:** pushing to GitHub was refused (HTTP 403 — Claude has no GitHub access to this repository in this session). All work is committed locally on `codebase-audit-refactoring`. Reconnect GitHub at https://claude.ai/connect-github (and install the Claude GitHub App on the repo), then push the branch. A git bundle with every commit was also delivered.

---

## 1. Original repository structure

```
/                         static site served by GitHub Pages (CNAME thekisanstore.in)
├─ index.html             homepage (65 KB: ~400 lines inline CSS + ~180 lines inline JS)
├─ products.html, trade-partners.html (46 KB, ~315 lines inline CSS + 2 inline scripts),
│  blog.html, blog-post.html, astawan.html (template), media.html, updates.html,
│  contact.html (inline CSS + JS inside <body>), reviews.html (~330 lines inline CSS),
│  privacy.html (no navigation, no footer), admin-reviews.html (Supabase admin, noindex)
├─ style.css (3,275 lines), owner-hero.css, customer-popup.css, blog.css, astawan.css
├─ script.js (language + menu), website-search.js, homepage-carousel.js, brands-carousel.js,
│  products-catalog.js, blog.js, blog-post.js, media.js, updates.js, astawan.js,
│  reviews.js, reviews-page.js, customer-popup.js, trade-partners.js, supabase-config.js
├─ owner.png (741 KB), favicon.png, sitemap.xml   (no robots.txt)
├─ assets/images, assets/brands, assets/homepage-promotions   (Pages CMS media)
├─ content/   Pages CMS JSON (products, blogs, updates, media, astawan) + generated indexes
├─ products/  generated product pages     astawan/  generated local-news pages
├─ scripts/   Node build scripts (+ an unused duplicate in scripts/scripts/)
├─ .pages.yml Pages CMS configuration
└─ .github/workflows/build-blog-index.yml   regenerates indexes/pages/sitemap on push to main
```

## 2. Technologies identified

- **Frontend:** hand-written HTML5, CSS and vanilla JavaScript. No framework, no bundler, no npm dependencies.
- **Hosting:** GitHub Pages from the repository root of `main`, custom domain via `CNAME`.
- **CMS:** Pages CMS (`.pages.yml`) writes JSON into `content/` and images into `assets/`.
- **Build:** a GitHub Actions workflow (Node 20) runs five `scripts/*.mjs` generators and commits their output (indexes, product pages, Astawan pages, sitemap).
- **Integrations:**
  - Supabase REST API for approved reviews, with a publishable key.
  - Cloudflare Worker + Turnstile for review submission.
  - Google Apps Script web apps (enquiry and partner forms).
  - WhatsApp deep links, Google Maps, YouTube embeds.
  - `@supabase/supabase-js` from jsDelivr on the admin page.
- **Python:** none in the repository.

## 3. Problems discovered

| # | Severity | Problem |
|---|---|---|
| 1 | Critical | Header wider than the viewport at 820–1440 px → horizontal scrolling site-wide, CTA and language button cut off |
| 2 | Critical | Trade Partners form: two submit handlers (inline + `trade-partners.js`) → duplicate WhatsApp tabs or blocked pop-up that skipped the Google Sheet submission |
| 3 | High | Phone `pattern` attributes invalid under the `v`-flag regex mode browsers now use (`[0-9+() .-]`) → validation silently skipped on contact, partner and popup forms |
| 4 | High | Trade Partners: inline `body{font-family:inherit}` → whole page rendered in Times; hero grid never declared → stretched one-column layout on desktop; nav label empty |
| 5 | High | `content/homepage-promotions.json` is 0 bytes → homepage threw `SyntaxError` on every load |
| 6 | High | Astawan hub used relative image paths on `/astawan/` → article images 404 |
| 7 | High | Site search requested `/content/product-index.json` and `/content/catalog-index.json` (do not exist → two 404s on every page) and preloaded ~14 files on every page view |
| 8 | High | Generated product pages copied the homepage header with "Home" marked as the current page |
| 9 | Medium | `.button{display:inline-flex}` overrode the `hidden` attribute → "Load more reviews" visible when there is nothing to load |
| 10 | Medium | `style.css`: 4–5 stacked conflicting blocks for product cards, gallery and dropdowns; 140 `!important`; ~30 unused selectors |
| 11 | Medium | ~1,300 lines of inline CSS and ~600 lines of inline JS; `<style>`/`<script>` inside `<body>` on the contact page (invalid HTML) |
| 12 | Medium | Header/footer duplicated in 11 files and inconsistent (Buying Guides vs Guides, Hindi labels differ, privacy page without nav/footer) |
| 13 | Medium | Contact form overwrote its bilingual button label after submit; placeholders never translated on the contact page |
| 14 | Medium | Language switch: each page script attached its own button listener with `setTimeout` hacks; homepage carousels ignored a saved Hindi preference on load |
| 15 | Medium | Mobile menu: no focus management, no scroll lock, no grouping, links not marked as current to assistive technology |
| 16 | Performance | `owner.png` 741 KB (above-the-fold portrait); product photos 1.7–2.1 MB PNG; gallery photo 2.1 MB PNG |
| 17 | Performance | Turnstile loaded on every homepage view although the form is collapsed; brand marquee read layout every frame and never paused |
| 18 | Performance | Heavy `backdrop-filter` on the sticky header (also traps `position: fixed` children) |
| 19 | SEO | No `robots.txt`; `reviews.html` missing from sitemap; no canonical/OG on blog, gallery, updates, contact; `products.html` and `/products/` duplicate without canonical |
| 20 | Security | Admin page loaded `supabase-js@2` (floating tag, no Subresource Integrity) on an authenticated page |
| 21 | Content | Privacy page publicly displayed an internal note ("Before publishing: review this notice…") |
| 22 | Minor | Astawan generator escaped `<` in JSON-LD as a literal `\\u003c`; duplicate `scripts/scripts/build-brands-index.mjs`; dead code in `products-catalog.js` |
| 23 | UX | Form inputs below 16 px → iOS Safari zooms the page on focus |

## 4. Errors fixed

All items 1–9, 13–15 and 21–23 above. Highlights:

- **Header overflow:** a new responsive header (see §9 and §10); verified 0 px overflow at all 13 test widths, in English and Hindi.
- **Trade Partners form:** one handler only. It opens the WhatsApp tab synchronously (so pop-up blockers allow it), posts to the Google Sheet, then fills in the WhatsApp URL. If the tab was blocked it falls back to the current tab. Added the missing `#tpFormStatus` live region with bilingual messages.
- **Phone patterns** rewritten with escaped class characters; checked against `/v`-mode compilation and sample numbers.
- **Empty promotions file** now means "no promotions" instead of an exception.
- **Astawan image paths** resolve from the site root.
- **Product pages** mark "Products" as current; Astawan pages mark "Explore → Astawan".
- **Hidden-attribute bug** fixed with a global `[hidden]{display:none!important}` reset.
- **Contact form** keeps its button label; status messages are bilingual; placeholders translate.
- **Privacy page:** internal note removed; header, footer, meta description and canonical added.

## 5. Unnecessary code removed

- ~30 unused CSS selector groups:
  - old static hero tiles (`.hero-panel`, `.category-tile*`, `.tile-*`, `.panel-*`)
  - `.feature-grid/.feature-card`, `.article-number*`, `.gallery-placeholder/large/red/yellow`
  - `.updates-layout`, `.update-card/side/status`, `.hours-display`, `.cta-section`
  - `.catalog-loading/details/meta`, `.ask-stock`, the old `select#product-category-filter` rules
  - Trade Partners `.trade-page-content`/`main > section` workaround blocks and the `.hero.wrap`/`.contact.wrap` full-bleed hacks.
- Stacked duplicate component blocks in `style.css` (product card ×5, gallery ×3, filter dropdown ×3, visually-hidden ×2, footer-social hacks). The effective final values were kept.
- `owner-hero.css` (merged into `home.css`) and `scripts/scripts/build-brands-index.mjs` (unused duplicate, not referenced by the workflow).
- Two inline scripts on Trade Partners: the duplicate submit handler, and a placeholder/"data-partner" sync that referenced elements that do not exist.
- Dead pagination listener in `products-catalog.js`; duplicate `.ks-form-status`/`.ks-honeypot` rules in `customer-popup.css` and `contact.css`; duplicated blog dropdown rules in `blog.css`.

**Not deleted (needs approval, see §16):** 11 unreferenced images in `assets/images/`. They are in the Pages CMS media library and may be linked externally.

## 6. CSS improvements

- **`style.css`** rewritten mobile-first and organised into 19 numbered sections with a contents list. One definition per component.
  - Shrank from 3,275 to ~2,530 lines; `!important` uses fell from 140 to 22 (utilities and display guards only).
- **Inline CSS** cut from 1,324 to 187 lines (the remaining 187 are on the admin page). Moved into cacheable files:
  - `home.css` (homepage + former `owner-hero.css`)
  - `reviews.css` (review components shared by the homepage and reviews page)
  - `contact.css`
  - `trade-partners.css`: every rule scoped to `<main class="tp-page">`, so the page can no longer restyle the header, footer, `body`, `form` or `input` site-wide.
- **Tokens:** `--gutter` and `--header-height` added. The page gutters now come from one variable: 14 px ≤540, 16 px ≤800, 20 px above (matches the original exactly).
- **Frosted header** moved to a `::before` pseudo-element, so `position: fixed` children (the drawer) are positioned against the viewport.
- **16 px inputs on phones** across all forms (stops iOS zoom).
- **Reduced-motion users** get a scrollable brand strip instead of a hidden, static one.
- **Regression check:** `<main>` was pixel-diffed against the original at 375/768/1366 px. The homepage, contact, updates, blog (desktop), product pages and Astawan articles are pixel-identical. The remaining differences are intended: Trade Partners fixes, unified dropdown sizing, styled empty states, and 16 px mobile inputs.

## 7. JavaScript improvements

- **`script.js`** rewritten:
  - Language switching now also translates placeholders, and fires one `kisan:language-change` event that all page scripts listen to (replaces six separate button listeners with `setTimeout`).
  - Navigation: drawer, dropdown, focus trap, Escape/outside-click handling, resize reset, `--header-height` measurement.
- **`website-search.js`:**
  - The index is built only on first use.
  - Removed requests for two non-existent files and the duplicate `products.json` source; product results link to the correct `/products/<slug>/` URLs.
  - Added Astawan and reviews to the index, a focus trap in the search dialog, and a single debounce helper.
- **`brands-carousel.js`:** caches measurements (no per-frame `getComputedStyle`/`getBoundingClientRect`), pauses when off-screen or the tab is hidden, honours reduced motion, lazy-loads logos.
- **New files:**
  - `home.js`: the homepage carousels, moved out of inline HTML; it fetches each data file once and re-renders from memory on language change.
  - `contact.js`: moved out of inline HTML.
  - `turnstile-loader.js`: loads Cloudflare Turnstile only when a review form is opened, focused or near the viewport, using the explicit-render API; `reviews.js` and `reviews-page.js` use its `reset()`.
- **Generators:** `build-product-pages.mjs` and `build-astawan-pages.mjs` take the header/footer from `scripts/site-layout.mjs` instead of scraping `index.html`/`astawan.html`; the Astawan JSON-LD escaping bug is fixed.

## 8. Python improvements

Not applicable — the repository contains no Python.

## 9. Responsive design changes

- **Header:** sizes for brand, actions and touch targets are tuned for 320–1023 px (≥40×42 px touch targets). Measured fit at 18 widths in both languages, with no clipping.
- **Language button:** in Hindi mode it shows a compact "EN" label on phones (accessible name unchanged).
- **Desktop search field:** shown from 1280 px; below that, a search button opens the full-screen search dialog.
- **Layouts:** product grid 1/2/3 columns (≤540 / ≤1050 / above); article grid 1/2/3; gallery 2/3/4; contact 1/2; CTA banner and hero actions stack on phones.
- **Trade Partners:** a real two-column hero from 801 px, and content aligned to the site container.
- **Footer:** single column → two columns (≥640 px) → three columns (≥1024 px). Adds social links, a contact block and a privacy link on every page.
- **`body { overflow-x: clip }`** as a safety net. It does not break the sticky header, unlike `overflow-x: hidden`. All overflow sources were fixed at the root; the audit shows 0 offending elements even before clipping.

## 10. Navigation menu improvements

All nine original destinations are kept. None were removed.

| Layout | Behaviour |
|---|---|
| **≥ 1024 px** | Brand · Home · Products · Trade Partners · **Explore ▾** (Buying Guides, Store Updates, Gallery, Astawan — each with a one-line description) · Reviews · │ search · हिन्दी · **Contact us** (the CTA doubles as the Contact link). |
| **< 1024 px** | Brand · search · हिन्दी · ☰. The menu opens a right-hand drawer, full-width on phones and 400 px on tablets with a dimmed backdrop. It contains: Home, Products, Trade Partners, **Explore** (expandable section, auto-expanded when you are on one of its pages), Reviews, Contact, plus a "Talk to the store" panel with Call and WhatsApp buttons and opening hours. |

**Interaction and accessibility:**
- `aria-current="page"` on the current page.
- `aria-expanded` and `aria-controls` on the toggles.
- Desktop dropdown: opens on hover for mouse users and on click/tap for touch users. Keyboard: Enter/Space opens, ↓ focuses the first item, ↑/↓ cycle, Escape closes and returns focus. It closes on outside click and when focus leaves.
- Drawer: focus moves into it and is trapped; Escape, the backdrop or choosing a link closes it; page scrolling is locked while it is open. Resizing to desktop resets everything.
- Respects `prefers-reduced-motion`.

**Maintenance:** edit `scripts/site-layout.mjs`, then run `node scripts/sync-layout.mjs`. All pages and both generators use it.

## 11. Performance optimisations

- **Images:**
  - `owner.webp` (69 KB, was 741 KB) via `<picture>` with a PNG fallback, plus explicit `width`/`height`.
  - Product photos: 1.7–2.1 MB PNG → 109–174 KB JPEG at 1000 px.
  - Gallery photo: 2.1 MB → 107 KB WebP (keeps transparency).
  - Originals are kept. The CMS data points to the new files, and pages/indexes were regenerated.
  - The two Trade Partners Unsplash images now lazy-load with dimensions (no layout shift).
- **Requests:**
  - Search index is lazy: about 14 requests saved per page view.
  - Turnstile is lazy: one third-party script and challenge saved per homepage view.
  - Two 404s removed.
  - Inline CSS/JS are now cacheable files.
- **Runtime:** the brand marquee no longer forces layout every frame and stops when off-screen. The header blur is lighter.
- **Measured page weights:** see the table in the Summary (local, uncompressed; GitHub Pages also gzips text). No other performance claims are made; Lighthouse was not run (§14).

## 12. SEO improvements

- `robots.txt` added (allow all + sitemap). `reviews.html` added to the sitemap generator.
- Self-referencing canonical + Open Graph/Twitter tags on `blog.html`, `media.html`, `updates.html` and `contact.html`. OG tags on `products.html`. Meta description and canonical on `privacy.html`.
- Homepage `HardwareStore` schema:
  - Name without the tagline, plus `alternateName` and `logo`.
  - `hasMap` (your existing Maps link) and `sameAs` (your Instagram and YouTube).
  - `areaServed`: Astawan, Kumher, Nadbai, Bharatpur.
  - No new addresses, phone numbers, ratings or reviews were added.
- Internal links are root-relative and consistent. The home link points to `/` (the canonical), not `/index.html`.
- **Approved follow-up (applied):**
  - `products.html` is the canonical catalogue URL. The generated `/products/` copy carries the same canonical, stays online for old links, and was removed from the sitemap. Product-page breadcrumbs and buttons now link to `/products.html`.
  - New titles:
    - Products: "Hardware, Sanitary & Pipes in Kumher, Bharatpur | The Kisan Store"
    - Buying Guides: "Pipe, Plumbing & Hardware Buying Guides | The Kisan Store"
    - Contact: "Contact & Directions | The Kisan Store, Astawan, Kumher"
  - Homepage description shortened to 139 characters and now mentions Nadbai.
  - No URL was removed or renamed.

## 13. Security improvements

- **Admin page:** `supabase-js` pinned to `2.118.0`. The `sha384` Subresource Integrity hash was computed from the npm tarball (the file jsDelivr serves byte-for-byte), with `crossorigin="anonymous"`. Verified in-browser that the hash check passes and `supabase.createClient` loads.
- **Secrets review:**
  - No passwords or private keys in the repo.
  - The Supabase key is the publishable (client) key, which is meant to be public. Review data is protected only by Supabase Row-Level Security, which cannot be checked from the repository (see §16).
  - The Apps Script and Worker URLs are public endpoints by design.
- **XSS review:** every place that writes CMS/API data with `innerHTML` escapes it (`esc`/`escapeHtml` helpers); markdown renderers escape before formatting. No changes were needed.
- **Links:** every `target="_blank"` link has `rel="noopener"`. The Trade Partners WhatsApp tab nulls `opener`.
- **Scoped page CSS:** the Trade Partners page CSS can no longer restyle shared components.

## 14. Testing results

Tooling: Playwright + Chromium (headless), against a local static server.

| Suite | Result |
|---|---|
| Responsive audit — 14 pages × 13 widths (320–1920) × English & Hindi | **364/364**: no horizontal overflow, no element outside the viewport, no failed local requests, no unexpected console errors |
| Header fit — 18 widths × 2 languages (brand vs actions, clipping) | **36/36** |
| Link/asset crawl — 16 pages, 30 assets, all sitemap URLs | **All 200** |
| Functional suite | **76/76** — see below |
| Build scripts (`build-blog-index`, `build-product-catalog`, `build-product-pages`, `build-astawan-pages`, `build-brands-index`) | Run cleanly; content JSON and sitemap output identical to `main` before the intentional changes |
| `node --check` on every JS/MJS file | Pass |
| Visual regression (main content, 3 widths) | Reviewed; differences are intentional (§6) |

**Functional suite (76 checks):**
- Drawer at 320/375/414/768/820 px: open, auto-expand, focus trap, Escape and focus return, accordion, backdrop, navigation, current-page marking.
- Resize from drawer to desktop.
- Desktop dropdown at 1024/1280/1920 px: hover, click, keyboard, outside click, navigation.
- Language switch and persistence.
- Lazy search, desktop and mobile results.
- Contact form validation and submission (endpoint intercepted).
- Trade Partners form: exactly one WhatsApp window, sheet request, status message, phone validation.
- Lazy Turnstile load and explicit render (stubbed). Rating dropdown.
- Catalogue render/search/filter. Generated product page. Blog list and article. Gallery lightbox. Astawan images.
- Admin SRI. Homepage console.

**Could not be tested:**
- **Real devices and other engines:** only Chromium emulation; Safari (WebKit) and Firefox were not installed. iOS-specific behaviour (scroll lock, 16 px zoom fix) follows documented behaviour but was not verified on an iPhone.
- **Live third-party services:** blocked in this sandbox, so they were intercepted or stubbed. These are Supabase reviews (loading/submission), the Cloudflare Worker, real Turnstile challenges, the Google Apps Script sheets, WhatsApp, Google Maps, YouTube and the Unsplash images. Please submit one test enquiry, one partner registration and one review after deploying.
- **Lighthouse / Core Web Vitals:** not run (no Lighthouse available).
- **The GitHub Actions workflow itself** was not run (no repository access). Its scripts were run locally with identical results.
- **Pages CMS editing** was not exercised.

## 15. Files created, modified or deleted

**Created:**
- Layout: `scripts/site-layout.mjs`, `scripts/sync-layout.mjs`
- Styles: `home.css`, `reviews.css`, `contact.css`, `trade-partners.css`
- Scripts: `home.js`, `contact.js`, `turnstile-loader.js`
- SEO: `robots.txt`
- Images: `owner.webp`, `assets/images/1000089802.jpg`, `assets/images/1000090065.jpg`, `assets/images/1000090191.jpg`, `assets/images/1000088145.webp`
- This report

**Deleted:**
- `owner-hero.css` (merged into `home.css`)
- `scripts/scripts/build-brands-index.mjs` (unused duplicate)
- 11 unreferenced images (after approval; zero references verified with `git grep`): `assets/images/1000090536.png`, `1000057271-1.jpg`, and nine `home-*.jpg` files

**Modified:**
- Pages: all 11 public pages (`index`, `products`, `trade-partners`, `blog`, `blog-post`, `astawan`, `media`, `updates`, `contact`, `reviews`, `privacy`) and `admin-reviews.html`
- Styles: `style.css`, `blog.css`, `customer-popup.css`
- Scripts: `script.js`, `website-search.js`, `brands-carousel.js`, `homepage-carousel.js`, `products-catalog.js`, `blog.js`, `blog-post.js`, `media.js`, `updates.js`, `astawan.js`, `reviews.js`, `reviews-page.js`, `customer-popup.js`, `trade-partners.js`
- Build: `scripts/build-product-pages.mjs`, `scripts/build-astawan-pages.mjs`, `scripts/build-blog-index.mjs`, `.github/workflows/build-blog-index.yml` (one trigger path added)
- Content data: `content/products.json` and `content/media/owner-with-scooty.json` (image paths only)
- Regenerated output: `content/*-index.json`, `content/product-pages/page-1.json`, `products/**`, `astawan/**`, `sitemap.xml`

**Commits** on `codebase-audit-refactoring`:
1. Rebuild responsive navigation and consolidate site CSS/JS
2. Serve optimised images for the hero portrait, product photos and gallery
3. SEO and security: robots.txt, canonicals, social tags, schema, pinned CDN script
4. Fix issues found by functional testing
5. Add codebase audit report
6. Apply owner-approved SEO, image cleanup and privacy notice changes

## 16. Remaining issues

**Resolved after owner approval (1 Dec 2026):** items 1, 2 and 4 below were applied, and item 3 (merge) was done.

**Decisions that needed your approval:**
1. **Duplicate catalogue URLs.** `products.html` and `/products/` (generated copy) serve the same page and neither has a canonical. Recommendation: canonicalise to `/products.html`, since the main navigation links there; I can also point breadcrumbs there. This changes which URL Google indexes, so it was not done.
2. **Unreferenced images (~3.6 MB of repository weight, no page-load impact).** They are in the CMS media library, so I left them:
   - `1000090536.png` (2.9 MB; original of `1000090537.webp`)
   - `1000057271-1.jpg` (byte-identical duplicate)
   - 9 old homepage images:
     - `home-blog-plumbing-guide.jpg`
     - `home-hardware-building-materials.jpg`
     - `home-hardware-hand-tools.jpg`
     - `home-hardware-locks-hinges.jpg`
     - `home-hardware-paint-brushes.jpg`
     - `home-plumbing-pipes-fittings.jpg`
     - `home-plumbing-shower-accessories.jpg`
     - `home-plumbing-taps.jpg`
     - `home-sanitaryware-basin.jpg`

   The superseded PNG originals of the optimised product and gallery photos could also go.
3. **Merging `codebase-audit-refactoring` into `main`.** Not done, as instructed. After the merge, the workflow will regenerate pages; the output is identical to what is committed.

**Known limitations, not changed:**
4. **Privacy notice content** — rewritten after approval to cover all forms, using only facts from the code:
   - the enquiry forms → Google Sheet;
   - Trade Partner registration → Google Sheet + WhatsApp;
   - reviews → Supabase, published after approval, protected by Cloudflare Turnstile;
   - browser storage of the language choice and the pop-up flag; no analytics or tracking.

   The owner should still read it once and confirm it matches how the store handles data.
5. **Supabase Row-Level Security** cannot be verified from the code. Confirm that the anonymous key can only `select` approved reviews and cannot `update`/`delete`.
6. **Blog articles are rendered client-side** at `blog-post.html?slug=…`. Google renders JavaScript, but static pages (like the product pages) would index faster and more reliably. This would change URLs, so it was not done.
7. **Duplicated review logic.** `reviews.js` and `reviews-page.js` still duplicate the rating dropdown and submit logic (~150 lines). Kept separate because the live Worker/Turnstile flow could not be tested end-to-end.
8. **Four different custom dropdown implementations:** blog/gallery, catalogue/Astawan, reviews filter, rating. All work and are styled consistently within their pages; merging them into one component is a follow-up.
9. **`reviews.css` still carries `!important`s** inherited from the reviews page form styles.
10. **Hidden duplicate `<h1>` on product pages.** They contain both the English and the hidden Hindi `<h1>`.
11. **Language flash.** Content is authored in English and translated client-side, so a visitor who chose Hindi briefly sees English on each page load.
12. **`content/blog-index.json` (95 KB)** includes full article bodies, but the homepage only needs titles. A summary index would save ~90 KB on the homepage.
13. **`content/product-pages/*.json`** is generated by the workflow but not used by the site.
14. **Hotlinked Unsplash images.** The two Trade Partners images come from `images.unsplash.com`. Self-hosting them (or your own photos) removes a third-party dependency and privacy leak.

## 17. Recommendations for future improvements

1. ~~Approve and apply the items in §16 (1–3).~~ Done.
2. **Titles and descriptions (local SEO)** — applied after approval:
   - Products: "Hardware, Sanitary & Pipe Products in Kumher, Bharatpur | The Kisan Store"
   - Buying Guides: "Pipe, Plumbing & Hardware Buying Guides | The Kisan Store, Kumher"
   - Contact: "Contact & Directions – The Kisan Store, Astawan (Kumher–Nadbai Road)"
   - Homepage description: shorten to about 155 characters and mention Nadbai, e.g. "Hardware, sanitaryware, plumbing and boring pipes on Kumher–Nadbai Road, Astawan. Serving Kumher, Nadbai & Bharatpur. Open daily 7 AM–7 PM."
3. **Claim and complete the Google Business Profile** and keep its name, address and phone identical to the schema/footer.
4. **Generate static blog pages** (`/blog/<slug>/`) in the existing workflow, the same way product pages are generated, and keep `blog-post.html?slug=` as a fallback.
5. **Responsive image sizes:** generate 400/800 px variants of CMS images in the workflow and use `srcset`, so catalogue thumbnails do not download 1000 px photos.
6. **Add Lighthouse CI or PageSpeed checks** to the workflow, and run a real-device pass on iOS Safari and a low-end Android phone.
7. **Consolidate the review scripts and dropdowns** into shared modules once the live review flow can be tested.
8. **Optionally run `sync-layout.mjs` in the workflow**, so editing the header in `scripts/site-layout.mjs` updates every page automatically. This was left manual to avoid changing what the deployment bot commits.

### Maintenance notes for developers and AI agents

- **Navigation/footer:** edit `scripts/site-layout.mjs` → `node scripts/sync-layout.mjs` → commit. Generated pages pick it up on the next workflow run, or run the generators locally: `node scripts/build-product-pages.mjs`, `node scripts/build-astawan-pages.mjs`.
- **Styles:**
  - Shared components → `style.css` (sections are numbered).
  - Page-only styles → that page's CSS file.
  - Trade Partners rules must stay under `.tp-page`.
- **Language:** add `data-en`/`data-hi` (text) or `data-placeholder-en`/`data-placeholder-hi` (inputs). Page scripts that render content should re-render on the `kisan:language-change` event.
- **No build step is needed to deploy:** GitHub Pages serves the repository root as before.

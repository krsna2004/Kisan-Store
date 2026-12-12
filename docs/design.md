# Site design

Every page uses one design, introduced with the homepage redesign (2026-12) and
applied to the whole site afterwards. This page says where its parts live and
the rules that keep it consistent. The homepage has its own notes in
`docs/homepage.md`.

## What is shared (`style.css`)

| Section | What |
|---|---|
| 1. Design tokens | `--k-*` colours (ink, muted, warm tint `#f6f3ee`, stone, hairlines), the type scale (`--k-t-display`, `--k-t-page`, `--k-t-h2` …), spacing, radii and easing. The Fraunces display face (17 KB, weight 400, Latin only) is declared here and preloaded by every page. |
| 4. Header | **Not part of the redesign.** The glass header, its blur, shadows, position and scroll behaviour are unchanged; do not restyle `.button` without `main`, because the header uses it. |
| 6. Page content | Serif `h1`/`h2` inside `<main>` (Hindi headings switch to the body font), pill buttons (`main .button`, `.button-primary`, `.button-light`, `.button-yellow`), `.eyebrow`, `.kh-link`, `.kh-actions`, the page head `.page-hero` (title left, introduction right, hairline below), `.section`, `.section-tint`, `.section-heading`. |
| 7–8 | `.notice` (a footnote under a hairline) and `.kh-cta` (the red closing band). |
| 10 / 10b | Product catalogue and product pages (the product page styles used to be inside `scripts/build-product-pages.mjs`). |
| 11 | Pill filter dropdowns (blog, gallery, catalogue, Astawan). |
| 12–14 | Gallery and lightbox, store updates, the contact page and the road diagram (`.kh-route`, also used on the homepage). |
| 18b | Article cards, article heads (`.page-hero-article`) and article text for the buying guides and Astawan. |

Page files add only what is particular to one page: `home.css`, `blog.css`,
`astawan.css`, `contact.css` (enquiry form), `trade-partners.css`,
`reviews.css` (also the homepage review form) and `customer-popup.css`.

## Rules

- **Real content only.** Photos are the store's own (`assets/images`, `assets/home`). No stock photos, invented prices, ratings or claims; decorative glyph icons were removed rather than replaced.
- **Hindi.** Text switches with `data-en` / `data-hi` on leaf elements. Style Hindi with `:lang(hi)`; Fraunces has no Devanagari, so Hindi headings use the body font at a smaller size.
- **Motion.** Only `transform` and `opacity` are animated, and "Reduce motion" turns effects off.
- **Responsive images.** Display widths for `sizes` are in `scripts/lib/images.mjs` (`SIZES`); `blog.js` and `astawan.js` repeat two of them and must match.
- **Script hooks stay.** Form IDs and names, `data-kisan-*` markers, filter IDs and the review page IDs are read by scripts and the build: restyle around them, do not rename them.

## Checking a change

```
node scripts/build.mjs
node tests/smoke.mjs              # every page in a browser, both languages
TEST_TOOLS_DIR=… node tests/a11y-baseline.mjs
node tests/perf-baseline.mjs
```

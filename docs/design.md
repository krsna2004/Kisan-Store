# Site design

The site's look, written down. Every page uses this one system; every value
here exists as a CSS variable in `style.css` (section 1), and pages use the
names, never raw values. The homepage has its own notes in `docs/homepage.md`.

**Direction: Apple-grade clarity in the store's own colours.** One sans family set
large and tight, white and grey bands, real product photography on rounded
tiles, Liquid Glass labels, hairlines instead of boxes, and one red for every action.
Warmth comes from the photographs and the owner, not from decoration.

**References studied (December 2026):** apple.com and the Apple Store — their
production CSS for the global navigation, type scale, buttons, store cards and
focus rings; stripe.com for the arrow that nudges on hover. Values taken from
them are marked *(Apple)* or *(Stripe)*. Patterns were learned, not copied:
no logos, copy, images or layouts were taken.

---

## 1. Colour

| Token | Value | Role |
|---|---|---|
| `--c-ink` | `#1d1d1f` | Headings and body text *(Apple)* |
| `--c-ink-2` | `#424245` | Strong secondary text, footer links |
| `--c-muted` | `#6e6e73` | Secondary text — 5.0:1 on white *(Apple)* |
| `--c-subtle` | `#86868b` | Placeholders, quiet icons *(Apple)* |
| `--c-line` | `#e3e3e8` | Card outlines, dividers |
| `--c-line-strong` | `#d2d2d7` | Field and button borders *(Apple)* |
| `--c-fill` / `--c-fill-hover` | `#e8e8ed` / `#dcdce1` | Quiet fills: chips, close buttons |
| `--c-surface-2` | `#f5f5f7` | Alternate bands, photo tiles *(Apple)* |
| `--c-dark` | `#000` | The trade-partner band |
| `--c-brand` | `#b91c1c` | **The one action colour**: buttons, links, accents — the logo red, 6.5:1 on white |
| `--c-brand-hover` / `-active` | `#c62424` / `#9f1717` | Hover lightens, press darkens *(Apple's pattern)* |
| `--c-brand-tint` | `#fdf1f1` | Icon wells, avatars |
| `--c-gold` | `#ffd43b` | Logo yellow — the logo foot, the red band's edge, eyebrows on black. Never a button. |
| `--c-success` | `#1a7f37` | "Available", "Open" dots |
| `--c-warning` | `#a35b00` | "Unavailable" |
| `--c-error` | `#d70015` | Field errors |
| `--c-star` | `#f5a524` | Rating stars |
| `--c-focus` | `#0071e3` | Keyboard focus ring and field focus *(Apple)* |

Rules: one red per view does the asking; everything else is ink or grey.
Yellow is a signature, not a colour to fill with.

## 2. Typography

**Family:** `-apple-system, BlinkMacSystemFont, "InterVar", …` — Apple devices
get SF Pro (Apple's own font); everything else gets **Inter** with optical
sizing, on screens from 861px. Phones use their built-in font (Roboto on
Android), which saves the download. Inter is self-hosted (`assets/fonts/inter-var.woff2`, 43 KB: weights 400–700,
text-to-display optical sizes, Latin). Devanagari falls through to the system
font (Noto Sans Devanagari, Kohinoor, Nirmala UI).

| Token | Size | Line height | Tracking | Weight | Use |
|---|---|---|---|---|---|
| `--t-hero` | 40 → 70px | 1.02 | −0.036em | 600 | Homepage headline |
| `--t-display` | 38 → 64px | 1.05 | −0.028em | 600 | Page titles |
| `--t-h2` | 32 → 48px | 1.06 | −0.028em | 600 | Section headings |
| `--t-h3` | 22 → 28px | 1.18 | −0.024em | 600 | Sub-headings |
| `--t-title` | 19px | 1.28 | −0.02em | 600 | Card titles |
| `--t-lead` | 18 → 21px | 1.45 | −0.012em | 400 | Introductions |
| `--t-body` | 17px | 1.53 | −0.011em | 400 | Body *(Apple: 17px)* |
| `--t-small` | 15px | 1.5 | −0.01em | 400–500 | Card text, links |
| `--t-caption` | 14px | 1.5 | — | 400 | Meta, footer |
| `--t-micro` | 13px | 1.3 | +0.1em, caps | 600 | Eyebrows |

- Headings: `text-wrap: balance`; paragraphs: `text-wrap: pretty`.
- Numbers that line up (phone, prices, counts): tabular figures, never broken.
- **Hindi:** letter-spacing is always 0 (tracking breaks the headline bar that
  joins Devanagari letters), headings get 1.32 line height, uppercase is off,
  and the hero is set 24% smaller.

## 3. Space and layout

- 4px grid. Gaps: `--gap` 12 → 24px.
- Content width `--max` 1200px; reading column `--max-text` 720px.
- Side margins `--gutter` 20 → 40px.
- Sections `--section` 60 → 136px; compact `--section-sm` 44 → 92px;
  `--head-gap` 28 → 56px under a section heading.
- Header `--header-min`: 56px (phones), 64px (≥1024px), plus `--header-gap` 8px
  above it. `--header-height` is both together, measured by `script.js`.
- Breakpoints: 540 / 860 / 1100px (phones, tablets, desktops). One exception:
  three catalogue columns from 700px. Below 541px every group of page actions
  (`.kh-actions`, `.product-actions`, `.contact-actions`,
  `.astawan-business-actions`) stacks at full width.

## 4. Shape and depth

| Token | Value | Use |
|---|---|---|
| `--r-xs` | 8px | Small chips |
| `--r-sm` | 12px | Fields, menu items |
| `--r-md` | 18px | Cards, menus |
| `--r-lg` | 28px | Tiles, hero photos, panels *(Apple Store: 28px)* |
| `--r-pill` | 980px | Buttons, search, segmented controls *(Apple)* |
| `--sh-card` | `2px 4px 12px rgba(0,0,0,.08)` | Resting card *(Apple Store)* |
| `--sh-card-hover` | `2px 6px 20px rgba(0,0,0,.14)` + `scale(1.01)` | Hovered card *(Apple Store)* |
| `--sh-pop` | hairline + `0 16px 40px -12px rgba(0,0,0,.22)` | Menus, flyouts, dropdowns |
| `--sh-modal` | `0 40px 100px -24px rgba(0,0,0,.45)` | Dialogs |

- **Concentric corners:** an inner element's radius = outer radius − inset
  (the portrait caption: 28 − 12 = 16px).
- **Hairlines** (`--hairline`): 1px, and a single device pixel (0.5px) on
  high-density screens.
- **Liquid Glass** (`style.css` §20, `liquid-glass.js`) — Apple's material for
  what floats above the page: the header, the "Explore" flyout, the product
  page's bottom bar and labels on photos. Little blur (3–5px), more saturation,
  a bright rim (`--glass-rim`) and a background that bends at the edge.
  - *White glass* (`--glass`) carries dark text, *clear glass* (`--glass-clear`)
    white text, on photos only. Small text needs at least 72% white behind it;
    `tests/liquid-glass-test.mjs` measures 4.5:1 while the page scrolls.
  - The bending is an SVG filter that only Chrome and Edge can draw; Safari and
    Firefox show the same glass without it.
  - Everything is solid white unless `script.js` sets `html.liquid`: not on
    phones with under 4 GB of memory, with data saver or with "reduce
    transparency". If scrolling stutters, `liquid-glass.js` removes the bending,
    then the glass, for the rest of the visit.
  - Never put glass on glass, or on cards and text blocks.

## 5. Motion

| Token | Value | Use |
|---|---|---|
| `--ease` / `--dur` | `cubic-bezier(.4,0,.6,1)`, 0.24s | State changes *(Apple nav)* |
| `--ease-card` | `cubic-bezier(0,0,.5,1)`, 0.3s | Card lift *(Apple Store)* |
| `--ease-out` | `cubic-bezier(.16,1,.3,1)`, 0.8–1.2s | Entrances, reveals |
| `--ease-arrow` | `cubic-bezier(.25,1,.5,1)`, 0.3s | Arrow nudge (3px) *(Stripe)* |

Only `transform` and `opacity` animate. Hover effects exist only for a fine
pointer (no stuck states on phones). "Reduce motion" turns every animation off.

## 6. Components

**Buttons** — pills, flat colour, 16px/500, icon 18px with 8px gap.
Sizes: `button-sm` 36px · default 44px · `button-lg` 52px.
Variants: `button-primary` (red), `button-light` (outline, 1px inset border),
`button-quiet` (grey fill), `button-white` and `button-ghost` (on red or black).
Press: `scale(.98)`. Disabled: 42% opacity. Focus: 2px blue ring, 3px offset.

**Links** — `inline-link` / `kh-link`: brand red, the underline draws in on
hover, arrows nudge 3px. External links end in the `arrow-up-right` icon,
internal ones in `arrow-right`; WhatsApp actions carry the WhatsApp mark.

**Fields** — 50px tall, 12px corners, 1px `--c-line-strong` border, 17px text
(no iOS zoom). Hover darkens the border; focus is a blue border with a 4px
soft ring; invalid (after the visitor has typed) is red with a pink fill.
Checkboxes and radios use the brand colour.

**Cards** — white on the grey band (or grey on white), 18px corners,
`--sh-card`, lift on hover. Product photos sit on `#f5f5f7` with
`mix-blend-mode: multiply`, so white studio backgrounds become the tile.

**Navigation** — a floating glass capsule, 56/64px tall, 8px from the top. Over
a photo at the top of a page it is clear with white text; elsewhere white. Desktop: 14px links with a grey pill for hover and the current page;
"Explore" opens a glass card with icon wells. Phones: a full-screen menu
with 26px links that arrive in a 30ms cascade, plus a "Talk to the store"
card (WhatsApp, Call, opening hours). The menu icon is Apple's two lines.

**Catalogue** — one page head, then one toolbar on the grey shelf: the result
count on the left, search and category on the right (above the count on
tablets and phones). No results: a white card with the next steps (ask on
WhatsApp, show all products) instead of a dead end. "Ask for price" is a full-width tinted
pill, 40px tall, so it is easy to hit with a thumb. Homepage product rails end
in a "See all products" card.

**Page head with a photo** — `.page-hero.has-photo` (Products, Contact,
Gallery): a real shop photo from `assets/page-heads/` behind the title, under a
dark layer of at least 60% that keeps white text at 4.5:1. Other pages keep the
plain white head. The homepage's top section works the same way, with moving
photos or a video from Pages CMS (`docs/homepage.md`).

**Website search** (button: `website-search.js`, `style.css` §16; window:
`website-search-panel.js`, `website-search.css`, loaded on first use) — one search for
the whole site, opened from the header (a grey pill with a ⌘K / Ctrl K hint
from 1280px, a 44px search icon below), with ⌘K / Ctrl K or with "/".
Wide screens get a 720px frosted sheet over a blurred page; phones get a
full-screen sheet with an iOS-style field and "Cancel" (Android's Back closes
it). Before typing: recent searches, category and brand chips, and quick links.
Results: filter pills with counts (ink when on), groups with photo tiles or
red icon wells, a larger "Top hit" card when one result clearly leads,
each matched word (to its end) on a soft logo-yellow highlight, and a link that opens the catalogue
filtered (`/products.html?q=`). No results: a "Did you mean" fix when one
exists and a red "Ask the shop on WhatsApp" pill. ↑ ↓ move, Enter opens,
Esc clears then closes. Matching forgives typos (not in short Hindi words),
knows Hinglish and Hindi words for common items (`SYNONYMS`), and indexes every
section of the site's pages; nothing loads until a visitor shows intent.

**Product page** — the photo stays in view while the copy scrolls; a
"Price & availability" card (WhatsApp, Call, hours, place) leads the copy;
on phones a floating glass capsule keeps "Ask for price" and Call in reach after that
card scrolls away, and steps aside for the footer. Description headings share
one look at any Markdown level; a heading that opens the description is shown
as a tagline. Long descriptions repeat the WhatsApp button under a hairline.

**Loading and empty states** — reviews load as grey bars in the shape of a
card (a light sweep, still when motion is reduced); a missing average is a
thin grey dash; "no reviews yet" points to the form. The moving brand strip
pauses under the mouse and has a Pause / Play pill (WCAG 2.2.2).

**Ratings** — five stars drawn by one CSS mask (`.review-stars`,
`.rating-stars`, `--r` = filled count); no glyphs, so every phone shows the
same shape. Reviewers get an initial in a circle.

**Footer** — Apple's: grey band, 14px type, monochrome round icons that fill
with ink on hover, hairline above the legal line.

## 7. Icons and imagery

- One icon set: `assets/icons/sprite.svg` — 24px grid, 1.75 stroke, round caps and
  joins (WhatsApp, YouTube and the star are filled). Markup:
  `<svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-NAME"></use></svg>`;
  build scripts use `icon()` from `scripts/lib/icons.mjs`. Icons take the text
  colour and are always decorative: the text names the action.
- CSS-drawn glyphs (dropdown chevrons, checks, lightbox controls) use the
  `--i-*` mask images in `style.css`, so no character glyphs are needed.
- No emoji or text symbols as icons.
- Photography: real store and product photos only, on rounded tiles.

## 8. Where the parts live

| File | What |
|---|---|
| `style.css` | 1 tokens and the Inter font · 4 header (glass capsule, flyout, phone menu) · 5 buttons and links · 6 page content (type, `.page-hero`, `.section`, `.kh-actions`) · 7–8 notice and the red closing band · 9 footer · 10 catalogue · 10b product pages and the phone action bar · 11 dropdowns · 12–14 gallery, lightbox, updates, contact, road diagram · 15 shared form fields · 16–18 search button, brands, promotions · 18b article cards and article text · 19 Hindi, accessibility and print · 20 Liquid Glass · 21 older browsers |
| Page files | Only what is particular to one page: `home.css` and `home-motion.css`, `blog.css`, `astawan.css`, `contact.css`, `trade-partners.css`, `reviews.css` (also the homepage review form), `customer-popup.css`, `admin-reviews.css` (the private review admin; its Approve button is green, because red beside "Reject" reads as a warning) |
| `assets/icons/sprite.svg` | The icon set (section 7) |
| `scripts/site-layout.mjs` | Header and footer markup for every page |

## 9. Rules

- **Real content only.** Photos are the store's own (`assets/images`,
  `assets/home`). No stock photos, invented prices, ratings or claims.
- **Hindi.** Text switches with `data-en` / `data-hi` on leaf elements: an
  icon goes beside such an element, never inside it. Style Hindi with
  `:lang(hi)` (section 2).
- **Motion.** Only `transform` and `opacity` animate, and "Reduce motion"
  turns effects off.
- **Responsive images.** Display widths for `sizes` are in
  `scripts/lib/images.mjs` (`SIZES`); `home.js`, `blog.js`,
  `astawan.js`, `media.js` and `products-catalog.js` repeat some of them and must
  match (`tests/page-weight-test.mjs` checks this).
- **Older phones.** The site must work in browsers from 2018. In public scripts
  avoid `?.`, `??`, `flatMap`, `replaceAll` and `\p{…}`. In CSS, write a plain
  value before `clamp()`, `min()` or `max()`, and `top/right/bottom/left` instead
  of `inset`. Do not put `clamp()` in a `calc()` that also has `var()`:
  older browsers then drop the whole value; use an `@supports` block.
  What needs more is in `style.css` §21.
- **Weight.** At most 300 KB for the homepage and 250 KB for other pages on a
  phone, until the page has loaded.
- **Script hooks stay.** Form IDs and names, `data-kisan-*` markers, filter IDs
  and the review page IDs are read by scripts and the build: restyle around
  them, do not rename them.
- New colours, sizes or radii go into section 1 of `style.css` and this file
  first, then into components.

## Checking a change

```
node scripts/build.mjs
node tests/liquid-glass-test.mjs  # glass, its fallbacks, readable text
node tests/page-weight-test.mjs   # download size, photo sizes, older-phone syntax
node tests/smoke.mjs              # every page in a browser, both languages
TEST_TOOLS_DIR=… node tests/a11y-baseline.mjs
node tests/perf-baseline.mjs
```

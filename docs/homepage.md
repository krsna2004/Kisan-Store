# Homepage and page titles in Pages CMS

| CMS entry | File | What it controls |
|---|---|---|
| **Homepage** | `content/settings/homepage.json` | Every heading, text and button label on the homepage (English and Hindi); Google title, description and share preview; which products and guides the carousels show; the announcement banner |
| **Homepage Top Photos & Video** | `content/settings/homepage-top.json` | The photos or video behind the top section, with separate uploads for phones and computers (steps: `docs/cms-guide.md`) |
| **Page Titles & Descriptions** | `content/settings/pages.json` | Google title, description and share preview of Products, Trade Partners, Buying Guides, Astawan, Gallery, Store Updates, Contact, Reviews and Privacy |
| Business Information (unchanged) | `content/settings/business.json` | Address, phone, WhatsApp, hours, map. Shown on the homepage too; change them there, not in Homepage |

After you save, the website is rebuilt automatically. The change is online about 2–3 minutes later.

## Change a homepage text (phone)

1. **Homepage** → open the section, for example **Top of the Page (Hero)**.
2. Change the English text. Fill in the field below it, **Hindi · …**, for the Hindi version.
   - Leave a Hindi field empty to show the English text in Hindi mode.
3. **Save**.

Every English text is required. The website is not updated if one is empty, and the build log says which one.

Not changed here:
- **Address, hours and phone** under the hero and in "Visit Our Shop": these come from **Business Information**.
- **The owner photo**: only its description can be changed (**Owner photo: description**). Replacing the photo is planned for a later update, together with image sizes for phones.

## Main button

**Top of the Page (Hero) → Main button goes to** is a choice of site pages (Products, Contact, Trade Partners, …), so the link cannot be mistyped.

## Product carousels

**Products Section**:
- **First / Second carousel: categories**: available products in these categories are shown, up to 10. Today: Hardware, Paint, Tools / Sanitary, Plumbing.
- **Featured products (optional)**: shown first, in the order you choose, then the rest of the categories. Leave empty for the automatic choice.

A product that is not published or not available is not shown, even when featured. The content check warns about it.

## Buying guides carousel

**Buying Guides Section → Featured guides (optional)**: shown first, in your order. The rest of the 8 places are the newest guides.

## Announcement banner

1. **News & Updates** → open or add an update:
   - **Feature This Update** on;
   - **Expiry Date** (the last day it should show);
   - **Publication Status** Published.
2. **Homepage → Announcement Banner → Show the banner** on. **Save**.
3. The banner appears above the homepage. It shows the update's title and message, or **Own banner text** if you fill it in. It has a link to Store Updates.
4. After the expiry date it disappears by itself: visitors' browsers hide it, and the daily rebuild removes it.

If the banner is on but no update qualifies, nothing is shown and the content check warns.

## Google title, description and share preview

- **Homepage → Google & Sharing**, and **Page Titles & Descriptions → (page)**:
  - **Page title (Google)**: browser tab and Google results. Google usually shows about 60 characters.
  - **Meta description (Google)**: one or two sentences. Google usually shows about 155 characters.
  - **Share title / Share text**: the preview on WhatsApp, Facebook and X. Leave empty to use the page title and description.
  - **Share image** (homepage only), with its description.
- Titles over 65 characters and descriptions over 160 get an SEO warning. These are not errors.
- Search ranking is not guaranteed by any title.

## What the build checks

| Level | Check |
|---|---|
| Stops the build | An empty English homepage text; an empty page title or description; a featured product, guide or carousel category that no longer exists; a main-button link that is not a site page; a missing share image |
| Stops the build | A homepage top photo or video that does not exist |
| Warning | No top photo switched on (the standard shop photo is shown); a top video over the size limit or in HEVC format; homepage texts without Hindi; long titles or descriptions; banner on with no featured, unexpired update; featured product not available; a phone number, e-mail, map link or PIN in these texts that differs from Business Information |

## How it works

- `scripts/apply-settings.mjs` writes the texts into `index.html`. Each text element is marked `data-kisan-home="section.field"`. It also writes the head tags of every page.
- `scripts/build-homepage.mjs` builds the product and guide carousels into the page, so they are readable without JavaScript. It also writes the banner. `home.js` downloads the product and guide data only to draw the carousels in Hindi, and hides an expired banner.
- **Top photos and video:** `scripts/lib/homepage-top.mjs` reads the entry, and `scripts/build-homepage.mjs` writes it between the `kisan:home-top` markers in `index.html`.
  - The build makes small versions (480 to 1920 px wide) of each upload; visitors never get the original.
  - The first photo is part of the page. `home-top.js` loads the next photo or the video after the page has loaded, and only the version for that screen.
  - With "reduce motion", data saver or a 2G/3G connection only the first photo is shown.
  - The dark layer in `home.css` §4 keeps white text at 4.5:1 or better on any photo.
- `scripts/migrate/homepage.mjs` moved the texts into the CMS (Phase 6).
  - **Check:** the text, links, image descriptions and head tags of every page were unchanged. Exceptions:
    - arrows on 12 buttons now stay in Hindi mode;
    - the X/Twitter title and description of the homepage and Trade Partners page now follow the share title and text.
  - **`--reverse`:** removes the bindings again.

## Design, images and motion

Apart from the top photos, nothing to change in Pages CMS: the design works with whatever text and products are saved.

The homepage layout (2026-12 premium redesign), top to bottom:
1. Hero, on moving shop photos or a video with a dark layer: headline, intro and buttons on the left. On the right (below, on phones), two real shop photos (engine oil, hose pipes) carrying the two hero badges, and the owner on a red panel with the name card.
2. Facts band: three grey tiles, each with an icon in a white well (service, location, hours).
3. Product galleries (hardware, sanitary & plumbing) on the grey band, each ending in a "See all products" card, then the brand strip (Pause / Play under it).
4. "Personal help" statement with three numbered steps.
5. Trade partners on a black band with a real photo.
6. "More from The Kisan Store": an editorial index of guides, gallery and updates.
7. Reviews (skeleton cards while loading), buying guides, visit details with a road diagram (Kumher – Astawan – Nadbai, shared with the contact page), and a red closing call to action.

The header (floating glass capsule, "Explore" card, full-screen phone menu) and the footer follow the same design; see `docs/design.md` › Components.

| What | Where |
|---|---|
| Colour, type and spacing tokens, the Inter font, buttons, eyebrows, text links and the red closing band (shared with every page; see `docs/design.md`) | `style.css` |
| Homepage layout, the hero entrance (moves only, no fade), review skeletons | `home.css` (loaded after `style.css`) |
| Hover and press feedback, sections rising into place while scrolling, statement heading filling in on scroll, owner photo sinking and trade photo panning with the scroll, review skeleton shimmer | `home-motion.css` (added by the script, after the first paint) and `home-motion.js` |
| Scroll progress line and previous/next arrows under the product, guide and review galleries (only when the cards do not all fit) | `home-motion.js` |

Fonts and images:
- **Type:** one family for headings and text: SF Pro on Apple devices, elsewhere Inter (SIL Open Font License, `assets/fonts/OFL-Inter.txt`), a 43 KB variable subset (weights 400–700, optical sizes), preloaded. Phones (up to 860 px) use their own font and do not download it. Hindi falls through to the system Devanagari font. See `docs/design.md` › Typography.
- **Hero photos:** the two shop photos are marked `data-kisan-sizes="<sizes>"`. The build (`scripts/build-homepage.mjs`) writes their `srcset` and `sizes` from `assets/resized/manifest.json`, so they are served at the right size.
- **Trade partners photo:** `assets/home/trade-partners-760.webp` and `-480.webp`, a crop of `share-partners.jpg` without the banner text.
- **Product card text:** product descriptions are Markdown. Cards show a plain excerpt: heading lines are dropped and list, link and emphasis marks removed. `plainExcerpt()` does this in both `scripts/build-homepage.mjs` and `home.js`, and the two must stay the same.

Rules that keep the page fast:
- Only `transform` and `opacity` are animated (the graphics card does the work). The one exception, the statement fill, is set from script on scroll, not a CSS animation.
- The headline, intro, note and owner photo only move, they never fade in: they are painted at once, so the Largest Contentful Paint is not delayed and contrast checks never see half-faded text.
- Only blocks that start below the screen are hidden for the scroll reveal; without JavaScript nothing is hidden.
- Looping effects: the top photos or video (stopped off screen; no pause button, by the owner's choice, so WCAG 2.2.2 is not fully met; "reduce motion" still stops them), the brand strip (with a pause button), and the shimmer while reviews load.
- Scroll-linked effects are for computers only. Liquid Glass is shown on fast enough devices (`docs/design.md` › Shape and depth). The effects use CSS scroll timelines (Chrome, Edge, Safari 26); other browsers show the page without them.
- "Reduce motion" in the phone or computer settings turns every effect off; the brand strip then becomes a strip you can scroll by touch or keyboard.

**Weight.** A phone may download at most 300 KB until the homepage has loaded, and 250 KB for any other page. `tests/page-weight-test.mjs` fails above that.

Measured after the 2026-12 redesign, before the photo top section (Lighthouse 12, local server, same machine as the `main` comparison):

| | Mobile performance | LCP | CLS | Desktop performance |
|---|---|---|---|---|
| Before (`main`) | 96 | 2.7 s | 0.001 | 100 |
| After | 98 | 2.3 s | 0.001 | 100 |

axe (WCAG 2.0/2.1 A and AA, 26 page/language runs): no violations. Re-measure with `tests/perf-baseline.mjs` and `tests/a11y-baseline.mjs`.

## Tests

```
node tests/homepage-test.mjs      # texts, head tags, carousels, featured items, banner, errors, browser
node tests/homepage-top-test.mjs  # top photos and video: build output, phone and computer, slow connections
node tests/page-weight-test.mjs   # download size of every page on a phone
node tests/smoke.mjs              # homepage carousels, links without JavaScript, language switch
node tests/cms-config-check.mjs   # every stored key has a CMS field
```

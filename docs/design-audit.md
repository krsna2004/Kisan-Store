# Design audit: The Kisan Store

Date: 12 December 2026. Code audited: `main` at `d5b2fcd`, which includes the shared design system.

## How this was checked

- **Build:** a local build of the repository. The live site (thekisanstore.in) could not be reached from the audit sandbox. It is deployed from the same `main` branch.
- **Screenshots:** 203 page renders: 29 pages at 375, 768, 1024, 1440 and 1920 px wide, plus Hindi at 390 and 1440. Key pages were then reviewed at full size.
- **Browser tests:**
  - mobile menu;
  - header search;
  - catalogue, blog and Astawan search, filters and empty results;
  - contact and trade-partner form validation;
  - enquiry pop-up in English and Hindi;
  - reviews page and homepage reviews when loaded, empty, still loading and failing. Supabase is blocked from the sandbox, so review data was simulated.
  - keyboard tab order;
  - reduced motion;
  - sticky product image.
- **Code review:** `style.css`, `home.css`, `home-motion.css`, `home-motion.js`, page CSS, page scripts and the page generators.
- **Tools:** axe-core (13 pages, English and Hindi) and Lighthouse.

Each finding is tagged:

- **Defect:** something objectively wrong, broken, inconsistent or inaccessible.
- **Suggestion:** a design judgement.

### Already in good shape (no action)

- **Layout and loading:** no horizontal overflow at any width; no console errors; every image loads.
- **Accessibility:** axe reports 0 violations; Lighthouse accessibility is 100 on every audited page.
- **Speed:** Lighthouse performance is 98–100.
- **Reduced motion:** with it on, no animation or transition runs and no content stays hidden.
- **Mobile menu:** works, has no overflow, and `aria-expanded` is correct.
- **Forms:**
  - required fields are enforced;
  - the submit button is disabled while sending;
  - contact and trade-partner messages are bilingual.
- **Product page:** the sticky image works.
- **Product Markdown on product pages:** converted to HTML; no raw `#` or `**` appears.

---

## Critical defects

### C1. Raw Markdown in site search results
- **Page:** every page (header search panel).
- **File:** `website-search.js`. It indexes product `description` as raw text (lines 173 and 223).
- **Problem:** searching "hose" shows *"Product · ### \*\*Water Hose Pipes – Flexib…"*. The same happens for Astral Vega ("## Astral Vega…"), and for any future product written with headings or bold text.
- **Why it matters:** broken-looking text in the site's main search tool, in front of customers.
- **Fix:**
  - Strip Markdown from the snippet, using the same rules as `plainExcerpt()` in `home.js`. The search still matches the words.
  - Skip a leading heading that only repeats the product name.
  - No CMS change.

### C2. Enquiry pop-up is entirely English in Hindi mode
- **Pages:** Home, Reviews.
- **File:** `customer-popup.js`. Its markup is built in JavaScript with no `data-en`/`data-hi`, and its status messages ("Sending…", thank-you, error) are English strings.
- **Problem:** a Hindi visitor gets a full-screen English form. This was confirmed in the browser with the site set to Hindi.
- **Why it matters:** it is the site's main lead-capture tool, and it breaks the bilingual promise at the moment of conversion.
- **Fix:**
  - Add Hindi for the title, intro, labels, placeholders, consent text, button and all status messages.
  - Follow the current language and update when it changes.
  - Field `name`s, IDs, the Apps Script payload and the once-per-session rule stay the same.

---

## High-priority improvements

### H1. Review journey is only half translated (Defect)
- **Pages:** Reviews, Home (review form).
- **Files:** `reviews.js` (`setMessage(...)` strings, "Select your rating"); `reviews-page.js` ("Loading approved reviews…", "Showing N reviews in this view.", empty and error text, summary text); placeholders in `reviews.html` and `index.html`.
- **Problem:** labels switch to Hindi, but placeholders, validation messages, the submit result and the list/summary status stay English.
- **Fix:** use the site's existing `data-placeholder-en/-hi` mechanism and an `isHindi()` helper for script messages. Supabase, Turnstile, field names and the moderation flow are untouched.

### H2. Brand strip moves forever with no way to pause it (Defect, accessibility)
- **Page:** Home ("Top Brands").
- **File:** `brands-carousel.js`, `style.css` section 17.
- **Problem:** the logo marquee scrolls continuously and doesn't pause on hover or focus. There is no pause control. This fails WCAG 2.2.2 (Pause, Stop, Hide, Level A); axe cannot detect it.
- **Why it matters:** besides accessibility, the motion adds nothing at desktop width, where all 8 logos fit on one row.
- **Fix (recommended):** a static row of logos that wraps on small screens, with no motion and less JS work.
- **Alternative:** keep the marquee, but pause on hover/focus and add a visible pause button. This is your choice (see "Decisions needed").

### H3. Product description headings look different on every product, and the first one repeats the title (Defect)
- **Pages:** product pages.
- **Files:** `scripts/build-product-pages.mjs` (`markdownToHtml`, `data-look`); `style.css` 10b (`.product-description h*`) together with the global `main h2` serif rule.
- **Problem:**
  - Description `h2`s inherit the large-heading serif style, while `h3`–`h6` render as bold sans.
  - So the same Markdown looks different on each product. Water Hose shows only small serif headings; Astral Vega has a serif first heading, then bold sans ones.
  - Both descriptions open with a heading that repeats the H1 ("Water Hose Pipes" → "Water Hose Pipes – Flexible & Durable…").
- **Fix:**
  - Use one heading style inside descriptions: sans semibold in two sizes.
  - When a description opens with a heading, show it as a tagline under the H1 instead of a second heading.
  - The heading order for SEO stays valid, and the content is unchanged.

### H4. The enquiry button sits below long descriptions (Suggestion, measured)
- **Pages:** product pages.
- **File:** `scripts/build-product-pages.mjs`, `style.css` 10b.
- **Problem:** "Ask for Price on WhatsApp" is the only action on the page, but it comes after the whole description. On Astral Vega it is 2,357 px down on desktop (2.6 screens) and about 3,300 px down on mobile.
- **Why it matters:** this button is the page's purpose.
- **Fix:**
  - Put the button pair directly under the stock/brand line, above the description, and keep a repeat at the end.
  - Links, `data-` attributes and WhatsApp messages stay unchanged.

### H5. Astawan topics lead to empty lists (Defect)
- **Page:** Astawan hub.
- **Files:** `scripts/build-astawan-pages.mjs` (`topicGrid`), `astawan.js`.
- **Problem:**
  - Ten topics are shown as links, and nine have no articles.
  - Clicking one hides the featured article and shows "No articles match your search", though the visitor never searched.
- **Fix:**
  - Show the article count for each topic, worked out at build time.
  - Show topics with no articles as muted "Coming soon" items rather than links.
  - Use a topic-specific empty message ("No articles in this topic yet").

### H6. Catalogue search and results feedback (Defect)
- **Page:** Products.
- **Files:** `products.html` (placeholder), `products-catalog.js` (status text), `style.css` section 10.
- **Problems:**
  - The search placeholder is cut off at every width ("Search by product name, Hindi nar…") and has no Hindi version.
  - The status reads "9 product(s) found. Showing 1–9.".
  - The count sits *below* the grid, so a phone user typing a search cannot see it.
  - "No results" is a bare grey line with no next step.
- **Fix:**
  - A short bilingual placeholder ("Search products" / "उत्पाद खोजें").
  - A pluralised count placed beside the filters.
  - An empty state with **Clear search** and **Ask the store on WhatsApp about "…"**, using a prefilled message. Most stock is not listed online, so this turns a dead end into an enquiry.

### H7. Two stacked headings push products below the fold (Suggestion)
- **Page:** Products.
- **File:** `products.html`, `style.css`.
- **Problem:**
  - The page opens with "Product catalogue / Essentials for home…" and then a second head, "Available products / Products from our store".
  - The first product row starts about 615 px down on desktop and 680 px on an 812 px phone screen.
- **Fix:**
  - Use one heading block: eyebrow, H1, one-line lead, then search and filter.
  - This saves about 250 px.
  - These headings are static HTML, not CMS fields. `#catalog-title` is kept for `aria-labelledby`.

### H8. The enquiry pop-up covers the whole phone screen (Suggestion, needs your decision)
- **Pages:** Home, Reviews.
- **File:** `customer-popup.js`, `customer-popup.css`.
- **Problem:**
  - It opens 9 seconds after load, once per browser session, so again on every new visit.
  - On a phone it fills the entire screen.
  - Google treats this as an intrusive interstitial, which can hurt mobile search ranking, and it interrupts people reading.
  - On `reviews.html` it interrupts people who came to read or write a review.
- **Options (the feature stays in every case):**
  1. On phones, show it as a short bottom sheet with one button that opens the form.
  2. Open it only after the visitor scrolls halfway or after 30 seconds.
  3. Don't auto-open it on the Reviews page.

---

## Medium-priority improvements

### M1. Same action, different words (Defect)
- **Problem:**
  - Availability is shown as "Available" (catalogue, product page) and as "Listed in catalogue" (homepage cards).
  - The enquiry action is "Ask for Price", "Ask on WhatsApp" and "Ask for Price on WhatsApp" in different places.
- **Files:** `scripts/build-homepage.mjs`, `home.js`, `products-catalog.js`, `scripts/build-product-pages.mjs`.
- **Fix:** one wording for each, in English and Hindi. Both are driven by the CMS `available` field, so nothing is invented.

### M2. Other Hindi gaps (Defect)
- **Problem:**
  - Product breadcrumbs ("Home / Products / …") stay English.
  - The search placeholders on Blog, Astawan and Catalogue stay English.
  - So do the "Search the site…" results headings in Hindi mode.
- **Files:** `scripts/build-product-pages.mjs`, `blog.html`, `astawan.html`, `products.html`.
- **Fix:** existing bilingual attributes.

### M3. Phone number and email don't look tappable (Defect)
- **Page:** Contact.
- **File:** `style.css` section 14 (`.contact-facts a`).
- **Problem:** the links are dark text with no underline, and the colour change only happens on hover. Touch screens have no hover.
- **Fix:** brand-red link colour with a subtle underline, matching links elsewhere.

### M4. Uneven interactive feedback (Defect)
- **Problems:**
  - Catalogue cards have no hover or press feedback, while blog and Astawan cards do.
  - Buttons have a press state only on the homepage (`.kh .button:active`).
  - Each catalogue card has three tab stops (image, name, CTA): 27 stops for 9 products. The image link duplicates the name link.
- **Fix:**
  - The shared card hover from the article cards.
  - A shared `main .button:active` rule.
  - Take the image link out of the tab order (`tabindex="-1"`, `aria-hidden`). The name link remains.

### M5. Unbalanced product rows on the homepage (Defect)
- **Page:** Home.
- **File:** `scripts/build-homepage.mjs`, `home.js`, `home.css`.
- **Problem:** "Hardware essentials" has 2 products, so about 60% of the row is empty at desktop width.
- **Fix:**
  - End every product row with a "See all products" card that links to the catalogue.
  - Hide the arrows and progress bar when the row doesn't scroll.

### M6. Reviews states (Defect)
- **Page:** Reviews.
- **File:** `reviews.css`, `reviews-page.js`.
- **Problems:**
  - On phones, short reviews leave a large empty area in their cards because of a minimum height.
  - With zero reviews, the summary shows "—" and five empty stars, which reads like a zero rating.
  - The loading state is plain text.
- **Fix:**
  - Remove the minimum height on phones.
  - Empty state: "No reviews yet, be the first", linking to the form.
  - Simple placeholder bars while loading.

### M7. Design-token and breakpoint sprawl (Defect, maintainability)
- **Files:** all CSS.
- **Problems:**
  - **Two colour sets:**
    - older components use `--ink #171717` and `--muted #666875` (cool grey);
    - newer ones use `--k-ink #1a1714` and `--k-muted #6b645c` (warm grey).
  - **Hard-coded values:** 130 raw hex colours in `style.css` and 74 distinct font sizes.
  - **Breakpoints:** about 30 different widths, including 540/541, 600/601, 640/641, 700/701, 760/761, 800/801, 860/861, 960/961, 1000/1001 and 1024, so sections change layout at different widths.
- **Fix:**
  - Move page CSS (not the header) onto the `--k-*` tokens and three breakpoints (≤540, ≤860, ≥1100).
  - The only visible result is that the greys match.

### M8. `!important` used to win a style conflict (Defect)
- **File:** `home.css:142`. `.product-availability` uses three `!important`.
- **Fix:** a more specific selector instead. The other `!important`s are legitimate: screen-reader-only text, `[hidden]`, reduced motion and print.

### M9. Button widths on phones follow no rule (Suggestion)
- **Problem:**
  - Full width: homepage hero, contact card, CTA band, product page.
  - Auto width: trade-partners hero, homepage statement, visit card, Astawan business panel.
- **Fix:** one rule: page actions stack at full width below 540 px.

### M10. Header search results panel is cramped (Suggestion; touches the header component)
- **File:** `style.css` (`.ks-desktop-results`), `website-search.js`.
- **Problem:** the panel is as narrow as the search field, so a page result wraps to 5 lines. Titles also carry the "| The Kisan Store" suffix.
- **Fix:**
  - Give the results panel a minimum width of 360 px.
  - Drop the site-name suffix from result titles.
  - The header bar itself is unchanged.

### M11. Homepage is about 13½ screens long on a phone (Suggestion)
- **Page:** Home.
- **Problem:**
  - The page is 11,069 px tall at 375 px wide.
  - Buying guides appear twice: in the "Guides, gallery & store updates" list and in the "Latest buying guides" carousel.
  - The "Personal help" steps repeat the trust strip and the final call to action.
- **Fix:**
  - Fold the guides entry out of the list, since the carousel already covers it.
  - Tighten the "Personal help" section on phones.
  - CMS fields stay. Nothing bound to the CMS is removed without your approval.

---

## Optional visual enhancements

1. **Catalogue:** category chips with counts on wider screens instead of the dropdown. The dropdown stays on phones and uses the same filter state.
2. **Product page:** a "More in this category" row, built from existing catalogue data.
3. **Blog and Astawan:** hide the search/filter toolbar while a list has 3 or fewer articles. Astawan has 1.
4. **Homepage review form:** replace the ✍️ emoji in "Write a Review" with a drawn icon, like the rest of the site.
5. **Homepage headings:** keep centred section headings only for statement and CTA bands. Today five sections are centred and six are left-aligned.
6. **Gallery:** don't print the "OTHER" category label over photos.
7. **Product page language switch:** it duplicates the header language switch; the two are kept in sync. Remove it only if you want to.

---

## Content issues for the store owner (not changed by me)

These are CMS content, not design. Fix them in Pages CMS when convenient:

- **Product categories:** Boring Pipes and Water Hose Pipes are in **Other**, though **Plumbing** exists. Laal Ghoda engine oil is also in Other, because there is no Lubricants category.
- **Blog title:** "how to choose the right plumbing path" is all lower case.
- **Astawan typo:** the article contains "Champा", an English word with a Hindi vowel sign attached, which renders as a broken character.
- **Astawan topics:** they have no Hindi names (`name_hi`), so they stay English in Hindi mode.
- **Product descriptions:** two of them start with a heading that repeats the product name. H3 handles this in presentation, so no content change is needed.

---

## Proposed implementation, in small commits

| # | Commit | Findings |
|---|---|---|
| 1 | Search snippets and product description formatting | C1, H3, M8 |
| 2 | Bilingual fixes: pop-up, review journey, placeholders, breadcrumbs | C2, H1, M2 |
| 3 | Catalogue and product enquiry flow | H4, H6, H7, M1, M4 |
| 4 | Astawan topics and reviews states | H5, M6 |
| 5 | Accessibility: brand strip, contact links | H2, M3 |
| 6 | Consistency: product rows, mobile buttons, tokens and breakpoints (page CSS only) | M5, M9, M7 |
| 7 | Only if you approve: pop-up behaviour, search panel width, homepage length, optional items | H8, M10, M11, optional |

After each commit, I'll:

- rebuild;
- run all tests;
- run the screenshot sweep in English and Hindi, desktop and mobile;
- run axe;
- check reduced motion.

CMS field names, IDs, `data-` attributes, translations, form integrations, Supabase, Turnstile, the Cloudflare Worker, URLs and structured data stay unchanged.

## Decisions needed

1. **Pop-up (H8):** bottom sheet on phones, scroll/time trigger, not on the Reviews page, or a combination?
2. **Brand strip (H2):** static logo row (recommended), or keep the marquee with pause controls?
3. **Header search panel (M10):** OK to widen the results panel? The header bar itself stays the same.
4. **Homepage length (M11)** and **optional items:** which, if any?

---

## Implementation status

Commits 1–6 were approved and are on branch `claude/inspiring-brahmagupta-u4jo30`. Commit 7 waits for the decisions above.

| Commit | What it does | Findings |
|---|---|---|
| `5ec5675` | Search results show plain text (no Markdown); product description headings share one style; a leading heading becomes a tagline | C1, H3, M8 |
| `4fa9866` | Pop-up, review messages, rating and filter labels, search placeholders and product breadcrumbs follow the language switch | C2, H1, M2 |
| `d71e2bc` | WhatsApp price button above the description (repeated after long ones); one catalogue heading; result count beside the controls; empty search offers WhatsApp and "Show all"; consistent wording; homepage cards open the product page | H4, H6, H7, M1, M4 |
| `615ac5d` | Astawan topics show article counts; empty topics are muted, not links; review placeholders while loading; "No reviews yet" state with a link to the form; phone review cards fit their text | H5, M6 |
| `3d4ed16` | Brand strip pauses on hover and has a Pause / Play button; contact phone and email look like links | H2, M3 |
| `c80bcbb` | Each homepage product row ends with a "See all products" card | M5 |
| `4274c3e` | Below 540px every group of page actions stacks at full width | M9 |
| `286cf48` | Remaining page greys moved onto the `--k-*` tokens | M7 |
| `72c59f8` | Page layouts change only at 540, 860 and 1100px (one documented exception: the catalogue grid at 700px) | M7 |

**Decision taken without waiting (H2):** the marquee was kept and given pause controls, the option that removes nothing. Switching to a static logo row is still a small change if you prefer it.

**Not started (commit 7, needs your decision):** H8 pop-up behaviour, M10 header search panel, M11 homepage length, optional items 1–7.

**Owner content issues** (fixed on request, in the content files Pages CMS edits):

| Commit | Fix |
|---|---|
| `774770a` | Boring Pipes and Water Hose Pipes moved to Plumbing; new Lubricants category for the engine oil. "Other" is now empty and hidden from the catalogue filter. |
| `ae4bce6` | Blog title in title case ("How to Choose the Right Plumbing Path"), URL unchanged; "Champा" corrected to "Champa" in the Astawan report. |
| `a3418eb` | Hindi names and descriptions for all ten Astawan topics. |

The product-description headings (last item in that list) needed no content change: H3 handles them.

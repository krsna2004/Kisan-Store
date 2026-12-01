# Business and SEO settings

The store's details are kept in two files, edited in Pages CMS under **Settings**:

| CMS entry | File | Holds |
|---|---|---|
| Business Information | `content/settings/business.json` | Name, other names, business type, description, phone, WhatsApp, email, address (English and Hindi), Google Maps link, optional coordinates, opening hours (times and texts), areas served, social links, logo, store photo |
| SEO Defaults | `content/settings/seo.json` | Website address (read-only), title separator, social card style, default sharing image |

After a save, the build (about 1–2 minutes) updates every place that shows these details.

## Where the settings appear

| Place | How |
|---|---|
| Header menu (Call, WhatsApp, hours) and footer (description, social links, address, hours, phone, copyright) on every page | `scripts/site-layout.mjs` |
| Contact details inside pages (homepage, contact, Astawan, privacy, Trade Partners, catalogue cards) | Elements marked `data-kisan-href` / `data-kisan-text`, filled by `scripts/apply-settings.mjs` |
| Homepage structured data for Google (HardwareStore + WebSite) | Between `<!-- kisan:structured-data -->` markers in `index.html` |
| `og:site_name`, `twitter:card` | All hand-written pages; product and Astawan pages |
| Product pages: WhatsApp enquiry links, default title suffix, seller in structured data | `scripts/build-product-pages.mjs` |
| Astawan articles: publisher in structured data | `scripts/build-astawan-pages.mjs` |
| WhatsApp number and phone in scripts (catalogue, homepage, Trade Partners form, contact and enquiry error messages) | Lines marked `kisan:whatsapp-number` / `kisan:phone-display` |

### What is not automatic

Sentences that mention the address or hours in their wording are page text, for example:

- the homepage and page meta descriptions;
- the homepage hero text;
- "We are located on …";
- Trade Partners copy.

They are not rewritten automatically. If a phone number, email, Google Maps link or PIN code in page text stops matching the settings, the build log and job summary show a warning naming the file, for example:

```
WARNING: index.html contains the PIN code "321201", which is not the PIN code in Business Information (321999). Update the page text by hand.
```

## Display formats

One format per detail, used on every page:

| Detail | Shown as | Stored as |
|---|---|---|
| Phone | +91 96675 40112 | `+919667540112` |
| WhatsApp | wa.me/919667540112 (pre-filled messages are kept) | `919667540112` (empty = phone) |
| Full address | RJ SH 44, Kumher–Nadbai Road, Astawan, Kumher, Bharatpur, Rajasthan 321201 | street, village, tehsil, district, state, PIN (English + Hindi) |
| Hours (short / full / times only) | Open daily · 7 AM–7 PM / Every day, 7:00 AM–7:00 PM / 7:00 AM–7:00 PM | three English + Hindi texts, plus opening and closing times for Google |

When hours change, update the **times** (used by Google) **and the three texts**.

## Safety checks

- **Wrong formats are caught early.** Phone, WhatsApp, PIN and times have format checks in the CMS form. The build checks them again, and if one is wrong it stops with a plain message. The live site keeps its previous version.
- **A CMS save cannot drop data.** `tests/cms-config-check.mjs` verifies that every key in the settings files has a CMS field. Pages CMS removes keys that have no field when it saves.
- **Nothing was invented.** `tests/settings-test.mjs` checks that every seeded value existed word for word in the repository before Phase 2. It also changes every detail in a throwaway copy, rebuilds, and checks that the old values are gone everywhere they are managed.

## Migration record (Phase 2)

The values were copied from:
- the homepage structured data (name, type, description, phone, email, address, map link, hours, areas served, social links, logo, image);
- the WebSite structured data (alternate names);
- the page text (Hindi address parts and the hours texts).

No business value changed. The visible differences are normalisations to one format per detail:

- The phone is shown as "+91 96675 40112" everywhere. Before, some places showed "96675 40112" or "+91 9667540112".
- The contact page shows the full address with RJ SH 44 and the PIN code. Before, it showed "Astawan, Kumher–Nadbai Road, Kumher, Bharatpur, Rajasthan".
- The homepage location panel's Hindi full-hours text matches the contact page ("हर दिन, सुबह 7 बजे से शाम 7 बजे तक").
- The homepage "Easy-to-find location" line reads "RJ SH 44, Kumher–Nadbai Road" instead of "RJ SH 44 · Kumher–Nadbai Road".
- `og:site_name` is "The Kisan Store" on every page. Twitter cards were added where a page has a sharing image.
- Products without their own SEO title use "| The Kisan Store" instead of "| Kisan Hardware & Sanitary Store".
- Structured data changes:
  - the street address no longer starts with "On";
  - the store lists both alternate names;
  - the store and website are linked by `@id`.

## Rollback

1. In GitHub, revert the Phase 2 commits on the branch: `ceb4e3f` (settings files) to the latest Phase 2 commit.
2. The pages return to their hardcoded versions. Old `content/settings/*.json` files are not used by anything after the revert.

The website keeps working at every step, because the pages always contain the last values the build wrote.

# Product discovery in ChatGPT

The Kisan Store does not keep fixed prices for most products: prices depend on
quantity, location, supplier and market rates. This folder documents how the
store's products are made discoverable in ChatGPT **without** inventing prices,
brands or stock information.

Official sources (checked 17 December 2026):

- Product feed schema: <https://developers.openai.com/commerce/specs/file-upload/products>
- Submitting feeds (Business Hub): <https://developers.openai.com/commerce/guides/submit-product-feeds>
- Merchant programme and FAQ: <https://chatgpt.com/merchants/>
- OpenAI crawlers (OAI-SearchBot): <https://developers.openai.com/api/docs/bots>

## Architecture

```
Pages CMS (content/products/*.json, categories, brands)
  -> content/products.json            published products only (scripts/build-products-json.mjs)
  -> scripts/lib/product-data.mjs     shared rules: price, stock status, image and page URLs
  -> adapters, one per channel:
       product pages + JSON-LD         scripts/build-product-pages.mjs     (channel 1, active)
       sitemap.xml, robots.txt, llms.txt  scripts/build-sitemap.mjs, build-llms.mjs
       OpenAI feed                     scripts/integrations/openai-product-feed.mjs
                                       -> scripts/build-chatgpt-feed.mjs  (channel 2, enabled for India)
```

`content/products.json` is the only product database. A new channel gets its
own adapter in `scripts/integrations/`; channel rules never go into the
catalogue generators.

## Channel 1 — ChatGPT search crawling the website (officially supported, active, no price needed)

OpenAI's merchant FAQ: *"Do I need a product feed if ChatGPT already crawls my
site? No, but feeds give you greater control over how your products appear."*
OpenAI's crawler page: `OAI-SearchBot` "is used to surface websites in search
results in ChatGPT's search features", and site owners should allow it in
`robots.txt`.

This channel has no price, brand or market requirement. What the build does for it:

- `robots.txt` allows every crawler (`User-agent: *`), which includes `OAI-SearchBot`.
- `sitemap.xml` lists every published product page (with its photo); drafts are never listed.
- Every product page has a canonical URL, server-rendered English and Hindi text
  (readable without JavaScript), and Schema.org `Product` data: name, description,
  category, absolute HTTPS image, brand and SKU when they exist, specifications.
- An `Offer` is published **only** when a real price is entered. Without a price
  there is no `Offer`, no price and no availability claim.
- `llms.txt` lists every published product with its URL.

What this channel does **not** guarantee: being crawled makes products eligible
to appear in ChatGPT answers; OpenAI decides what is shown. ChatGPT's shopping
result cards are currently live for users in the U.S. only ("Shopping is
currently live for ChatGPT users in the U.S."), so in India products appear as
ordinary search results and citations, not as shopping cards.

Google note: without an `Offer`, a product page is **not** eligible for Google's
product rich results (Google requires `offers`, `review` or `aggregateRating`).
The markup is still valid Schema.org and the page is still indexed normally.
Google has no price-on-request value, so no `Offer` is invented.

## Channel 2 — OpenAI product feed upload (officially supported, enabled for India)

Files: `feeds/chatgpt-products.csv` (the feed) and `feeds/chatgpt-products-report.json`
(why each product is in or out). Both are rebuilt on every build and change only
when the catalogue changes.

### What the official schema requires

| Field | Required? | Our rule |
|---|---|---|
| `price` | **Required**: "a positive regular price", `amount CURRENCY` | Real CMS price only, e.g. `1250.00 INR`. Empty, 0 or invalid = no price -> product left out of this feed only. |
| `brand` | **Required**: "Use a real brand … not placeholders" | CMS brand only. No brand -> left out of this feed only. |
| `image_url` | **Required** | Absolute HTTPS URL of an existing photo. |
| `description` | **Required**, plain text | English description as plain text. |
| `availability` | **Required**; `unknown` is an explicit allowed value | From the optional **Stock Status** field; empty, "On request" or "Unknown" -> `unknown`. |
| `item_id` | **Required**, stable | The product's URL slug (adding a SKU later does not change it). |
| `target_countries`, `store_country` | **Required** | `["IN"]`, `IN` — the real store country, never changed. |

**Variable pricing is not supported by this schema.** There is no
price-on-request value. Products without a confirmed price cannot be valid feed
rows, so they are left out of this channel only and stay discoverable through
channel 1. No price is ever invented.

### Market: India

The published schema documents US/CA/MX only. The merchant confirmed India/INR
in OpenAI Business Hub, so the feed is enabled for India:
`CONFIRMED_STORE_COUNTRIES = ["IN"]` in `scripts/integrations/openai-product-feed.mjs`.
Only products with a real price, brand, photo and English description are exported.
To pause the feed in code, set the list to `[]`; to pause it in Business Hub, pause the feed there.

### Product readiness

See `chatgpt-products-report.json` → `products[].reasons`. At the time of writing
all 9 published products lack a price, and 4 also lack a brand, so none would be
exported even with India enabled. Entering a real price (and brand) in Pages CMS
makes a product ready on the next build; nothing else needs to change.

## Stock information

- **Show as Available** (`available`) is unchanged: it controls the website's
  "Available / Currently unavailable" badge and homepage carousels. It is a
  display setting and is never sent to Google or OpenAI as stock.
- **Stock Status** (`stock_status`, optional): In stock, Out of stock, Pre-order,
  On request, Unknown. Used for the `Offer` (when there is a price) and the feed.
  Empty means unknown. Existing products need no change.
- **Publication Status → Draft** hides a product everywhere (page, sitemap,
  search, llms.txt, feed).

## Connecting to ChatGPT Business Hub (when OpenAI enables India)

1. Open <https://chatgpt.com/business-hub/> and claim the business
   (<https://openai.com/business/businesses-in-chatgpt/>) with the real details:
   The Kisan Store, India.
2. In **Products**, complete identity verification (required before uploading).
3. Choose countries and currencies: India / INR (done for this store).
4. The code gate is already set to `["IN"]`. Products with a real price,
   brand, photo and description appear in the CSV after the build.
5. Choose **hosted URL** delivery: `https://thekisanstore.in/feeds/chatgpt-products.csv`
   (rebuilt automatically after every Pages CMS save and daily).
6. Review the upload result in Business Hub and fix any reported errors in Pages CMS.

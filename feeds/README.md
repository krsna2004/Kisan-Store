# ChatGPT product feed

The feed is generated automatically from the Pages CMS product catalogue during the normal website build.

- CSV: `feeds/chatgpt-products.csv`
- Build report: `feeds/chatgpt-products-report.json`
- Public URL after deployment: `https://thekisanstore.in/feeds/chatgpt-products.csv`

## Important market limitation

The Kisan Store is based in India. OpenAI's published standard product-feed upload specification currently documents US, Canada, and Mexico and says additional markets require confirmation from OpenAI. The generator correctly uses the store's actual country (`IN`) rather than misrepresenting the store as US-based. **Do not submit this feed until OpenAI confirms that India is enabled for The Kisan Store.**

## Product data requirements

The discovery feed requires a stable item ID, title, factual description, product URL, brand, seller name, public image URL, availability, price, target countries, and store country. The generator uses the SKU when present and otherwise the CMS product slug as the stable ID.

Products with missing/invalid required values are excluded and listed in `chatgpt-products-report.json`. In particular, the CMS price field is optional, but OpenAI's feed schema requires a positive price. Do not enter estimated prices merely to make a product eligible.

When adding products in Pages CMS, fill in the brand, product image, description, and actual price if you want the product included in the feed. Draft products are already excluded upstream by the existing catalogue generator.

## Current catalogue readiness

The inspected CMS catalogue currently contains 9 published products. None has a numeric price, and 4 have no brand. Since price and brand are required by the discovery schema, these records are excluded until the real values are entered in Pages CMS. The generator never invents prices or brands.

The CMS `available` field is a display/visibility toggle ("Show as Available"), not verified live inventory. The feed therefore uses the schema's explicit `unknown` availability value until the CMS has a separate stock-status field.

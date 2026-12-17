// Writes the OpenAI ChatGPT product feed and its report from the published
// catalogue. The mapping rules live in scripts/integrations/openai-product-feed.mjs.
//
//   Pages CMS -> content/products/*.json -> content/products.json (published only)
//     -> adapter -> feeds/chatgpt-products.csv + feeds/chatgpt-products-report.json
//
// The output is deterministic (no timestamps): a build with unchanged content
// changes nothing, so the workflow commits nothing and the daily rebuild stays quiet.
//
// While OpenAI has not confirmed the store's market (India), the CSV holds only
// the header row and the report lists, product by product, what is ready and
// what is missing. Products are never given invented prices, brands or stock.
//
// The primary ChatGPT discovery channel for this store is the website itself
// (OAI-SearchBot crawling the product pages, sitemap and structured data); see
// feeds/README.md.
import fs from "node:fs";
import path from "node:path";
import { loadSettings } from "./lib/settings.mjs";
import { readProducts } from "./lib/content.mjs";
import { buildOpenAiFeed, toCsv, SPEC_URL } from "./integrations/openai-product-feed.mjs";

const SOURCE = "content/products.json";
export const CSV_FILE = "feeds/chatgpt-products.csv";
export const REPORT_FILE = "feeds/chatgpt-products-report.json";

export function buildChatGptFeed() {
  const settings = loadSettings();
  const products = readProducts(SOURCE);
  const feed = buildOpenAiFeed(products, settings);

  const count = status => feed.products.filter(p => p.status === status).length;
  const report = {
    integration: "OpenAI ChatGPT product feed (file upload, Stable schema)",
    spec: SPEC_URL,
    source: SOURCE,
    feed_file: CSV_FILE,
    store_name: settings.name,
    store_country: feed.country,
    currency: feed.currency,
    feed_enabled: feed.enabled,
    market_note: feed.marketStatus,
    totals: {
      published_products: products.length,
      exported: count("exported"),
      ready_but_market_not_enabled: count("ready (market not enabled)"),
      excluded_missing_required_data: count("excluded")
    },
    rules: [
      "Price is optional in Pages CMS. OpenAI's feed requires a positive price, so a product without one is left out of this feed only; its page stays on the website for ChatGPT search and Google.",
      "A price of 0 or an invalid price is treated as 'price on request', never as free.",
      "Brand is required by OpenAI and is never invented. Products without a brand are left out of this feed only.",
      "Availability comes only from the optional 'Stock Status' field. 'Show as Available' is a website display setting and is not read as inventory. Without a Stock Status the feed says 'unknown'.",
      "Adding a real price, brand or photo in Pages CMS updates this feed on the next build."
    ],
    products: feed.products
  };

  fs.mkdirSync(path.dirname(CSV_FILE), { recursive: true });
  fs.writeFileSync(CSV_FILE, toCsv(feed.rows), "utf8");
  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2) + "\n", "utf8");

  console.log(`ChatGPT product feed: ${report.totals.exported} exported, ${report.totals.ready_but_market_not_enabled} ready but market not enabled, ${report.totals.excluded_missing_required_data} missing required feed data (from ${products.length} published products).`);
  if (!feed.enabled) console.log(`  ${feed.marketStatus}`);
  return report;
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  try {
    buildChatGptFeed();
  } catch (error) {
    console.error("ChatGPT product feed generation failed:", error.message);
    process.exitCode = 1;
  }
}

// Generates an OpenAI ChatGPT product discovery feed from the canonical CMS catalogue.
//
// Source of truth: content/products.json (generated from Pages CMS).
// Output: feeds/chatgpt-products.csv and feeds/chatgpt-products-report.json.
//
// IMPORTANT:
// - OpenAI's published standard file-upload spec currently documents US/CA/MX,
//   not India. This generator preserves the real store country (IN); do not
//   submit the feed until OpenAI confirms India is enabled for this merchant.
// - OpenAI requires a real price and brand. Products missing required values
//   are excluded rather than assigned invented placeholders.
import fs from "node:fs";
import path from "node:path";
import { loadSettings } from "./lib/settings.mjs";

const ROOT = process.cwd();
const SOURCE = path.join(ROOT, "content", "products.json");
const OUTPUT_DIR = path.join(ROOT, "feeds");
const CSV_FILE = path.join(OUTPUT_DIR, "chatgpt-products.csv");
const REPORT_FILE = path.join(OUTPUT_DIR, "chatgpt-products-report.json");

const CURRENCY_BY_COUNTRY = {
  IN: "INR", US: "USD", CA: "CAD", MX: "MXN"
};

const HEADERS = [
  "item_id",
  "title",
  "description",
  "url",
  "brand",
  "seller_name",
  "image_url",
  "availability",
  "price",
  "target_countries",
  "store_country",
  "is_eligible_search",
  "seller_url",
  "product_category"
];

function plainText(value = "") {
  return String(value)
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function csvCell(value) {
  const text = value === undefined || value === null ? "" : String(value);
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function absoluteUrl(siteUrl, value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    return new URL(raw, siteUrl + "/").href;
  } catch {
    return "";
  }
}

function getPrice(product, currency) {
  if (product.price === undefined || product.price === null || product.price === "") return "";
  const amount = Number(product.price);
  if (!Number.isFinite(amount) || amount <= 0) return "";
  return amount.toFixed(2) + " " + currency;
}

export function buildChatGptFeed() {
  if (!fs.existsSync(SOURCE)) {
    throw new Error("Missing content/products.json. Run the product catalogue generator first.");
  }

  const settings = loadSettings();
  const products = JSON.parse(fs.readFileSync(SOURCE, "utf8"));
  if (!Array.isArray(products)) throw new Error("content/products.json must contain an array.");

  const country = String(settings.country || "IN").trim().toUpperCase();
  const currency = CURRENCY_BY_COUNTRY[country];
  if (!currency) throw new Error(`No currency mapping configured for store country "${country}".`);

  // Resolve market eligibility before iterating products. The per-product
  // validation below uses this flag, so it must be initialized first.
  const marketSupportedByPublishedStandardSpec = country === "US";

  const rows = [];
  const skipped = [];
  const usedIds = new Set();

  for (const product of products) {
    const slug = String(product.slug || "").trim();
    const name = String(product.name || "").trim();
    const id = String(product.sku || slug).trim();
    const brand = String(product.brand || "").trim();
    const description = plainText(product.description || "");
    const productUrl = slug ? absoluteUrl(settings.siteUrl, `products/${encodeURIComponent(slug)}/`) : "";
    const imageUrl = absoluteUrl(settings.siteUrl, product.image);
    const price = getPrice(product, currency);

    const missing = [];
    if (!marketSupportedByPublishedStandardSpec) missing.push("store market " + country + " is not enabled by the published standard upload flow");
    if (!id) missing.push("stable item ID (SKU or slug)");
    if (!name) missing.push("product name");
    if (!description) missing.push("description");
    if (!productUrl) missing.push("valid product URL");
    if (!brand) missing.push("brand");
    if (!imageUrl) missing.push("public product image URL");
    if (!price) missing.push("positive price");
    if (usedIds.has(id)) missing.push("unique item ID");

    if (missing.length) {
      skipped.push({ slug: slug || null, name: name || null, reasons: missing });
      continue;
    }

    usedIds.add(id);
    rows.push({
      item_id: id,
      title: name.slice(0, 150),
      description: description.slice(0, 5000),
      url: productUrl,
      brand,
      seller_name: settings.name,
      image_url: imageUrl,
      // CMS "available" means "Show as Available", not verified live inventory.
// Do not infer stock from a display toggle.
      availability: "unknown",
      price,
      target_countries: JSON.stringify([country]),
      store_country: country,
      is_eligible_search: "true",
      seller_url: settings.siteUrl,
      product_category: String(product.category || "")
    });
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const csv = [
    HEADERS.join(","),
    ...rows.map(row => HEADERS.map(key => csvCell(row[key])).join(","))
  ].join("\n") + "\n";
  fs.writeFileSync(CSV_FILE, "\uFEFF" + csv, "utf8");

  const report = {
    generated_at: new Date().toISOString(),
    source: "content/products.json",
    feed_file: "feeds/chatgpt-products.csv",
    store_name: settings.name,
    store_country: country,
    currency,
    market_status: marketSupportedByPublishedStandardSpec
      ? "US standard upload market; merchant eligibility still requires confirmation"
      : "blocked: this store country is not the US standard upload market; confirm market enablement with OpenAI before submission",
    feed_status: marketSupportedByPublishedStandardSpec && rows.length ? "draft-generated; validate and complete merchant onboarding before submission" : "not submission-ready",
    total_source_products: products.length,
    included_products: rows.length,
    availability_source_note: 'CMS "available" is a display toggle, not verified inventory; feed availability is therefore "unknown" until a dedicated stock field exists.',
    skipped_products: skipped.length,
    skipped
  };
  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2) + "\n", "utf8");

  console.log(`ChatGPT product feed: ${rows.length} included, ${skipped.length} skipped (from ${products.length} products).`);
  if (!marketSupportedByPublishedStandardSpec) {
    console.warn("ChatGPT feed blocked: " + country + " is not the US standard upload market. No products were exported. Confirm market enablement with OpenAI before submission.");
  }
  if (skipped.length) {
    console.warn("Products skipped because required feed data is missing or invalid:");
    for (const item of skipped) console.warn(`  ${item.slug || item.name || "Unnamed product"}: ${item.reasons.join(", ")}`);
  }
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

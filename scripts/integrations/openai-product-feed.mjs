// Adapter: published catalogue (content/products.json) -> OpenAI ChatGPT product
// feed rows (file upload, "Stable" schema).
//
// Pure function: no file writes. scripts/build-chatgpt-feed.mjs writes the files.
// Other discovery channels get their own adapter in this folder; none of their
// rules belong in the catalogue generators.
//
// Official schema (checked 2026-12-17):
//   https://developers.openai.com/commerce/specs/file-upload/products
//   - Nine required fields: item_id, title, description, url, brand, seller_name,
//     image_url, availability, price. Plus target_countries and store_country.
//   - price: "a positive regular price for discovery", written "amount CURRENCY".
//     There is no "price on request" value, so a product without a confirmed
//     price cannot be a valid row. It is left out of THIS channel only, with the
//     reason in the report, and stays discoverable through the website itself.
//   - brand: "Use a real brand ... not placeholders". Same treatment.
//   - availability: "unknown" is an allowed, explicit value and does not claim
//     the item is in stock.
//   - Geo tagging: "The standard OpenAI-format upload currently targets the US ...
//     Use additional markets only after OpenAI confirms the integration and its
//     allowed countries and currencies." India (IN/INR) is not documented.
import { confirmedPrice, stockStatus, brandName, plainText, productPageUrl, productImageUrl, imageFileExists } from "../lib/product-data.mjs";
import { productSlug } from "../lib/content.mjs";

export const SPEC_URL = "https://developers.openai.com/commerce/specs/file-upload/products";

/**
 * Store countries for which OpenAI has confirmed this feed's market.
 * India/INR was confirmed by the merchant in OpenAI Business Hub (the country and
 * currency step when adding the hosted feed). The published standard schema still
 * documents US/CA/MX only, so keep this list to markets the Business Hub account
 * actually offers. Never change the store country or currency to get around a gate.
 */
export const CONFIRMED_STORE_COUNTRIES = ["IN"];

export const CURRENCY_BY_COUNTRY = { IN: "INR", US: "USD", CA: "CAD", MX: "MXN" };

export const HEADERS = [
  "item_id", "title", "description", "url", "brand", "seller_name", "image_url",
  "availability", "price", "target_countries", "store_country",
  "is_eligible_search", "seller_url", "product_category"
];

// CMS Stock Status -> OpenAI availability. "On request" is not "backorder"
// (that would claim the item is orderable and delayed), so it maps to "unknown".
const AVAILABILITY = { in_stock: "in_stock", out_of_stock: "out_of_stock", pre_order: "pre_order", on_request: "unknown", unknown: "unknown" };

const TITLE_MAX = 150;
const DESCRIPTION_MAX = 5000;

/**
 * @param products  content/products.json (published products only)
 * @param settings  loadSettings() result: { name, siteUrl, country }
 * @param options   { root: repository folder for image checks, confirmedCountries }
 * @returns { enabled, country, currency, marketStatus, rows, products }
 *   rows      feed rows (only when the market is enabled)
 *   products  one entry per source product: { slug, name, item_id, status, reasons, notes }
 */
export function buildOpenAiFeed(products, settings, { root = ".", confirmedCountries = CONFIRMED_STORE_COUNTRIES } = {}) {
  const country = String(settings.country || "").trim().toUpperCase();
  const currency = CURRENCY_BY_COUNTRY[country];
  if (!currency) throw new Error(`No currency is configured for the store country "${country}" (Business Information › Country).`);
  const enabled = confirmedCountries.includes(country);
  const marketStatus = enabled
    ? `${country} is a market confirmed for this feed.`
    : `Disabled: OpenAI's published file-upload schema covers the US only and says other markets need OpenAI's confirmation. ${country}/${currency} has not been confirmed, so no rows are exported. The store country and currency are never changed to get around this.`;

  const rows = [];
  const entries = [];
  const ids = new Map();

  for (const product of products) {
    const name = String(product?.name || "").trim();
    const slug = name ? productSlug(product) : "";
    // The URL slug is the item ID: Pages CMS keeps it unique and says never to
    // change it after publishing. A SKU added later must not change the ID.
    const id = slug;
    const reasons = [];
    const notes = [];

    if (!name) reasons.push("no product name");
    if (!id) reasons.push("no URL slug, so no stable item ID");
    else if (ids.has(id)) reasons.push(`item ID "${id}" is already used by "${ids.get(id)}"`);

    const description = plainText(product?.description || "");
    if (!description) reasons.push("no English description (the feed requires a factual description)");

    const url = name ? productPageUrl(settings.siteUrl, product) : "";
    if (!url) reasons.push("no product page URL");

    const brand = brandName(product);
    if (!brand) reasons.push("no brand (required by OpenAI; choose the real brand in Pages CMS if it has one, never a placeholder)");

    const image = String(product?.image || "").trim();
    const imageUrl = productImageUrl(settings.siteUrl, image);
    if (!image) reasons.push("no product photo (required by OpenAI)");
    else if (!imageUrl || !imageFileExists(image, root)) reasons.push(`product photo "${image}" is not a public image file`);

    const price = confirmedPrice(product);
    if (price === null) reasons.push("no confirmed price (OpenAI's feed requires a positive price; price-on-request products are not accepted by this schema)");

    const stock = stockStatus(product);
    const availability = stock ? AVAILABILITY[stock.key] : "unknown";
    if (!stock) notes.push('Stock Status not set: availability is sent as "unknown"');
    else if (stock.key === "on_request") notes.push('Stock Status "On request": availability is sent as "unknown"');
    if (name.length > TITLE_MAX) notes.push(`title shortened to ${TITLE_MAX} characters`);
    if (description.length > DESCRIPTION_MAX) notes.push(`description shortened to ${DESCRIPTION_MAX} characters`);

    if (id && !ids.has(id)) ids.set(id, name);

    const ready = reasons.length === 0;
    entries.push({
      slug: slug || null,
      name: name || null,
      item_id: id || null,
      status: !ready ? "excluded" : enabled ? "exported" : "ready (market not enabled)",
      reasons,
      notes
    });
    if (!ready || !enabled) continue;

    rows.push({
      item_id: id,
      title: name.slice(0, TITLE_MAX),
      description: description.slice(0, DESCRIPTION_MAX),
      url,
      brand,
      seller_name: settings.name,
      image_url: imageUrl,
      availability,
      price: `${price.toFixed(2)} ${currency}`,
      target_countries: JSON.stringify([country]),
      store_country: country,
      is_eligible_search: "true",
      seller_url: `${settings.siteUrl}/`,
      product_category: String(product.category || "").trim()
    });
  }

  return { enabled, country, currency, marketStatus, rows, products: entries };
}

/** RFC 4180 CSV, UTF-8 without a byte-order mark (a BOM would corrupt the first header name). */
export function toCsv(rows, headers = HEADERS) {
  const cell = value => {
    const text = value === undefined || value === null ? "" : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers.join(","), ...rows.map(row => headers.map(h => cell(row[h])).join(","))].join("\n") + "\n";
}

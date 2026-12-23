// Shared helpers for reading Pages CMS content during the build.
//
// The rules here mirror what the generators already do, so every script
// agrees on which entries are published and which URL each one gets.
import fs from "node:fs";
import path from "node:path";

export const SITE_URL = "https://thekisanstore.in";
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Read a JSON file. A file that is empty or only whitespace returns `emptyValue`:
 * Pages CMS saves a 0-byte file when every item of a list file is removed.
 * Parse errors name the file so the build log points at the entry to fix.
 */
export function readJsonFile(file, { emptyValue } = {}) {
  if (!fs.existsSync(file)) throw new Error(`Required file not found: ${file}`);
  const raw = fs.readFileSync(file, "utf8");
  if (!raw.trim() && emptyValue !== undefined) return emptyValue;
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`${file} is not valid JSON (${error.message}). Open it in Pages CMS and save it again, or fix it in GitHub.`);
  }
}

/** Products from the CMS list file. An empty file means "no products". */
export function readProducts(file = "content/products.json") {
  const products = readJsonFile(file, { emptyValue: [] });
  if (!Array.isArray(products)) throw new Error(`${file} must contain a JSON array.`);
  return products;
}

export function slugify(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The product URL slug, exactly as build-product-pages.mjs derives it. */
export function productSlug(product) {
  const candidate = String(product?.slug || "").trim();
  return SLUG_PATTERN.test(candidate) ? candidate : slugify(product?.name);
}

/** Products that get a page: those with a non-empty name (same rule as the generators). */
export function namedProducts(products) {
  return products.filter(product => product && String(product.name || "").trim());
}

/**
 * Today's date at the store (India, UTC+5:30) as YYYY-MM-DD. Build servers run in
 * UTC, where the date changes 5½ hours later than at the store.
 */
export function storeToday(now = Date.now()) {
  return new Date(now + 330 * 60000).toISOString().slice(0, 10);
}

/**
 * Read a CMS collection folder of JSON files.
 * Sorting matches scripts/build-blog-index.mjs: newest date first, then title (descending).
 */
export function readCollection(directory, { requirePublished = true, excludeExpired = false, dateField = "date" } = {}) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory)
    .filter(file => file.endsWith(".json"))
    .map(file => ({ ...readJsonFile(path.join(directory, file)), sourceFile: file }))
    .filter(item => !requirePublished || item.status === "Published")
    .filter(item => {
      if (!excludeExpired || !item.expiry_date) return true;
      return item.expiry_date >= storeToday();
    })
    .sort((a, b) =>
      (b[dateField] || "").localeCompare(a[dateField] || "") ||
      (b.title || "").localeCompare(a.title || "")
    );
}

/** Published blog articles with a slug (each has a page at /blog/<slug>/). */
export function publishedBlogs() {
  return readCollection("content/blogs").filter(post => post.slug);
}

/** Astawan articles that get a generated page (same rule as build-astawan-pages.mjs). */
export function publishedAstawan() {
  return readCollection("content/astawan").filter(post => post.slug && post.title);
}

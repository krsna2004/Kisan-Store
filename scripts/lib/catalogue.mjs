// Product catalogue: products, categories and brands edited in Pages CMS.
//
//   content/products/<slug>.json    one file per product (CMS "Products")
//   content/categories/<slug>.json  CMS "Product Categories"
//   content/brands/<slug>.json      CMS "Brands"
//
// Products refer to a category and a brand by slug. resolveCatalogue() turns
// them back into names and produces exactly the shape of content/products.json
// that the website has always read (home.js, products-catalog.js, search and
// the product page generator), so nothing on the site needs to change.
import fs from "node:fs";
import path from "node:path";
import { readJsonFile, SLUG_PATTERN, slugify } from "./content.mjs";

export const PRODUCTS_DIR = "content/products";
export const CATEGORIES_DIR = "content/categories";
export const BRANDS_DIR = "content/brands";

// Key order of content/products.json, as it has always been written.
const PRODUCT_KEY_ORDER = [
  "name", "category", "available", "image", "description", "name_hi", "category_hi",
  "description_hi", "slug", "seo_title", "meta_description", "search_keywords", "image_alt",
  "brand", "sku", "price", "stock_status", "specifications"
];
// Kept only in the CMS files, never written to content/products.json.
const INTERNAL_KEYS = new Set(["sort_order", "status"]);

const isBlank = value => value === undefined || value === null || (typeof value === "string" && value.trim() === "");

/**
 * True once the catalogue has been migrated to Pages CMS collections.
 * Git does not keep empty folders, so deleting every product must not look like
 * "not migrated" (that would bring back the old content/products.json): any of
 * the three folders counts, and each keeps a .gitkeep file.
 */
export function catalogueExists() {
  return [PRODUCTS_DIR, CATEGORIES_DIR, BRANDS_DIR].some(dir => fs.existsSync(dir) && fs.statSync(dir).isDirectory());
}

function readFolder(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(file => file.endsWith(".json"))
    .sort()
    .map(file => ({ ...readJsonFile(path.join(dir, file)), _file: path.join(dir, file) }));
}

export const readCategories = () => readFolder(CATEGORIES_DIR);
export const readBrands = () => readFolder(BRANDS_DIR);
export const readProductEntries = () => readFolder(PRODUCTS_DIR);

export const isPublished = product => String(product.status || "Published") !== "Draft";

/**
 * Resolve the catalogue. Returns { products, problems }:
 *   products - published products in display order, in content/products.json shape
 *   problems - plain-language errors (missing category/brand, duplicate or invalid slugs)
 */
export function resolveCatalogue() {
  const problems = [];
  const categories = readCategories();
  const brands = readBrands();
  const entries = readProductEntries();

  const index = (list, kind) => {
    const map = new Map();
    for (const item of list) {
      const slug = String(item.slug || "").trim();
      const label = `${kind} "${String(item.name || item._file).trim()}"`;
      if (!String(item.name || "").trim()) problems.push(`${kind} file ${item._file} has no name.`);
      if (!SLUG_PATTERN.test(slug)) problems.push(`${label} has an invalid URL slug "${item.slug || ""}". Use lowercase letters, numbers and hyphens.`);
      else if (map.has(slug)) problems.push(`${label} has the same slug "${slug}" as ${kind.toLowerCase()} "${map.get(slug).name}".`);
      else map.set(slug, item);
    }
    return map;
  };
  const categoryBySlug = index(categories, "Category");
  const brandBySlug = index(brands, "Brand");

  const seenSlugs = new Map();
  const products = [];
  for (const entry of entries) {
    const name = String(entry.name || "").trim();
    const label = `Product "${name || entry._file}"`;
    if (!name) { problems.push(`Product file ${entry._file} has no name.`); continue; }
    const slug = String(entry.slug || "").trim();
    if (!SLUG_PATTERN.test(slug)) problems.push(`${label} has an invalid URL slug "${entry.slug || ""}".`);
    else if (seenSlugs.has(slug)) problems.push(`${label} has the same URL (/products/${slug}/) as product "${seenSlugs.get(slug)}".`);
    else seenSlugs.set(slug, name);

    const category = isBlank(entry.category) ? null : categoryBySlug.get(String(entry.category).trim());
    if (!isBlank(entry.category) && !category) problems.push(`${label} uses the category "${entry.category}", which does not exist. Choose another category for the product, or add the category again.`);
    const brand = isBlank(entry.brand) ? null : brandBySlug.get(String(entry.brand).trim());
    if (!isBlank(entry.brand) && !brand) problems.push(`${label} uses the brand "${entry.brand}", which does not exist. Choose another brand for the product, or add the brand again.`);

    if (!isPublished(entry)) continue;

    const resolved = {};
    for (const [key, value] of Object.entries(entry)) {
      if (key === "_file" || INTERNAL_KEYS.has(key) || isBlank(value)) continue;
      if (Array.isArray(value) && !value.length) continue;
      resolved[key] = value;
    }
    delete resolved.category;
    delete resolved.brand;
    if (category) {
      resolved.category = String(category.name).trim();
      if (!isBlank(category.name_hi)) resolved.category_hi = String(category.name_hi).trim();
    }
    if (brand) {
      resolved.brand = String(brand.name).trim();
      if (!isBlank(brand.name_hi)) resolved.brand_hi = String(brand.name_hi).trim();
    }
    if (Array.isArray(resolved.specifications)) {
      resolved.specifications = resolved.specifications
        .filter(row => row && !isBlank(row.label) && !isBlank(row.value))
        .map(row => Object.fromEntries(Object.entries(row).filter(([, v]) => !isBlank(v)).map(([k, v]) => [k, String(v).trim()])));
      if (!resolved.specifications.length) delete resolved.specifications;
    }
    products.push({ order: Number.isFinite(Number(entry.sort_order)) && !isBlank(entry.sort_order) ? Number(entry.sort_order) : Infinity, file: entry._file, product: orderKeys(resolved) });
  }

  products.sort((a, b) => a.order - b.order || a.product.name.localeCompare(b.product.name) || a.file.localeCompare(b.file));
  return { products: products.map(p => p.product), problems, categories, brands, entries };
}

function orderKeys(product) {
  const out = {};
  for (const key of PRODUCT_KEY_ORDER) if (key in product) out[key] = product[key];
  for (const key of Object.keys(product)) if (!(key in out)) out[key] = product[key];
  return out;
}

/** content/brands.json for the homepage carousel: brands with a logo, in logo filename order. */
export function carouselBrands(brands = readBrands()) {
  return brands
    .filter(b => !isBlank(b.logo) && b.show_in_carousel !== false && !isBlank(b.name))
    .map(b => ({ name: String(b.name).trim(), image: path.basename(String(b.logo).trim()) }))
    .sort((a, b) => a.image.localeCompare(b.image));
}

export { slugify };

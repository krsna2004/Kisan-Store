// Product facts shared by every output that describes a product to machines:
// the product pages' structured data (scripts/build-product-pages.mjs) and the
// discovery adapters (scripts/integrations/).
//
// One rule each, so the page, the structured data and every feed agree:
//
//   price        Only a positive, finite number entered in Pages CMS is a price.
//                Empty, 0, negative or non-numeric means "no confirmed price"
//                (price on request), never "free". Nothing is ever made up.
//   stock status Only the optional "Stock Status" CMS field says anything about
//                stock. The "Show as Available" toggle (available) is a display
//                setting for the website badge and is never read as inventory.
//   brand        The brand name from the CMS, or nothing. Never guessed.
//   image / URL  Absolute HTTPS URLs on the store's own domain (or the CMS value
//                when it is already an absolute URL), percent-encoded.
import fs from "node:fs";
import { productSlug } from "./content.mjs";

/**
 * Stock Status values stored by Pages CMS (.pages.yml, products › stock_status),
 * with the matching schema.org availability. "On request" and "Unknown" have no
 * truthful schema.org value, so none is published for them.
 */
export const STOCK_STATUSES = {
  "In stock": { key: "in_stock", schema: "https://schema.org/InStock" },
  "Out of stock": { key: "out_of_stock", schema: "https://schema.org/OutOfStock" },
  "Pre-order": { key: "pre_order", schema: "https://schema.org/PreOrder" },
  "On request": { key: "on_request", schema: null },
  "Unknown": { key: "unknown", schema: null }
};

const isBlank = value => value === undefined || value === null || (typeof value === "string" && value.trim() === "");

/** The confirmed price as a number, or null when there is none (never 0). */
export function confirmedPrice(product) {
  const raw = product?.price;
  if (isBlank(raw) || typeof raw === "boolean") return null;
  const amount = typeof raw === "number" ? raw : Number(String(raw).trim());
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/** Why a price field was not used, or "" when it is a confirmed price or empty. */
export function priceProblem(product) {
  const raw = product?.price;
  if (isBlank(raw)) return "";
  if (confirmedPrice(product) !== null) return "";
  return `price "${raw}" is not a positive number, so it is treated as "price on request"`;
}

/** { label, key, schema } for a valid Stock Status, else null (unknown or not set). */
export function stockStatus(product) {
  const raw = String(product?.stock_status ?? "").trim();
  if (!raw) return null;
  const match = Object.keys(STOCK_STATUSES).find(label => label.toLowerCase() === raw.toLowerCase());
  return match ? { label: match, ...STOCK_STATUSES[match] } : null;
}

/** True when stock_status holds a value Pages CMS would not offer. */
export function invalidStockStatus(product) {
  return !isBlank(product?.stock_status) && stockStatus(product) === null;
}

export const brandName = product => String(product?.brand ?? "").trim();
export const productSku = product => String(product?.sku ?? "").trim();

/** Markdown (from the CMS rich-text editor) to one line of plain text. */
export function plainText(markdown = "") {
  return String(markdown)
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

/** Canonical product page URL, exactly as build-product-pages.mjs writes it. */
export function productPageUrl(siteUrl, product) {
  const slug = productSlug(product);
  return slug ? `${siteUrl}/products/${slug}/` : "";
}

const isRemote = value => /^https?:\/\//i.test(value);

/** Site-relative path of a local image ("assets/x.jpg" or "/assets/x.jpg" -> "assets/x.jpg"). */
export const localImagePath = value => String(value || "").trim().replace(/^\.?\/+/, "");

/**
 * Absolute, percent-encoded HTTPS URL of the product photo, or "" when there is
 * no photo. A remote URL entered in the CMS is kept as entered (if valid).
 */
export function productImageUrl(siteUrl, image) {
  const raw = String(image || "").trim();
  if (!raw || /^data:/i.test(raw)) return "";
  if (isRemote(raw)) {
    try { return new URL(raw).href; } catch { return ""; }
  }
  if (raw.startsWith("//")) return "";
  const local = localImagePath(raw);
  return local ? `${siteUrl}/${local.split("/").map(part => encodeURIComponent(decodeSafe(part))).join("/")}` : "";
}

function decodeSafe(part) {
  try { return decodeURIComponent(part); } catch { return part; }
}

/** True when the photo is a local file that exists, or a remote URL. */
export function imageFileExists(image, root = ".") {
  const raw = String(image || "").trim();
  if (!raw) return false;
  if (isRemote(raw)) return true;
  const local = localImagePath(raw);
  return Boolean(local) && fs.existsSync(`${root}/${local}`);
}

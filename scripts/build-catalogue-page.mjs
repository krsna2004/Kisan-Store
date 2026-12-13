// Product catalogue (products.html, copied to /products/index.html): the first
// page of product cards, the result line and the page buttons are written into
// the HTML at build time, with exactly the markup products-catalog.js produces.
//
// Why: the cards used to appear only after JavaScript loaded the product list,
// which pushed the rest of the page down (layout shift 0.14 in Lighthouse, the
// only page above Google's 0.1 limit) and left the catalogue without product
// links for crawlers that do not run JavaScript. products-catalog.js still
// renders the cards again for search, filters, paging and the language switch.
import fs from "node:fs";
import { icon } from "./lib/icons.mjs";
import { readJsonFile } from "./lib/content.mjs";
import { loadSettings } from "./lib/settings.mjs";
import { fillRegion } from "./lib/article-page.mjs";
import { srcsetAttributes, SIZES } from "./lib/images.mjs";

const PAGE = "products.html";
const PAGE_SIZE = 12; // products-catalog.js PAGE_SIZE
const WHATSAPP_NUMBER = loadSettings().whatsapp.digits;
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const getSlug = product => {
  const slug = String(product.slug || "").trim();
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : String(product.name || "")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
};

/** English result line, same wording as renderProducts() in products-catalog.js. */
export function statusText(total) {
  if (!total) return "No products found";
  if (total <= PAGE_SIZE) return `${total} ${total === 1 ? "product" : "products"}`;
  return `Showing 1–${PAGE_SIZE} of ${total} products`;
}

/** English card, same markup as makeCard() in products-catalog.js. */
export function catalogueCard(product, imageAttributes = src => srcsetAttributes(src, SIZES.catalogue)) {
  const name = String(product.name).trim();
  const category = String(product.category || "Hardware").trim();
  const slug = getSlug(product);
  const available = product.available === true || product.available === "true";
  const rawImage = String(product.image || "").trim();
  const safeImage = rawImage && !/^(?:[a-z]+:|\/\/|\/)/i.test(rawImage) && !rawImage.split("/").includes("..");
  const image = safeImage
    ? `<img
          class="catalog-product-image"
          src="/${escapeHtml(rawImage.replace(/^\.\//, ""))}"${imageAttributes(rawImage)}
          alt="${escapeHtml(product.image_alt || name)}"
          width="600"
          height="600"
          loading="lazy"
          decoding="async"
          onerror="this.hidden=true">`
    : `<div class="product-symbol symbol-red" aria-hidden="true">▦</div>`;
  const message = encodeURIComponent(`Namaste, please share the price and details for ${name}.`);
  return `
      <article class="product-card catalog-product-card">
        <a class="catalog-image-wrap"
           href="/products/${escapeHtml(slug)}/"
           tabindex="-1"
           aria-hidden="true">
          ${image}
        </a>

        <div class="product-content">
          <p class="product-kicker">${escapeHtml(category)}</p>

          <h3>
            <a class="catalog-name-link"
               href="/products/${escapeHtml(slug)}/">
              ${escapeHtml(name)}
            </a>
          </h3>

          <span class="stock-pill ${available ? "in-stock" : "out-stock"}">
            ${available ? "Available" : "Currently unavailable"}
          </span>

          <a class="inline-link"
             target="_blank"
             rel="noopener noreferrer"
             href="https://wa.me/${WHATSAPP_NUMBER}?text=${message}">
            ${icon("whatsapp")}<span>Ask for price</span>
          </a>
        </div>
      </article>`;
}

export function buildCataloguePage({ imageAttributes } = {}) {
  const products = readJsonFile("content/products-index.json", { emptyValue: [] }).filter(p => p && p.name);
  const first = products.slice(0, PAGE_SIZE);
  const pages = Math.ceil(products.length / PAGE_SIZE);
  let html = fs.readFileSync(PAGE, "utf8");
  html = fillRegion(html, "catalogue-cards", first.map(p => catalogueCard(p, imageAttributes || undefined)).join(""));
  html = fillRegion(html, "catalogue-status", escapeHtml(statusText(products.length)));
  html = fillRegion(html, "catalogue-pagination", pages > 1
    ? `<nav id="catalog-pagination" class="catalog-pagination" aria-label="Product pages">
      <button type="button"
        data-page="0"
        disabled>
        ${icon("chevron-left")}<span>Previous</span>
      </button>

      <span class="catalog-page-number">
        Page
        1 of ${pages}
      </span>

      <button type="button"
        data-page="2"
        >
        <span>Next</span>${icon("chevron-right")}
      </button></nav>`
    : "");
  fs.writeFileSync(PAGE, html, "utf8");
  return { products: products.length, shown: first.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = buildCataloguePage();
  console.log(`Catalogue page: ${r.shown} of ${r.products} products pre-rendered.`);
}

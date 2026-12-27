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
import { fillRegion, bilingual, bilingualText } from "./lib/article-page.mjs";
import { srcsetAttributes, SIZES } from "./lib/images.mjs";
import { catalogueExists, resolveCatalogue, isPublished } from "./lib/catalogue.mjs";

const PAGE = "products.html";
const PAGE_SIZE = 12; // products-catalog.js PAGE_SIZE
const SETTINGS = loadSettings();
const SITE_URL = SETTINGS.siteUrl;
const WHATSAPP_NUMBER = SETTINGS.whatsapp.digits;
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const json = data => JSON.stringify(data).replace(/</g, "\\u003c");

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

/** Active product categories with at least one published product. */
export function activeProductCategories() {
  if (!catalogueExists()) return [];
  const { categories, entries } = resolveCatalogue();
  const used = new Set(entries.filter(isPublished).map(e => String(e.category || "").trim()).filter(Boolean));
  return categories
    .filter(c => c && String(c.slug || "").trim() && used.has(String(c.slug).trim()))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/** Crawlable category pill links, matching blog and schemes hubs. */
export function productCategoryLinksHtml(activeCategories, currentSlug = "") {
  if (!activeCategories.length) return "";
  const allCls = !currentSlug ? ' aria-current="page" class="blog-category-pill is-active"' : ' class="blog-category-pill"';
  const allLink = `<a href="/products.html"${allCls}>${bilingual("span", "All products", "सभी उत्पाद")}</a>`;
  const links = activeCategories.map(cat => {
    const active = cat.slug === currentSlug ? ' aria-current="page" class="blog-category-pill is-active"' : ' class="blog-category-pill"';
    return `<a href="/products/category/${encodeURIComponent(cat.slug)}/"${active}>${bilingualText("span", cat.name, cat.name_hi)}</a>`;
  }).join("");
  return allLink + links;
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

export function catalogueStructuredData(products) {
  const canonical = `${SITE_URL}/products.html`;
  const collection = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${canonical}#page`,
    url: canonical,
    name: `Products | ${SETTINGS.name}`,
    inLanguage: ["en", "hi"],
    isPartOf: { "@id": `${SITE_URL}/#website` },
    about: { "@id": `${SITE_URL}/#store` },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: products.length,
      itemListElement: products.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: String(p.name).trim(),
        url: `${SITE_URL}/products/${getSlug(p)}/`
      }))
    }
  };
  const crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Products", item: canonical }
    ]
  };
  return `<script type="application/ld+json">${json(collection)}</script><script type="application/ld+json">${json(crumbs)}</script>`;
}

export function buildCataloguePage({ imageAttributes } = {}) {
  const products = readJsonFile("content/products-index.json", { emptyValue: [] }).filter(p => p && p.name);
  const first = products.slice(0, PAGE_SIZE);
  const pages = Math.ceil(products.length / PAGE_SIZE);
  const activeCategories = activeProductCategories();
  let html = fs.readFileSync(PAGE, "utf8");
  if (html.includes("<!-- kisan:catalogue-categories -->")) {
    html = fillRegion(html, "catalogue-categories", productCategoryLinksHtml(activeCategories));
  }
  if (html.includes("<!-- kisan:list-structured-data -->")) {
    html = fillRegion(html, "list-structured-data", catalogueStructuredData(products));
  }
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

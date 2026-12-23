// Homepage: product and guide carousels and the announcement banner (Phase 6).
// Runs after content/products.json and content/blog-index.json are written.
//
// - Each product carousel gets data-categories (category names) and data-featured
//   (product slugs) from content/settings/homepage.json; home.js uses them.
// - The cards are pre-rendered with exactly the markup home.js produces, so the
//   homepage links to products and guides without JavaScript. home.js re-renders
//   them (language switch), so nothing changes visually.
// - Announcement banner: shown only when switched on in the CMS and a featured,
//   published Store Update has not expired. It carries data-expiry, and home.js
//   hides it after that date even before the next (daily) build.
import fs from "node:fs";
import { loadHomepage, carouselProducts, carouselGuides, announcementUpdate } from "./lib/homepage.mjs";
import { loadSettings } from "./lib/settings.mjs";
import { readJsonFile } from "./lib/content.mjs";
import { fillRegion } from "./lib/article-page.mjs";
import { srcsetAttributes, SIZES } from "./lib/images.mjs";
import { icon } from "./lib/icons.mjs";
import { loadTop, topBackground } from "./lib/homepage-top.mjs";

const PAGE = "index.html";
const home = loadHomepage();
if (!home) {
  console.log("Homepage settings not set up yet (content/settings/homepage.json); homepage left as it is.");
  process.exit(0);
}
const settings = loadSettings();
const WHATSAPP_URL = settings.whatsapp.url;
const escapeHtml = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeText = (v, n = 240) => String(v == null ? "" : v).trim().slice(0, n);
const safeImage = p => p && !/^(?:[a-z]+:|\/\/|\/)/i.test(p) && !p.split("/").includes("..");
// Cuts at a word, with "…" (same as home.js).
function shorten(value, maxLength) {
  const text = String(value == null ? "" : value).trim();
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength).replace(/\s+\S*$/, "").replace(/[\s,;:–-]+$/, "") + "…";
}
// Product descriptions are Markdown; cards show a plain excerpt (same as home.js).
function plainExcerpt(value, maxLength) {
  const lines = String(value == null ? "" : value).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const body = lines.filter(line => !/^#{1,6}\s/.test(line));
  const text = (body.length ? body : lines)
    .map(line => line.replace(/^#{1,6}\s+/, "").replace(/^(?:[-*+]|\d+[.)])\s+/, "").replace(/^>\s?/, ""))
    .join(" ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ");
  return shorten(text, maxLength);
}

// ------------------------------------------------------------------ products (same as home.js)
function productCard(product) {
  const name = safeText(product.name, 140);
  const category = safeText(product.category, 80);
  const description = plainExcerpt(product.description, 220);
  const rawImage = safeText(product.image, 300);
  const available = product.available === true || product.available === "true";
  const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(product.slug || "")) ? product.slug : "";
  const imageMarkup = safeImage(rawImage)
    ? '<img src="' + escapeHtml(rawImage) + '"' + srcsetAttributes(rawImage, SIZES.card) + ' alt="' + escapeHtml(name) + '" loading="lazy" onerror="this.hidden=true">'
    : '<div class="product-preview-placeholder" aria-hidden="true">' + icon("package") + '</div>';
  const message = encodeURIComponent("Namaste, please tell me about " + name + ".");
  return '<article class="product-preview-card">' +
    '<div class="product-preview-image">' + imageMarkup + '</div>' +
    '<div class="product-preview-copy">' +
    (category ? '<p class="card-kicker">' + escapeHtml(category) + '</p>' : '') +
    '<h4>' + (slug ? '<a class="product-preview-link" href="/products/' + escapeHtml(slug) + '/">' + escapeHtml(name) + '</a>' : escapeHtml(name)) + '</h4>' +
    (description ? '<p>' + escapeHtml(description) + '</p>' : '') +
    '<p class="product-availability' + (available ? '' : ' is-unavailable') + '">' + escapeHtml(available ? "Available" : "Currently unavailable") + '</p>' +
    '<a class="inline-link" href="' + WHATSAPP_URL + '?text=' + message + '" target="_blank" rel="noopener noreferrer">' +
    icon("whatsapp") + '<span>' + escapeHtml("Ask for price") + '</span></a>' +
    '</div></article>';
}


// The last card of each product row opens the catalogue, so a short row does
// not end in empty space (same markup as home.js).
const MORE_PRODUCTS_CARD = '<a class="product-preview-more" href="/products.html">' +
  '<span class="product-preview-more-icon" aria-hidden="true">' + icon("arrow-right") + '</span>' +
  '<strong data-en="See all products" data-hi="सभी उत्पाद देखें">See all products</strong>' +
  '<span data-en="Browse the full catalogue by category, or search it." data-hi="पूरा कैटलॉग श्रेणी के अनुसार देखें या खोजें।">Browse the full catalogue by category, or search it.</span>' +
  '</a>';

// ------------------------------------------------------------------ guides (same as home.js)
function guideCard(post) {
  const image = safeImage(safeText(post.image, 300))
    ? `<img src="${escapeHtml(safeText(post.image, 300))}"${srcsetAttributes(safeText(post.image, 300), SIZES.card)} alt="${escapeHtml(safeText(post.image_alt || post.title || "The Kisan Store buying guide", 180))}" loading="lazy">`
    : "";
  const url = typeof post.url === "string" && /^\/blog\/[a-z0-9-]+\/$/.test(post.url) ? post.url : "/blog/" + encodeURIComponent(safeText(post.slug, 180)) + "/";
  return `<article class="blog-preview-card">${image}<div class="blog-preview-copy">` +
    `<p class="card-kicker">${escapeHtml(safeText(post.category || "BUYING GUIDE", 60))}</p>` +
    `<h3>${escapeHtml(safeText(post.title || "Buying guide", 140))}</h3>` +
    `<p>${escapeHtml(shorten(post.description || "Read practical advice from The Kisan Store.", 220))}</p>` +
    `<a class="inline-link" href="${escapeHtml(url)}"><span>Read article</span>${icon("arrow-right")}</a></div></article>`;
}


// ------------------------------------------------------------------ announcement

function announcementBanner(update, banner) {
  const own = { en: String(banner.text || "").trim(), hi: String(banner.text_hi || "").trim() };
  const en = own.en || [update.title, update.message].map(x => String(x || "").trim()).filter(Boolean).join(": ");
  const hi = own.en ? (own.hi || own.en) : ([update.title_hi || update.title, update.message_hi || update.message].map(x => String(x || "").trim()).filter(Boolean).join(": "));
  const expiry = update.expiry_date ? ` data-expiry="${escapeHtml(update.expiry_date)}"` : "";
  return `<section class="home-announcement" id="home-announcement" aria-label="Store announcement"${expiry}><div class="container home-announcement-inner">` +
    `<p data-en="${escapeHtml(en)}" data-hi="${escapeHtml(hi)}">${escapeHtml(en)}</p>` +
    `<a class="inline-link" href="updates.html" data-en="See store updates" data-hi="दुकान के अपडेट देखें">See store updates</a>` +
    `</div></section>`;
}

// ------------------------------------------------------------------ build
// What index.html showed before any card was rendered (kept when a carousel is empty).
const EMPTY = {
  1: '<p class="carousel-empty" data-en="Hardware products added in the CMS will appear here." data-hi="CMS में जोड़े गए हार्डवेयर उत्पाद यहाँ दिखाई देंगे।">Hardware products added in the CMS will appear here.</p>',
  2: "",
  guides: '<p class="carousel-empty" data-en="Published blog posts will appear here automatically." data-hi="प्रकाशित ब्लॉग यहाँ अपने आप दिखाई देंगे।">Published blog posts will appear here automatically.</p>'
};
const products = readJsonFile("content/products.json", { emptyValue: [] });
const posts = readJsonFile("content/blog-index.json", { emptyValue: [] });
const categories = fs.readdirSync("content/categories").filter(f => f.endsWith(".json")).map(f => readJsonFile(`content/categories/${f}`));
const categoryName = slug => String(categories.find(c => c.slug === slug)?.name || "").trim();

let html = fs.readFileSync(PAGE, "utf8");
const summary = [];
for (const [n, id] of [[1, "hardware-carousel"], [2, "plumbing-carousel"]]) {
  const names = (home.products[`carousel_${n}_categories`] || []).map(categoryName).filter(Boolean);
  const featured = home.products[`carousel_${n}_featured`] || [];
  const list = carouselProducts(Array.isArray(products) ? products : [], names, featured);
  const tagRe = new RegExp(`<div class="product-carousel" id="${id}"[^>]*>`);
  if (!tagRe.test(html)) throw new Error(`index.html: #${id} not found`);
  html = html.replace(tagRe, tag => tag
    .replace(/\sdata-(categories|featured)='[^']*'/g, "")
    .replace(/>$/, ` data-categories='${escapeHtml(JSON.stringify(names))}' data-featured='${escapeHtml(JSON.stringify(featured))}'>`));
  html = fillRegion(html, `home-carousel-${n}`, list.length ? list.map(productCard).join("") + MORE_PRODUCTS_CARD : EMPTY[n]);
  summary.push(`carousel ${n}: ${list.length} products`);
}

const guideList = carouselGuides(Array.isArray(posts) ? posts : [], home.guides.featured || []);
html = html.replace(/<div class="blog-carousel" id="blog-carousel"[^>]*>/, tag => tag
  .replace(/\sdata-featured='[^']*'/g, "")
  .replace(/>$/, ` data-featured='${escapeHtml(JSON.stringify(home.guides.featured || []))}'>`));
html = fillRegion(html, "home-guides", guideList.length ? guideList.map(guideCard).join("") : EMPTY.guides);
summary.push(`guides: ${guideList.length}`);

// Photos or video behind the top section (Pages CMS "Homepage Top Photos & Video").
const background = topBackground(loadTop());
html = fillRegion(html, "home-top", background.html);
summary.push(`top section: ${background.summary}`);

// Fixed photos in the homepage design (hero): <img data-kisan-sizes="sizes"> gets the
// smaller versions made by build-images.mjs when they exist for its current file,
// otherwise only its original src (same rule as every other photo on the site).
let fixedPhotos = 0;
html = html.replace(/<img\b[^>]*\sdata-kisan-sizes="([^"]*)"[^>]*>/g, (tag, sizes) => {
  const src = (tag.match(/\ssrc="([^"]*)"/) || [])[1] || "";
  fixedPhotos++;
  return tag.replace(/\s(srcset|sizes)="[^"]*"/g, "").replace(/\sdata-kisan-sizes=/, srcsetAttributes(src, sizes) + " data-kisan-sizes=");
});
if (fixedPhotos) summary.push(`fixed photos: ${fixedPhotos}`);

const updates = fs.existsSync("content/updates") ? fs.readdirSync("content/updates").filter(f => f.endsWith(".json")).map(f => readJsonFile(`content/updates/${f}`)) : [];
const update = home.announcement?.show === true ? announcementUpdate(updates) : null;
html = fillRegion(html, "home-announcement", update ? announcementBanner(update, home.announcement) : "");
summary.push(`announcement: ${update ? `"${String(update.title).trim()}"` : "none"}`);

fs.writeFileSync(PAGE, html, "utf8");
console.log(`Homepage: ${summary.join(", ")}.`);

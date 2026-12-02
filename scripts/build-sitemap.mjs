// The only script that writes sitemap.xml.
//
// Built entirely from the current content, so deleted or unpublished entries
// drop out automatically. URL order matches the previous two-step output:
// static pages, blog articles (/blog/<slug>/), Astawan articles, then products.
//
// Before this script existed, build-blog-index.mjs wrote the sitemap and
// build-product-pages.mjs re-read it and appended products, which made the
// result depend on script order.
import fs from "node:fs";
import { SITE_URL, readProducts, namedProducts, productSlug } from "./lib/content.mjs";
import { publishedArticles } from "./lib/articles.mjs";

const STATIC_PAGES = [
  "/",
  "/products.html",
  "/trade-partners.html",
  "/blog.html",
  "/astawan/",
  "/media.html",
  "/updates.html",
  "/contact.html",
  "/reviews.html"
];

function escapeXML(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const lastmod = article => {
  const value = String(article.updated_date || article.date || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
};

/** [{ url, lastmod? }]. Articles carry lastmod (last updated date, else publication date). */
export function sitemapEntries() {
  const entries = [
    ...STATIC_PAGES.map(url => ({ url })),
    ...publishedArticles("blog").articles.map(post => ({ url: `/blog/${post.slug}/`, lastmod: lastmod(post) })),
    ...publishedArticles("astawan").articles.map(post => ({ url: `/astawan/${post.slug}/`, lastmod: lastmod(post) })),
    ...namedProducts(readProducts()).map(product => ({ url: `/products/${productSlug(product)}/` })).filter(e => e.url !== "/products//")
  ];
  const seen = new Set();
  return entries.filter(e => !seen.has(e.url) && seen.add(e.url)).map(e => ({ ...e, url: SITE_URL + e.url }));
}

export const sitemapUrls = () => sitemapEntries().map(e => e.url);

export function writeSitemap(file = "sitemap.xml") {
  const entries = sitemapEntries();
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(e => `  <url><loc>${escapeXML(e.url)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}</url>`),
    "</urlset>",
    ""
  ].join("\n");
  fs.writeFileSync(file, xml, "utf8");
  console.log(`Generated ${file}: ${entries.length} URLs`);
  return entries.map(e => e.url);
}

if (import.meta.url === `file://${process.argv[1]}`) writeSitemap();

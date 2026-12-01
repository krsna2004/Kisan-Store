// The only script that writes sitemap.xml.
//
// Built entirely from the current content, so deleted or unpublished entries
// drop out automatically. URL order matches the previous two-step output:
// static pages, blog articles, Astawan articles, then products.
//
// Before this script existed, build-blog-index.mjs wrote the sitemap and
// build-product-pages.mjs re-read it and appended products, which made the
// result depend on script order.
import fs from "node:fs";
import { SITE_URL, readProducts, namedProducts, productSlug, publishedBlogs, publishedAstawan } from "./lib/content.mjs";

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

export function sitemapUrls() {
  const urls = [
    ...STATIC_PAGES,
    ...publishedBlogs().map(post => `/blog-post.html?slug=${encodeURIComponent(post.slug)}`),
    ...publishedAstawan().map(post => `/astawan/${post.slug}/`),
    ...namedProducts(readProducts()).map(product => `/products/${productSlug(product)}/`).filter(url => url !== "/products//")
  ];
  return [...new Set(urls)].map(url => SITE_URL + url);
}

export function writeSitemap(file = "sitemap.xml") {
  const urls = sitemapUrls();
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(url => `  <url><loc>${escapeXML(url)}</loc></url>`),
    "</urlset>",
    ""
  ].join("\n");
  fs.writeFileSync(file, xml, "utf8");
  console.log(`Generated ${file}: ${urls.length} URLs`);
  return urls;
}

if (import.meta.url === `file://${process.argv[1]}`) writeSitemap();

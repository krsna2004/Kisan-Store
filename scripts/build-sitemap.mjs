// The only script that writes sitemap.xml.
//
// Built entirely from the current content, so deleted or unpublished entries
// drop out automatically. URL order matches the previous two-step output:
// static pages, blog articles (/blog/<slug>/), Astawan articles, then products.
//
// Pages with a photo also list it (<image:image>, Google's image sitemap
// extension), so the photos can be found in image search. Only existing local
// files are listed. robots.txt is written here too, from SEO Defaults.
//
// Before this script existed, build-blog-index.mjs wrote the sitemap and
// build-product-pages.mjs re-read it and appended products, which made the
// result depend on script order.
import fs from "node:fs";
import { SITE_URL, readProducts, namedProducts, productSlug } from "./lib/content.mjs";
import { publishedArticles } from "./lib/articles.mjs";
import { loadSettings } from "./lib/settings.mjs";

const STATIC_PAGES = [
  "/",
  "/products.html",
  "/trade-partners.html",
  "/blog.html",
  "/schemes/",
  "/astawan/",
  "/media.html",
  "/updates.html",
  "/contact.html",
  "/reviews.html",
  "/about.html"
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

/** Absolute URL of a local image that exists, else undefined. */
function imageUrl(value) {
  const p = String(value || "").trim().replace(/^\.?\/+/, "");
  if (!p || /^(https?:|data:)/i.test(p) || !fs.existsSync(p)) return undefined;
  return SITE_URL + "/" + p.split("/").map(encodeURIComponent).join("/");
}

/** [{ url, lastmod?, image? }]. Articles carry lastmod (last updated date, else publication date). */
export function sitemapEntries() {
  const blogPosts = publishedArticles("blog").articles;
  const activeBlogCategories = [...new Set(blogPosts.map(p => p.category_slug).filter(Boolean))].sort();
  const schemePosts = publishedArticles("schemes").articles;
  const activeSchemeCategories = [...new Set(schemePosts.map(p => p.category_slug).filter(Boolean))].sort();
  const entries = [
    ...STATIC_PAGES.map(url => ({ url })),
    ...activeBlogCategories.map(slug => ({ url: `/blog/category/${slug}/` })),
    ...blogPosts.map(post => ({ url: `/blog/${post.slug}/`, lastmod: lastmod(post), image: imageUrl(post.image) })),
    ...activeSchemeCategories.map(slug => ({ url: `/schemes/category/${slug}/` })),
    ...schemePosts.map(post => ({ url: `/schemes/${post.slug}/`, lastmod: lastmod(post), image: imageUrl(post.image) })),
    ...publishedArticles("astawan").articles.map(post => ({ url: `/astawan/${post.slug}/`, lastmod: lastmod(post), image: imageUrl(post.image) })),
    ...namedProducts(readProducts()).map(product => ({ url: `/products/${productSlug(product)}/`, image: imageUrl(product.image) })).filter(e => e.url !== "/products//")
  ];
  const seen = new Set();
  return entries.filter(e => !seen.has(e.url) && seen.add(e.url)).map(e => ({ ...e, url: SITE_URL + e.url }));
}

export const sitemapUrls = () => sitemapEntries().map(e => e.url);

export function writeSitemap(file = "sitemap.xml") {
  const entries = sitemapEntries();
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...entries.map(e => `  <url><loc>${escapeXML(e.url)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}` +
      `${e.image ? `<image:image><image:loc>${escapeXML(e.image)}</image:loc></image:image>` : ""}</url>`),
    "</urlset>",
    ""
  ].join("\n");
  fs.writeFileSync(file, xml, "utf8");
  console.log(`Generated ${file}: ${entries.length} URLs`);
  return entries.map(e => e.url);
}

/** robots.txt: every crawler allowed (owner decision), plus the sitemap address. */
export function writeRobots(file = "robots.txt") {
  const s = loadSettings();
  const text = `# ${s.name} – ${s.siteUrl}\nUser-agent: *\nAllow: /\n\nSitemap: ${s.siteUrl}/sitemap.xml\n`;
  fs.writeFileSync(file, text, "utf8");
  return text;
}

if (import.meta.url === `file://${process.argv[1]}`) { writeSitemap(); writeRobots(); }

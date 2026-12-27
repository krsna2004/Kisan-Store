// The only script that writes sitemap.xml.
//
// Built entirely from the current content, so deleted or unpublished entries
// drop out automatically. Includes:
//   - static pages, active product/blog/scheme category hubs, articles, products
//   - dedicated Hindi (/hi/...) pages with reciprocal xhtml:link hreflang alternates
//   - deterministic content-derived <lastmod> (never wall-clock or git timestamps)
//   - Google image sitemap entries (<image:image> with <image:loc> and <image:title>)
import fs from "node:fs";
import { SITE_URL, readProducts, namedProducts, productSlug } from "./lib/content.mjs";
import { publishedArticles } from "./lib/articles.mjs";
import { resolveCatalogue, catalogueExists, isPublished } from "./lib/catalogue.mjs";
import { loadSettings } from "./lib/settings.mjs";
import { bilingualPairs } from "./lib/i18n-urls.mjs";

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
  const value = String(article?.updated_date || article?.date || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
};

const maxLastmod = list => list.map(lastmod).filter(Boolean).sort().pop() || undefined;

/** Absolute URL of a local image that exists, else undefined. */
function imageUrl(value) {
  const p = String(value || "").trim().replace(/^\.?\/+/, "");
  if (!p || /^(https?:|data:)/i.test(p) || !fs.existsSync(p)) return undefined;
  return SITE_URL + "/" + p.split("/").map(encodeURIComponent).join("/");
}

/** [{ url, lastmod?, image?, imageTitle?, alternates? }]. */
export function sitemapEntries() {
  const blogPosts = publishedArticles("blog").articles;
  const activeBlogCategories = [...new Set(blogPosts.map(p => p.category_slug).filter(Boolean))].sort();
  const schemePosts = publishedArticles("schemes").articles;
  const activeSchemeCategories = [...new Set(schemePosts.map(p => p.category_slug).filter(Boolean))].sort();
  const astawanPosts = publishedArticles("astawan").articles;
  const products = namedProducts(readProducts());

  const activeProductCategories = catalogueExists()
    ? [...new Set(resolveCatalogue().entries.filter(isPublished).map(e => String(e.category || "").trim()).filter(Boolean))].sort()
    : [];

  const allPosts = [...blogPosts, ...schemePosts, ...astawanPosts];
  const { pairs, enToHi, hiToEn } = bilingualPairs();

  const staticLastmod = {
    "/": maxLastmod(allPosts),
    "/blog.html": maxLastmod(blogPosts),
    "/schemes/": maxLastmod(schemePosts),
    "/astawan/": maxLastmod(astawanPosts)
  };

  const enEntries = [
    ...STATIC_PAGES.map(url => ({ url, lastmod: staticLastmod[url] })),
    ...activeProductCategories.map(slug => ({ url: `/products/category/${slug}/` })),
    ...activeBlogCategories.map(slug => ({
      url: `/blog/category/${slug}/`,
      lastmod: maxLastmod(blogPosts.filter(p => p.category_slug === slug))
    })),
    ...blogPosts.map(post => ({
      url: `/blog/${post.slug}/`,
      lastmod: lastmod(post),
      image: imageUrl(post.image),
      imageTitle: String(post.title || "").trim() || undefined
    })),
    ...activeSchemeCategories.map(slug => ({
      url: `/schemes/category/${slug}/`,
      lastmod: maxLastmod(schemePosts.filter(p => p.category_slug === slug))
    })),
    ...schemePosts.map(post => ({
      url: `/schemes/${post.slug}/`,
      lastmod: lastmod(post),
      image: imageUrl(post.image),
      imageTitle: String(post.title || "").trim() || undefined
    })),
    ...astawanPosts.map(post => ({
      url: `/astawan/${post.slug}/`,
      lastmod: lastmod(post),
      image: imageUrl(post.image),
      imageTitle: String(post.title || "").trim() || undefined
    })),
    ...products.map(product => ({
      url: `/products/${productSlug(product)}/`,
      image: imageUrl(product.image),
      imageTitle: String(product.name || "").trim() || undefined
    })).filter(e => e.url !== "/products//")
  ];

  // Add Hindi counterparts only when their generated HTML file exists (or would be paired).
  const byEnUrl = new Map(enEntries.map(e => [e.url, e]));
  const hiEntries = [];
  for (const pair of pairs) {
    if (!fs.existsSync(pair.file)) continue;
    const base = byEnUrl.get(pair.en);
    const imgTitleHi = pair.kind === "product"
      ? String(pair.data?.name_hi || pair.data?.name || "").trim()
      : pair.kind === "article"
        ? String(pair.data?.title_hi || pair.data?.title || "").trim()
        : undefined;
    hiEntries.push({
      url: pair.hi,
      lastmod: base?.lastmod || pair.lastmod || undefined,
      image: base?.image,
      imageTitle: imgTitleHi || base?.imageTitle
    });
  }

  const seen = new Set();
  return [...enEntries, ...hiEntries]
    .filter(e => !seen.has(e.url) && seen.add(e.url))
    .map(e => {
      const enPath = enToHi.has(e.url) ? e.url : (hiToEn.get(e.url) || null);
      const hiPath = enPath ? enToHi.get(enPath) : null;
      const alternates = enPath && hiPath ? { en: SITE_URL + enPath, hi: SITE_URL + hiPath } : null;
      return { ...e, url: SITE_URL + e.url, alternates };
    });
}

export const sitemapUrls = () => sitemapEntries().map(e => e.url);

export function writeSitemap(file = "sitemap.xml") {
  const entries = sitemapEntries();
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries.map(e => {
      const img = e.image
        ? `<image:image><image:loc>${escapeXML(e.image)}</image:loc>${e.imageTitle ? `<image:title>${escapeXML(e.imageTitle)}</image:title>` : ""}</image:image>`
        : "";
      const alts = e.alternates
        ? `<xhtml:link rel="alternate" hreflang="en-IN" href="${escapeXML(e.alternates.en)}"/><xhtml:link rel="alternate" hreflang="hi-IN" href="${escapeXML(e.alternates.hi)}"/><xhtml:link rel="alternate" hreflang="x-default" href="${escapeXML(e.alternates.en)}"/>`
        : "";
      return `  <url><loc>${escapeXML(e.url)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}${alts}${img}</url>`;
    }),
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

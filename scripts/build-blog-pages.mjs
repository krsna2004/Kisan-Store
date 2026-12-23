// Buying Guides (blog): static article pages at /blog/<slug>/.
//
// Before Phase 4, articles existed only as blog-post.html?slug=… and were built in
// the browser. Now each published article is a complete page (same design as the
// old article page) with its text, author, dates and structured data in the HTML.
//
// Also written here:
//   - blog.html: the article list is pre-rendered (readable without JavaScript)
//   - /blog/index.html: a copy of blog.html (canonical stays /blog.html)
//   - blog-post.html: forwarder; ?slug=… addresses are sent to /blog/<slug>/
//   - content/blog-index.json: article list for blog.js, the homepage and search
//     (without the article text, which no script needs)
import fs from "node:fs";
import { icon } from "./lib/icons.mjs";
import path from "node:path";
import { renderHeader, renderFooter } from "./site-layout.mjs";
import { loadSettings } from "./lib/settings.mjs";
import { publishedArticles, withoutHelperFields } from "./lib/articles.mjs";
import { readProducts, SLUG_PATTERN } from "./lib/content.mjs";
import { escapeHtml } from "./lib/markdown.mjs";
import { srcsetFor, srcsetAttributes, SIZES } from "./lib/images.mjs";
import {
  bilingual, bilingualText, formatDate, readingMinutes, articleBody, sourcesBlock,
  headTags, articleStructuredData, breadcrumbStructuredData, fillRegion
} from "./lib/article-page.mjs";

const SETTINGS = loadSettings();
const SITE_URL = SETTINGS.siteUrl;
const OUTPUT_DIR = "blog";
const LIST_PAGE = "blog.html";
const FORWARDER = "blog-post.html";
const INDEX_FILE = "content/blog-index.json";

const asset = value => "/" + String(value || "").replace(/^\.?\/+/, "");
const urlOf = post => `/blog/${post.slug}/`;

function metaParagraph(post) {
  const parts = [];
  if (post.date) parts.push(bilingualText("time", formatDate(post.date, "en"), formatDate(post.date, "hi"), `datetime="${escapeHtml(post.date)}"`));
  if (post.updated_date && post.updated_date !== post.date) parts.push(bilingual("span", `Updated ${escapeHtml(formatDate(post.updated_date, "en"))}`, `अपडेट: ${escapeHtml(formatDate(post.updated_date, "hi"))}`));
  parts.push(post.author
    ? bilingual("span", `By ${escapeHtml(post.author)}`, `लेखक: ${escapeHtml(post.author)}`)
    : bilingual("span", "By The Kisan Store", "द किसान स्टोर"));
  if (post.content) parts.push(bilingual("span", `${readingMinutes(post.content)} min read`, `${readingMinutes(post.content_hi || post.content)} मिनट पढ़ने का समय`));
  return `<p class="post-meta">${parts.join(" · ")}</p>`;
}

/** Same card markup as blog.js, so the page looks the same before and after JavaScript runs. */
function card(post) {
  const image = post.image
    ? `<img class="blog-card-image" src="${escapeHtml(asset(post.image))}"${srcsetAttributes(post.image, SIZES.blogCard)} alt="${escapeHtml(post.image_alt || post.title)}" loading="lazy">`
    : "";
  return `
      <article class="article-card">
        <div class="blog-card-media">${image}</div>
        <div class="article-body">
          ${bilingualText("p", post.category || "Guide", post.category_hi, 'class="card-kicker"')}
          <h3><a href="${urlOf(post)}">${bilingualText("span", post.title, post.title_hi)}</a></h3>
          ${bilingualText("p", post.description || "", post.description_hi)}
          <p class="article-more"><a class="inline-link" href="${urlOf(post)}">${bilingual("span", "Read article", "पूरा लेख पढ़ें")}${icon("arrow-right")}</a></p>
        </div>
      </article>`;
}

function relatedSection(post, posts, products) {
  const bySlug = new Map(posts.map(p => [p.slug, p]));
  let picked = (post.related_articles || []).map(s => bySlug.get(s)).filter(Boolean);
  if (!picked.length) picked = posts.filter(p => p.slug !== post.slug && p.category === post.category).slice(0, 3);
  const productBySlug = new Map(products.map(p => [p.slug, p]));
  const relatedProducts = (post.related_products || []).map(s => productBySlug.get(s)).filter(Boolean);
  const productList = relatedProducts.length
    ? `<section class="article-related">${bilingual("h2", "Related products", "संबंधित उत्पाद")}<ul class="article-related-list">${relatedProducts.map(p => `<li><a href="/products/${encodeURIComponent(p.slug)}/">${bilingualText("span", p.name, p.name_hi)}</a></li>`).join("")}</ul></section>`
    : "";
  const cards = picked.map(p => `
        <article class="article-card article-card-text">
          <div class="article-body">
            ${bilingualText("p", p.category || "Guide", p.category_hi, 'class="card-kicker"')}
            <h3><a href="${urlOf(p)}">${bilingualText("span", p.title, p.title_hi)}</a></h3>
            ${bilingualText("p", p.description || "", p.description_hi)}
          </div>
        </article>`).join("");
  if (!picked.length) return productList; // no heading over an empty list
  return `${productList}
      <section class="related-posts">
        <h2 data-en="Related articles" data-hi="संबंधित लेख">Related articles</h2>
        <div class="article-grid">${cards}</div>
      </section>`;
}

function buildArticlePage(post, { header, footer, posts, products }) {
  post = { ...post, title: String(post.title || "").trim() }; // a CMS title may end with a space
  const canonical = `${SITE_URL}${urlOf(post)}`;
  const title = String(post.seo_title || `${post.title}${SETTINGS.seo.titleSeparator}${SETTINGS.name}`).trim();
  const description = String(post.meta_description || post.description || post.title).trim().slice(0, 300);
  const cover = post.image
    ? `<img class="post-cover" src="${escapeHtml(asset(post.image))}"${srcsetAttributes(post.image, SIZES.cover)} alt="${escapeHtml(post.image_alt || post.title)}" width="1200" height="630" fetchpriority="high">`
    : "";
  const crumbs = [
    { name: "Home", url: `${SITE_URL}/` },
    { name: "Buying Guides", url: `${SITE_URL}/blog.html` },
    { name: post.title, url: canonical }
  ];
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#ffffff">
${headTags({ settings: SETTINGS, title, description, canonical, image: post.image, imageAlt: post.image_alt, article: post, section: post.category })}
  <link rel="preload" href="/assets/fonts/inter-var.woff2" as="font" type="font/woff2" crossorigin media="(min-width: 861px)">
  <link rel="stylesheet" href="/style.css">
  <link rel="stylesheet" href="/blog.css">
  <link rel="icon" type="image/png" href="/favicon.png">
  <link rel="apple-touch-icon" href="/favicon.png">
  <script src="/script.js" defer></script>
  <script src="/website-search.js" defer></script>
${articleStructuredData({ settings: SETTINGS, article: post, canonical, schemaType: "BlogPosting", section: post.category, description })}
${breadcrumbStructuredData(crumbs)}
</head>
<body>
${header}

<main>
  <section class="page-hero page-hero-article">
    <div class="container">
      <nav class="post-breadcrumb" aria-label="Breadcrumb"><a href="/" data-en="Home" data-hi="होम">Home</a> / <a href="/blog.html" data-en="Buying Guides" data-hi="खरीदारी गाइड">Buying Guides</a></nav>
      ${bilingualText("p", post.category || "Guide", post.category_hi, 'class="eyebrow"')}
      ${bilingualText("h1", post.title, post.title_hi)}
      ${bilingualText("p", post.description || "", post.description_hi)}
      ${metaParagraph(post)}
    </div>
  </section>

  <section class="section article-section">
    <div class="container">
      ${cover}
      ${articleBody(post, "post-content")}
      ${sourcesBlock(post, "article-sources post-content")}
${relatedSection(post, posts, products)}

      <p class="post-back"><a class="inline-link" href="/blog.html">${icon("arrow-left")}<span data-en="Back to all guides" data-hi="सभी लेखों पर वापस जाएँ">Back to all guides</span></a></p>
    </div>
  </section>
</main>

${footer}
</body>
</html>
`;
}

/** /blog/index.html: the list page served from /blog/ (relative links made absolute). */
function blogFolderIndex(html) {
  return html
    .replace(/(href|src)="(?!https?:|\/\/|#|mailto:|tel:|\/)([^"]+)"/gi, (m, attr, value) => `${attr}="/${value.replace(/^\.\//, "")}"`)
    .replace(/<head>/i, '<head>\n<base href="/">');
}

/**
 * blog-post.html: forwarder for the old addresses (blog-post.html?slug=…).
 * Runs in <head> before the page is drawn:
 *  - published slug: canonical -> /blog/<slug>/, then location.replace (hash kept);
 *  - unknown or no slug: noindex + canonical /blog.html, so this page is never
 *    indexed as a duplicate; blog-post.js shows "Article not found".
 */
function forwarderScript(posts) {
  const map = Object.fromEntries(posts.map(p => [p.slug, urlOf(p)]));
  return `<script>
  (function () {
    var pages = ${JSON.stringify(map).replace(/</g, "\\u003c")};
    var slug = new URLSearchParams(location.search).get("slug");
    var target = slug && Object.prototype.hasOwnProperty.call(pages, slug) ? pages[slug] : null;
    var canonical = document.createElement("link");
    canonical.rel = "canonical";
    canonical.href = "${SITE_URL}" + (target || "/blog.html");
    document.head.appendChild(canonical);
    if (target) { location.replace(target + location.hash); return; }
    var robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, follow";
    document.head.appendChild(robots);
  })();
  </script>`;
}

function forwarderLinks(posts) {
  return `<ul class="article-related-list">${posts.map(p => `<li><a href="${urlOf(p)}">${bilingualText("span", p.title, p.title_hi)}</a></li>`).join("")}</ul>`;
}

// ------------------------------------------------------------------ build
const { articles: posts, problems } = publishedArticles("blog");
if (problems.length) throw new Error("Blog articles have problems that must be fixed in Pages CMS:\n  " + problems.join("\n  "));
for (const post of posts) if (!SLUG_PATTERN.test(post.slug)) throw new Error(`Blog article "${post.title}" has an invalid web address "${post.slug}".`);

// Index for blog.js, the homepage and search: no article text, plus the page URL.
const { articles: allPublished } = publishedArticles("blog", { requirePage: false });
const index = allPublished.map(p => {
  const { content, content_hi, ...rest } = withoutHelperFields(p);
  const set = p.image ? srcsetFor(p.image) : "";
  const entry = set ? { ...rest, image_srcset: set } : rest;
  return p.slug ? { ...entry, url: urlOf(p) } : entry;
});
fs.writeFileSync(INDEX_FILE, JSON.stringify(index, null, 2) + "\n", "utf8");

const header = renderHeader("blog");
const footer = renderFooter();
const products = readProducts();
for (const post of posts) {
  const dir = path.join(OUTPUT_DIR, post.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), buildArticlePage(post, { header, footer, posts, products }), "utf8");
}

// blog.html: the same featured article, list and count that blog.js shows.
const featured = posts.find(p => p.featured);
const rest = posts.filter(p => p !== featured);
let list = fs.readFileSync(LIST_PAGE, "utf8");
list = fillRegion(list, "blog-featured", featured ? `${bilingual("h2", "Featured article", "विशेष लेख")}${card(featured)}` : "");
list = fillRegion(list, "blog-list", rest.length ? rest.map(card).join("") : bilingual("p", "No articles found.", "कोई लेख नहीं मिला।"));
list = fillRegion(list, "blog-status", bilingual("span", `${posts.length} ${posts.length === 1 ? "article" : "articles"}`, `${posts.length} लेख`));
fs.writeFileSync(LIST_PAGE, list, "utf8");
fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUTPUT_DIR, "index.html"), blogFolderIndex(list), "utf8");

let forwarder = fs.readFileSync(FORWARDER, "utf8");
forwarder = fillRegion(forwarder, "blog-forward", forwarderScript(posts));
forwarder = fillRegion(forwarder, "blog-forward-links", forwarderLinks(posts));
fs.writeFileSync(FORWARDER, forwarder, "utf8");

console.log(`Generated ${posts.length} blog article pages in /blog/, the blog list and the ?slug= forwarder.`);

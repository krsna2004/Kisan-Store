// Buying Guides (blog): static article pages at /blog/<slug>/, category pages, and paginated lists.
//
// Also written here:
//   - blog.html (page 1, pre-rendered up to 12 remaining + featured)
//   - /blog/index.html (copy of blog.html, canonical stays /blog.html)
//   - /blog/page/<n>/index.html (when remaining > 12)
//   - /blog/category/<slug>/index.html (+ /page/<n>/ when > 12 in category)
//   - blog-post.html: forwarder; ?slug=… addresses are sent to /blog/<slug>/
//   - content/blog-index.json (trimmed), content/blog-pages/page-<n>.json, content/blog-home.json
import fs from "node:fs";
import path from "node:path";
import { icon } from "./lib/icons.mjs";
import { renderHeader, renderFooter } from "./site-layout.mjs";
import { loadSettings } from "./lib/settings.mjs";
import { loadHomepage, carouselGuides } from "./lib/homepage.mjs";
import { publishedArticles, readCategories, trimIndexEntry, writeCompactIndex, ARTICLE_PAGE_SIZE } from "./lib/articles.mjs";
import { readProducts, SLUG_PATTERN } from "./lib/content.mjs";
import { escapeHtml } from "./lib/markdown.mjs";
import { srcsetFor, pictureInfoFor, renderPicture, SIZES } from "./lib/images.mjs";
import {
  bilingual, bilingualText, formatDate, readingMinutes, articleBody, sourcesBlock,
  crossStreamLinks, collectionStructuredData,
  headTags, articleStructuredData, breadcrumbStructuredData, fillRegion
} from "./lib/article-page.mjs";

const SETTINGS = loadSettings();
const SITE_URL = SETTINGS.siteUrl;
const OUTPUT_DIR = "blog";
const LIST_PAGE = "blog.html";
const FORWARDER = "blog-post.html";
const INDEX_FILE = "content/blog-index.json";
const HOME_INDEX_FILE = "content/blog-home.json";
const PAGES_DIR = "content/blog-pages";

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
    ? renderPicture({ src: post.image, alt: post.image_alt || post.title, sizes: SIZES.blogCard, imgClass: "blog-card-image", loading: "lazy" })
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

function relatedSection(post, posts, products, allBySection) {
  const bySlug = new Map(posts.map(p => [p.slug, p]));
  let picked = (post.related_articles || []).map(s => bySlug.get(s)).filter(Boolean);
  if (picked.length < 3) {
    const seen = new Set([post.slug, ...picked.map(p => p.slug)]);
    for (const p of posts) {
      if (picked.length >= 3) break;
      if (!seen.has(p.slug) && p.category === post.category) { picked.push(p); seen.add(p.slug); }
    }
    for (const p of posts) {
      if (picked.length >= 3) break;
      if (!seen.has(p.slug)) { picked.push(p); seen.add(p.slug); }
    }
  }
  const productBySlug = new Map(products.map(p => [p.slug, p]));
  const relatedProducts = (post.related_products || []).map(s => productBySlug.get(s)).filter(Boolean);
  const crossHtml = crossStreamLinks(post, "blog", allBySection);
  const productList = (relatedProducts.length || crossHtml)
    ? `<section class="article-related">${crossHtml}${relatedProducts.length ? `${bilingual("h2", "Related products", "संबंधित उत्पाद")}<ul class="article-related-list">${relatedProducts.map(p => `<li><a href="/products/${encodeURIComponent(p.slug)}/">${bilingualText("span", p.name, p.name_hi)}</a></li>`).join("")}</ul>` : ""}</section>`
    : "";
  const cards = picked.map(p => `
        <article class="article-card article-card-text">
          <div class="article-body">
            ${bilingualText("p", p.category || "Guide", p.category_hi, 'class="card-kicker"')}
            <h3><a href="${urlOf(p)}">${bilingualText("span", p.title, p.title_hi)}</a></h3>
            ${bilingualText("p", p.description || "", p.description_hi)}
          </div>
        </article>`).join("");
  if (!picked.length) return productList;
  return `${productList}
      <section class="related-posts">
        <h2 data-en="Related articles" data-hi="संबंधित लेख">Related articles</h2>
        <div class="article-grid">${cards}</div>
      </section>`;
}

function buildArticlePage(post, { header, footer, posts, products, allBySection }) {
  post = { ...post, title: String(post.title || "").trim() };
  const canonical = `${SITE_URL}${urlOf(post)}`;
  const title = String(post.seo_title || `${post.title}${SETTINGS.seo.titleSeparator}${SETTINGS.name}`).trim();
  const description = String(post.meta_description || post.description || post.title).trim().slice(0, 300);
  const cover = post.image
    ? renderPicture({
        src: post.image,
        alt: post.image_alt || post.title,
        sizes: SIZES.cover,
        imgClass: "post-cover",
        pictureClass: "post-cover-picture",
        loading: "eager",
        fetchpriority: "high",
        fallbackDims: { width: 1200, height: 630 }
      })
    : "";
  const eyebrow = post.category_slug
    ? `<p class="eyebrow"><a href="/blog/category/${encodeURIComponent(post.category_slug)}/">${bilingualText("span", post.category || "Guide", post.category_hi)}</a></p>`
    : bilingualText("p", post.category || "Guide", post.category_hi, 'class="eyebrow"');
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
      ${eyebrow}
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
${relatedSection(post, posts, products, allBySection)}

      <p class="post-back"><a class="inline-link" href="/blog.html">${icon("arrow-left")}<span data-en="Back to all guides" data-hi="सभी लेखों पर वापस जाएँ">Back to all guides</span></a></p>
    </div>
  </section>
</main>

${footer}
</body>
</html>
`;
}

/** /blog/index.html & /blog/page/<n>/index.html: the list page served from subdirectories. */
function blogFolderIndex(html) {
  return html
    .replace(/(href|src)="(?!https?:|\/\/|#|mailto:|tel:|\/)([^"]+)"/gi, (m, attr, value) => `${attr}="/${value.replace(/^\.\//, "")}"`)
    .replace(/<head>/i, '<head>\n<base href="/">');
}

function staticPagination(page, totalPages, pageUrl) {
  if (totalPages <= 1) return "";
  const prev = page > 1
    ? `<a href="${pageUrl(page - 1)}">${icon("chevron-left")}${bilingual("span", "Previous", "पिछला")}</a>`
    : `<span class="is-disabled" aria-disabled="true">${icon("chevron-left")}${bilingual("span", "Previous", "पिछला")}</span>`;
  const next = page < totalPages
    ? `<a href="${pageUrl(page + 1)}">${bilingual("span", "Next", "अगला")}${icon("chevron-right")}</a>`
    : `<span class="is-disabled" aria-disabled="true">${bilingual("span", "Next", "अगला")}${icon("chevron-right")}</span>`;
  return `${prev}<span class="catalog-page-number">${bilingual("span", `Page ${page} of ${totalPages}`, `पृष्ठ ${page} / ${totalPages}`)}</span>${next}`;
}

function withCanonicalAndTitle(html, canonicalUrl, titleSuffix) {
  return html
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">`)
    .replace(/<title>([^<]*)<\/title>/, (m, t) => `<title>${t.replace(/ \| /, `${titleSuffix} | `)}</title>`);
}

function categoryLinksHtml(activeCategories, currentSlug = "") {
  if (!activeCategories.length) return "";
  const allActive = !currentSlug ? ' aria-current="page" class="blog-category-pill is-active"' : ' class="blog-category-pill"';
  const allLink = `<a href="/blog.html"${allActive}>${bilingual("span", "All guides", "सभी गाइड")}</a>`;
  const links = activeCategories.map(cat => {
    const active = cat.slug === currentSlug ? ' aria-current="page" class="blog-category-pill is-active"' : ' class="blog-category-pill"';
    return `<a href="/blog/category/${encodeURIComponent(cat.slug)}/"${active}>${bilingualText("span", cat.name, cat.name_hi)}</a>`;
  }).join("");
  return allLink + links;
}

/** "Plumbing" -> "Plumbing Buying Guides"; "Buying Guides" stays as it is. */
const withGuides = (name, suffix) => (/guides?$/i.test(name) ? name : `${name} ${suffix}`);

function categorySeoTitle(name) {
  const full = `${withGuides(name, "Buying Guides")} | The Kisan Store`;
  if (full.length <= 65) return full;
  const shorter = `${withGuides(name, "Guides")} | The Kisan Store`;
  if (shorter.length <= 65) return shorter;
  return `${name.slice(0, 65 - " | The Kisan Store".length).trim()} | The Kisan Store`;
}

function buildCategoryPage(cat, catPosts, pageNum, totalPages, { header, footer, activeCategories }) {
  const baseUrl = `/blog/category/${cat.slug}/`;
  const url = pageNum === 1 ? baseUrl : `${baseUrl}page/${pageNum}/`;
  const canonical = `${SITE_URL}${url}`;
  const baseTitle = categorySeoTitle(String(cat.name).trim());
  const title = pageNum > 1 ? baseTitle.replace(/ \| /, ` – Page ${pageNum} | `) : baseTitle;
  const description = `Practical ${withGuides(String(cat.name).trim().toLowerCase(), "buying guides")}, sizing charts and tips from The Kisan Store, Astawan, Kumher, Bharatpur.`.slice(0, 160);
  const start = (pageNum - 1) * ARTICLE_PAGE_SIZE;
  const slice = catPosts.slice(start, start + ARTICLE_PAGE_SIZE);
  const shareImage = SETTINGS.seo.defaultShareImage ? `${SITE_URL}/${SETTINGS.seo.defaultShareImage.replace(/^\/+/, "")}` : "";
  const crumbs = [
    { name: "Home", url: `${SITE_URL}/` },
    { name: "Buying Guides", url: `${SITE_URL}/blog.html` },
    { name: String(cat.name).trim(), url: `${SITE_URL}${baseUrl}` }
  ];
  const pager = staticPagination(pageNum, totalPages, n => (n === 1 ? baseUrl : `${baseUrl}page/${n}/`));
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#ffffff">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${escapeHtml(SETTINGS.name)}">
  <meta property="og:locale" content="en_IN">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  ${shareImage ? `<meta property="og:image" content="${escapeHtml(shareImage)}">\n  <meta property="og:image:alt" content="${escapeHtml(`${cat.name} guides at ${SETTINGS.name}`)}">` : ""}
  <meta name="twitter:card" content="${escapeHtml(SETTINGS.seo.twitterCard)}">
  <link rel="alternate" type="application/atom+xml" title="${escapeHtml(SETTINGS.name)}" href="${escapeHtml(SETTINGS.siteUrl)}/feed.xml">
  <link rel="preload" href="/assets/fonts/inter-var.woff2" as="font" type="font/woff2" crossorigin media="(min-width: 861px)">
  <link rel="stylesheet" href="/style.css">
  <link rel="stylesheet" href="/blog.css">
  <link rel="icon" type="image/png" href="/favicon.png">
  <link rel="apple-touch-icon" href="/favicon.png">
  <script src="/script.js" defer></script>
  <script src="/website-search.js" defer></script>
${collectionStructuredData({ settings: SETTINGS, canonical, name: title, description, items: slice.map(p => ({ name: p.title, url: `${SITE_URL}${urlOf(p)}` })) })}
${breadcrumbStructuredData(crumbs)}
</head>
<body>
${header}
<main>
  <section class="page-hero">
    <div class="container">
      <nav class="post-breadcrumb" aria-label="Breadcrumb"><a href="/" data-en="Home" data-hi="होम">Home</a> / <a href="/blog.html" data-en="Buying Guides" data-hi="खरीदारी गाइड">Buying Guides</a> / ${bilingualText("span", cat.name, cat.name_hi)}</nav>
      <p class="eyebrow" data-en="BUYING GUIDE CATEGORY" data-hi="खरीदारी गाइड श्रेणी">BUYING GUIDE CATEGORY</p>
      ${bilingualText("h1", cat.name, cat.name_hi)}
      <p data-en="${escapeHtml(description)}" data-hi="${escapeHtml(`${cat.name_hi || cat.name} से जुड़े व्यावहारिक गाइड, साइज़ चार्ट और खरीदारी सलाह — द किसान स्टोर।`)}">${escapeHtml(description)}</p>
    </div>
  </section>
  <section class="section">
    <div class="container">
      <nav class="blog-category-links" aria-label="Buying guide categories">${categoryLinksHtml(activeCategories, cat.slug)}</nav>
      <div class="article-grid">${slice.map(card).join("")}</div>
      ${pager ? `<nav class="catalog-pagination" aria-label="Category pages">${pager}</nav>` : ""}
      <p class="list-status">${bilingual("span", `${catPosts.length} ${catPosts.length === 1 ? "article" : "articles"}`, `${catPosts.length} लेख`)}</p>
      <p class="post-back"><a class="inline-link" href="/blog.html">${icon("arrow-left")}<span data-en="Back to all guides" data-hi="सभी लेखों पर वापस जाएँ">Back to all guides</span></a></p>
    </div>
  </section>
</main>
${footer}
</body>
</html>
`;
}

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

// Trimmed index for blog.js and search + paginated JSON chunks + lean homepage index.
const { articles: allPublished } = publishedArticles("blog", { requirePage: false });
const index = allPublished.map(p => trimIndexEntry(p, {
  url: p.slug ? urlOf(p) : "",
  srcset: p.image ? srcsetFor(p.image) : "",
  picture: p.image ? pictureInfoFor(p.image) : null
}));
writeCompactIndex(INDEX_FILE, index);

fs.rmSync(PAGES_DIR, { recursive: true, force: true });
fs.mkdirSync(PAGES_DIR, { recursive: true });
const indexChunks = Math.ceil(index.length / ARTICLE_PAGE_SIZE);
for (let p = 1; p <= indexChunks; p++) {
  writeCompactIndex(path.join(PAGES_DIR, `page-${p}.json`), index.slice((p - 1) * ARTICLE_PAGE_SIZE, p * ARTICLE_PAGE_SIZE));
}

const homeSettings = loadHomepage();
const homeGuides = carouselGuides(allPublished, homeSettings?.guides?.featured || []);
writeCompactIndex(HOME_INDEX_FILE, homeGuides.map(p => trimIndexEntry(p, {
  url: p.slug ? urlOf(p) : "",
  srcset: p.image ? srcsetFor(p.image) : "",
  picture: p.image ? pictureInfoFor(p.image) : null
})));

const header = renderHeader("blog");
const footer = renderFooter();
const products = readProducts();
const allBySection = {
  blog: posts,
  schemes: publishedArticles("schemes").articles,
  astawan: publishedArticles("astawan").articles
};
for (const post of posts) {
  const dir = path.join(OUTPUT_DIR, post.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), buildArticlePage(post, { header, footer, posts, products, allBySection }), "utf8");
}

const allCategories = readCategories("blog").sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999) || String(a.name).localeCompare(String(b.name)));
const activeCategories = allCategories.filter(cat => posts.some(p => p.category_slug === cat.slug));

// blog.html + /blog/index.html + /blog/page/<n>/index.html
const featured = posts.find(p => p.featured);
const rest = posts.filter(p => p !== featured);
const totalPages = Math.max(1, Math.ceil(rest.length / ARTICLE_PAGE_SIZE));
const rawListTemplate = fs.readFileSync(LIST_PAGE, "utf8");

function renderListPage(pageNum) {
  const start = (pageNum - 1) * ARTICLE_PAGE_SIZE;
  const slice = rest.slice(start, start + ARTICLE_PAGE_SIZE);
  let html = rawListTemplate;
  html = fillRegion(html, "blog-category-links", categoryLinksHtml(activeCategories));
  html = fillRegion(html, "blog-featured", pageNum === 1 && featured ? `${bilingual("h2", "Featured article", "विशेष लेख")}${card(featured)}` : "");
  html = fillRegion(html, "blog-list", slice.length ? slice.map(card).join("") : (pageNum === 1 && featured ? "" : bilingual("p", "No articles found.", "कोई लेख नहीं मिला।")));
  html = fillRegion(html, "blog-pagination", staticPagination(pageNum, totalPages, n => (n === 1 ? "/blog.html" : `/blog/page/${n}/`)));
  html = fillRegion(html, "blog-status", bilingual("span", `${posts.length} ${posts.length === 1 ? "article" : "articles"}`, `${posts.length} लेख`));
  if (html.includes("<!-- kisan:list-structured-data -->")) {
    const canon = pageNum === 1 ? `${SITE_URL}/blog.html` : `${SITE_URL}/blog/page/${pageNum}/`;
    const listItems = (pageNum === 1 && featured ? [featured, ...slice] : slice).map(p => ({ name: p.title, url: `${SITE_URL}${urlOf(p)}` }));
    const ld = collectionStructuredData({ settings: SETTINGS, canonical: canon, name: `Buying Guides | ${SETTINGS.name}`, items: listItems }) +
      breadcrumbStructuredData([{ name: "Home", url: `${SITE_URL}/` }, { name: "Buying Guides", url: `${SITE_URL}/blog.html` }]);
    html = fillRegion(html, "list-structured-data", ld);
  }
  if (pageNum > 1) html = withCanonicalAndTitle(html, `${SITE_URL}/blog/page/${pageNum}/`, ` – Page ${pageNum}`);
  return html;
}

const page1 = renderListPage(1);
fs.writeFileSync(LIST_PAGE, page1, "utf8");
fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUTPUT_DIR, "index.html"), blogFolderIndex(page1), "utf8");

fs.rmSync(path.join(OUTPUT_DIR, "page"), { recursive: true, force: true });
for (let p = 2; p <= totalPages; p++) {
  const dir = path.join(OUTPUT_DIR, "page", String(p));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), blogFolderIndex(renderListPage(p)), "utf8");
}

// /blog/category/<slug>/index.html (+ /page/<n>/index.html)
fs.rmSync(path.join(OUTPUT_DIR, "category"), { recursive: true, force: true });
for (const cat of activeCategories) {
  const catPosts = posts.filter(p => p.category_slug === cat.slug);
  const catPages = Math.max(1, Math.ceil(catPosts.length / ARTICLE_PAGE_SIZE));
  for (let p = 1; p <= catPages; p++) {
    const dir = p === 1
      ? path.join(OUTPUT_DIR, "category", cat.slug)
      : path.join(OUTPUT_DIR, "category", cat.slug, "page", String(p));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), buildCategoryPage(cat, catPosts, p, catPages, { header, footer, activeCategories }), "utf8");
  }
}

let forwarder = fs.readFileSync(FORWARDER, "utf8");
forwarder = fillRegion(forwarder, "blog-forward", forwarderScript(posts));
forwarder = fillRegion(forwarder, "blog-forward-links", forwarderLinks(posts));
fs.writeFileSync(FORWARDER, forwarder, "utf8");

console.log(`Generated ${posts.length} blog article pages in /blog/, ${activeCategories.length} category page(s), ${totalPages} list page(s), and the ?slug= forwarder.`);

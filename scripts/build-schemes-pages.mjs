// Government Schemes: static article pages at /schemes/<slug>/, hub page, and paginated pages.
//
// - Article pages: full text, author, dates, official .gov.in/.nic.in sources and
//   related links in the initial HTML; Article + BreadcrumbList structured data.
// - Hub (schemes.html, copied to /schemes/index.html + /schemes/page/<n>/index.html).
// - content/schemes-index.json (trimmed) + content/schemes-pages/page-<n>.json.
import fs from "node:fs";
import path from "node:path";
import { icon } from "./lib/icons.mjs";
import { renderHeader, renderFooter } from "./site-layout.mjs";
import { loadSettings } from "./lib/settings.mjs";
import { publishedArticles, readCategories, trimIndexEntry, writeCompactIndex, ARTICLE_PAGE_SIZE } from "./lib/articles.mjs";
import { readProducts, SLUG_PATTERN } from "./lib/content.mjs";
import { escapeHtml } from "./lib/markdown.mjs";
import { srcsetFor, pictureInfoFor, renderPicture, SIZES } from "./lib/images.mjs";
import {
  bilingualText, bilingual, formatDate, articleBody, metaLine, sourcesBlock, relatedBlock,
  collectionStructuredData, headTags, articleStructuredData, breadcrumbStructuredData, fillRegion
} from "./lib/article-page.mjs";

const SETTINGS = loadSettings();
const SITE_URL = SETTINGS.siteUrl;
const INDEX_FILE = "content/schemes-index.json";
const PAGES_DIR = "content/schemes-pages";
const LANDING_TEMPLATE = "schemes.html";
const OUTPUT_DIR = "schemes";

function safeSlug(value) {
  const slug = String(value || "").trim();
  if (!SLUG_PATTERN.test(slug)) throw new Error("Invalid scheme slug: " + slug);
  return slug;
}

function readArticles() {
  const { articles, problems } = publishedArticles("schemes");
  if (problems.length) throw new Error("Government scheme articles have problems that must be fixed in Pages CMS:\n  " + problems.join("\n  "));
  return articles;
}

function buildArticlePage(post, { header, footer, articles, products, allBySection }) {
  post = { ...post, title: String(post.title || "").trim() };
  const slug = safeSlug(post.slug);
  const canonical = `${SITE_URL}/schemes/${slug}/`;
  const title = String(post.seo_title || `${post.title}${SETTINGS.seo.titleSeparator}${SETTINGS.name}`).trim();
  const description = String(post.meta_description || post.description || post.title).trim().slice(0, 300);
  const image = post.image
    ? renderPicture({
        src: post.image,
        alt: post.image_alt || post.title,
        sizes: SIZES.cover,
        imgClass: "astawan-post-cover",
        pictureClass: "post-cover-picture",
        loading: "eager",
        fetchpriority: "high",
        fallbackDims: { width: 1200, height: 675 }
      })
    : "";
  const crumbs = [
    { name: "Home", url: `${SITE_URL}/` },
    { name: "Government Schemes", url: `${SITE_URL}/schemes/` },
    { name: post.title, url: canonical }
  ];
  const disclaimer = `<p class="astawan-editorial-note" data-en="Verification note: Official eligibility, grant amounts and deadlines are governed solely by the linked .gov.in / .nic.in portal. Re-check the portal before applying or paying any fee." data-hi="सत्यापन नोट: पात्रता, अनुदान राशि और अंतिम तिथि का अंतिम निर्णय केवल दिए गए आधिकारिक .gov.in / .nic.in पोर्टल द्वारा मान्य है। आवेदन से पहले पोर्टल पर पुष्टि अवश्य करें।">Verification note: Official eligibility, grant amounts and deadlines are governed solely by the linked .gov.in / .nic.in portal. Re-check the portal before applying or paying any fee.</p>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#ffffff">
${headTags({ settings: SETTINGS, title, description, canonical, image: post.image, imageAlt: post.image_alt, article: post, section: post.category })}
<link rel="preload" href="/assets/fonts/inter-var.woff2" as="font" type="font/woff2" crossorigin media="(min-width: 861px)">
<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/astawan.css"><link rel="icon" href="/favicon.png"><script src="/script.js" defer></script><script src="/website-search.js" defer></script>
${articleStructuredData({ settings: SETTINGS, article: post, canonical, schemaType: "Article", section: post.category, description })}
${breadcrumbStructuredData(crumbs)}
</head><body>
${header}
<main class="astawan-post">
<section class="page-hero page-hero-article"><div class="container">
<nav class="post-breadcrumb astawan-breadcrumb" aria-label="Breadcrumb"><a href="/" data-en="Home" data-hi="होम">Home</a> / <a href="/schemes/" data-en="Government Schemes" data-hi="सरकारी योजनाएँ">Government Schemes</a></nav>
${bilingualText("p", post.category || "Government Schemes", post.category_hi, 'class="eyebrow"')}
${bilingualText("h1", post.title, post.title_hi)}
${bilingualText("p", post.description || "", post.description_hi, 'class="astawan-post-description"')}
${metaLine(post, { cls: "astawan-post-meta" })}
</div></section>
<section class="section article-section"><div class="container">
${image}
${articleBody(post, "astawan-post-content")}
${sourcesBlock(post, "article-sources")}
${disclaimer}
${relatedBlock(post, { articles, products, urlPrefix: "/schemes/", cls: "article-related", heading: { en: "More government schemes", hi: "अन्य सरकारी योजनाएँ" }, section: "schemes", allBySection })}
<section class="astawan-related"><h2 data-en="Explore more government schemes" data-hi="और सरकारी योजनाएँ देखें">Explore more government schemes</h2><p data-en="Browse verified Central and Rajasthan schemes for farmers, rural households and MSMEs." data-hi="किसानों, ग्रामीण परिवारों और छोटे व्यवसायों के लिए केंद्र और राजस्थान की सत्यापित योजनाएँ देखें।">Browse verified Central and Rajasthan schemes for farmers, rural households and MSMEs.</p><a class="button button-primary" href="/schemes/" data-en="Back to Government Schemes" data-hi="सरकारी योजनाओं पर वापस जाएँ">Back to Government Schemes</a></section>
</div></section>
</main>${footer}</body></html>`;
}

function topicGrid(topics, articles = []) {
  return "\n" + topics.map((t, i) => {
    const name = String(t.name).trim();
    const count = articles.filter(post => String(post.category || "").trim() === name).length;
    const nameHtml = bilingualText("strong", name, t.name_hi);
    const descHtml = String(t.description || "").trim() ? bilingualText("small", t.description, t.description_hi) : "";
    const countHtml = count
      ? bilingual("em", `${count} ${count === 1 ? "scheme" : "schemes"}`, `${count} योजनाएँ`)
      : bilingual("em", "Coming soon", "जल्द आएगा");
    const number = `<span>${String(i + 1).padStart(2, "0")}</span>`;
    return count
      ? `        <a href="#schemesArticles" data-category-link="${escapeHtml(name)}">${number}${nameHtml}${descHtml}${countHtml}</a>`
      : `        <div class="astawan-topic-empty">${number}${nameHtml}${descHtml}${countHtml}</div>`;
  }).join("\n") + "\n      ";
}

function listCards(articles) {
  if (!articles.length) return '<p class="astawan-empty" data-en="Verified government scheme guides will appear here soon." data-hi="सत्यापित सरकारी योजनाओं की जानकारी जल्द ही यहाँ दिखाई देगी।">Verified government scheme guides will appear here soon.</p>';
  return articles.map(post => {
    const image = post.image
      ? renderPicture({ src: post.image, alt: post.image_alt || post.title, sizes: SIZES.articleCard, loading: "lazy" })
      : "";
    const meta = `<span>${escapeHtml(formatDate(post.date, "en"))}</span>${post.author ? `<span>${escapeHtml(post.author)}</span>` : ""}`;
    return `<article class="astawan-article-card">${image}<div class="astawan-article-copy">${bilingualText("p", post.category || "Government Schemes", post.category_hi, 'class="astawan-article-category"')}<h3><a href="/schemes/${encodeURIComponent(post.slug)}/">${bilingualText("span", post.title, post.title_hi)}</a></h3>${bilingualText("p", post.description || "", post.description_hi)}<div class="astawan-article-meta">${meta}</div></div></article>`;
  }).join("");
}

function featuredCard(post) {
  if (!post) return "";
  const url = `/schemes/${encodeURIComponent(post.slug)}/`;
  const image = post.image
    ? renderPicture({ src: post.image, alt: post.image_alt || post.title, sizes: SIZES.blogCard, loading: "lazy" })
    : "";
  return `<article class="astawan-featured">${image}<div class="astawan-featured-copy"><p class="astawan-article-category">${bilingual("span", "Featured · ", "विशेष · ")}${bilingualText("span", post.category || "Government Schemes", post.category_hi)}</p><h3><a href="${url}">${bilingualText("span", post.title, post.title_hi)}</a></h3>${bilingualText("p", post.description || "", post.description_hi)}<p class="article-more"><a class="inline-link" href="${url}">${bilingual("span", "Read scheme details", "योजना विवरण पढ़ें")}${icon("arrow-right")}</a></p></div></article>`;
}

function categoryLinksHtml(activeCategories, currentSlug = "") {
  if (!activeCategories.length) return "";
  const allActive = !currentSlug ? ' aria-current="page" class="blog-category-pill is-active"' : ' class="blog-category-pill"';
  const allLink = `<a href="/schemes/"${allActive}>${bilingual("span", "All schemes", "सभी योजनाएँ")}</a>`;
  const links = activeCategories.map(cat => {
    const active = cat.slug === currentSlug ? ' aria-current="page" class="blog-category-pill is-active"' : ' class="blog-category-pill"';
    return `<a href="/schemes/category/${encodeURIComponent(cat.slug)}/"${active}>${bilingualText("span", cat.name, cat.name_hi)}</a>`;
  }).join("");
  return allLink + links;
}

function categoryOptionsHtml(topics) {
  const allBtn = `<button type="button" class="catalog-category-option is-selected" role="option" aria-selected="true" data-category="" data-label-en="All categories" data-label-hi="सभी श्रेणियाँ">All categories<span class="catalog-category-check">✓</span></button>`;
  const items = topics.map(t => {
    const name = String(t.name || "").trim();
    const hi = String(t.name_hi || name).trim();
    return `<button type="button" class="catalog-category-option" role="option" aria-selected="false" data-category="${escapeHtml(name)}" data-label-en="${escapeHtml(name)}" data-label-hi="${escapeHtml(hi)}">${escapeHtml(name)}<span class="catalog-category-check"></span></button>`;
  });
  return "\n              " + [allBtn, ...items].join("\n              ") + "\n            ";
}

function categorySeoTitle(name) {
  // "Small Business & MSME Schemes" already says it: do not add "Schemes" again.
  const full = `${name}${/(schemes?|subsid(y|ies))$/i.test(name) ? "" : " Schemes"} | The Kisan Store`;
  if (full.length <= 65) return full;
  const max = 65 - " | The Kisan Store".length;
  return `${name.slice(0, max).trim()} | The Kisan Store`;
}

function buildCategoryPage(cat, catPosts, pageNum, totalPages, { header, footer, activeCategories }) {
  const name = String(cat.name).trim();
  const hiName = String(cat.name_hi || name).trim();
  const baseUrl = `/schemes/category/${cat.slug}/`;
  const url = pageNum === 1 ? baseUrl : `${baseUrl}page/${pageNum}/`;
  const canonical = `${SITE_URL}${url}`;
  const baseTitle = categorySeoTitle(name);
  const title = pageNum > 1 ? baseTitle.replace(/ \| /, ` – Page ${pageNum} | `) : baseTitle;
  const defaultDesc = `Verified ${name} government schemes, subsidies, eligibility and official .gov.in portal links from The Kisan Store.`;
  const description = String(cat.description || defaultDesc).trim().slice(0, 160);
  const descriptionHi = String(cat.description_hi || `${hiName} से जुड़ी सत्यापित सरकारी योजनाएँ, पात्रता और आधिकारिक .gov.in पोर्टल लिंक — द किसान स्टोर।`).trim();
  const start = (pageNum - 1) * ARTICLE_PAGE_SIZE;
  const slice = catPosts.slice(start, start + ARTICLE_PAGE_SIZE);
  const shareImage = SETTINGS.seo.defaultShareImage ? `${SITE_URL}/${SETTINGS.seo.defaultShareImage.replace(/^\/+/, "")}` : "";
  const crumbs = [
    { name: "Home", url: `${SITE_URL}/` },
    { name: "Government Schemes", url: `${SITE_URL}/schemes/` },
    { name, url: `${SITE_URL}${baseUrl}` }
  ];
  const pager = staticPaginationFor(pageNum, totalPages, n => (n === 1 ? baseUrl : `${baseUrl}page/${n}/`));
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
  ${shareImage ? `<meta property="og:image" content="${escapeHtml(shareImage)}">\n  <meta property="og:image:alt" content="${escapeHtml(`${name} at ${SETTINGS.name}`)}">` : ""}
  <meta name="twitter:card" content="${escapeHtml(SETTINGS.seo.twitterCard)}">
  <link rel="alternate" type="application/atom+xml" title="${escapeHtml(SETTINGS.name)}" href="${escapeHtml(SETTINGS.siteUrl)}/feed.xml">
  <link rel="preload" href="/assets/fonts/inter-var.woff2" as="font" type="font/woff2" crossorigin media="(min-width: 861px)">
  <link rel="stylesheet" href="/style.css">
  <link rel="stylesheet" href="/astawan.css">
  <link rel="icon" type="image/png" href="/favicon.png">
  <link rel="apple-touch-icon" href="/favicon.png">
  <script src="/script.js" defer></script>
  <script src="/website-search.js" defer></script>
${collectionStructuredData({ settings: SETTINGS, canonical, name: title, description, items: slice.map(p => ({ name: p.title, url: `${SITE_URL}/schemes/${p.slug}/` })) })}
${breadcrumbStructuredData(crumbs)}
</head>
<body>
${header}
<main>
  <section class="page-hero astawan-hero">
    <div class="container">
      <nav class="post-breadcrumb astawan-breadcrumb" aria-label="Breadcrumb"><a href="/" data-en="Home" data-hi="होम">Home</a> / <a href="/schemes/" data-en="Government Schemes" data-hi="सरकारी योजनाएँ">Government Schemes</a> / ${bilingualText("span", name, cat.name_hi)}</nav>
      <p class="eyebrow" data-en="SCHEME CATEGORY" data-hi="योजना श्रेणी">SCHEME CATEGORY</p>
      ${bilingualText("h1", name, cat.name_hi)}
      <p class="astawan-hero-intro" data-en="${escapeHtml(description)}" data-hi="${escapeHtml(descriptionHi)}">${escapeHtml(description)}</p>
    </div>
  </section>
  <section class="section section-tint astawan-articles">
    <div class="container">
      <nav class="blog-category-links" aria-label="Government scheme categories">${categoryLinksHtml(activeCategories, cat.slug)}</nav>
      <div class="astawan-article-grid">${listCards(slice)}</div>
      ${pager ? `<nav class="catalog-pagination" aria-label="Scheme category pages">${pager}</nav>` : ""}
      <p class="astawan-status">${bilingual("span", `${catPosts.length} ${catPosts.length === 1 ? "published scheme" : "published schemes"}`, `${catPosts.length} प्रकाशित योजनाएँ`)}</p>
      <p class="astawan-back"><a class="inline-link" href="/schemes/">${icon("arrow-left")}<span data-en="Back to all government schemes" data-hi="सभी सरकारी योजनाओं पर वापस जाएँ">Back to all government schemes</span></a></p>
    </div>
  </section>
</main>
${footer}
</body>
</html>
`;
}

function staticPaginationFor(page, totalPages, urlFor) {
  if (totalPages <= 1) return "";
  const prev = page > 1
    ? `<a href="${urlFor(page - 1)}">${icon("chevron-left")}${bilingual("span", "Previous", "पिछला")}</a>`
    : `<span class="is-disabled" aria-disabled="true">${icon("chevron-left")}${bilingual("span", "Previous", "पिछला")}</span>`;
  const next = page < totalPages
    ? `<a href="${urlFor(page + 1)}">${bilingual("span", "Next", "अगला")}${icon("chevron-right")}</a>`
    : `<span class="is-disabled" aria-disabled="true">${bilingual("span", "Next", "अगला")}${icon("chevron-right")}</span>`;
  return `${prev}<span class="catalog-page-number">${bilingual("span", `Page ${page} of ${totalPages}`, `पृष्ठ ${page} / ${totalPages}`)}</span>${next}`;
}

function staticPagination(page, totalPages) {
  return staticPaginationFor(page, totalPages, n => (n === 1 ? "/schemes/" : `/schemes/page/${n}/`));
}

function withCanonicalAndTitle(html, canonicalUrl, titleSuffix) {
  return html
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">`)
    .replace(/<title>([^<]*)<\/title>/, (m, t) => `<title>${t.replace(/ \| /, `${titleSuffix} | `)}</title>`);
}

// ------------------------------------------------------------------ build
const articles = readArticles();
fs.mkdirSync("content", { recursive: true });
const index = articles.map(post => trimIndexEntry(post, {
  url: `/schemes/${post.slug}/`,
  srcset: post.image ? srcsetFor(post.image) : "",
  picture: post.image ? pictureInfoFor(post.image) : null
}));
writeCompactIndex(INDEX_FILE, index);

fs.rmSync(PAGES_DIR, { recursive: true, force: true });
fs.mkdirSync(PAGES_DIR, { recursive: true });
const indexChunks = Math.ceil(index.length / ARTICLE_PAGE_SIZE);
for (let p = 1; p <= indexChunks; p++) {
  writeCompactIndex(path.join(PAGES_DIR, `page-${p}.json`), index.slice((p - 1) * ARTICLE_PAGE_SIZE, p * ARTICLE_PAGE_SIZE));
}

if (!fs.existsSync(LANDING_TEMPLATE)) throw new Error("Missing schemes.html landing template");
const topics = readCategories("schemes").sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999) || String(a.name).localeCompare(String(b.name)));
const activeCategories = topics.filter(t => articles.some(post => post.category_slug === t.slug));
const lead = articles.find(post => post.featured);
const rest = articles.filter(post => post !== lead);
const totalPages = Math.max(1, Math.ceil(rest.length / ARTICLE_PAGE_SIZE));

function renderLandingPage(template, pageNum) {
  const start = (pageNum - 1) * ARTICLE_PAGE_SIZE;
  const slice = rest.slice(start, start + ARTICLE_PAGE_SIZE);
  let html = template;
  if (topics.length) html = fillRegion(html, "schemes-topics", topicGrid(topics, articles));
  html = fillRegion(html, "schemes-category-options", categoryOptionsHtml(topics));
  html = fillRegion(html, "schemes-categories", categoryLinksHtml(activeCategories));
  html = fillRegion(html, "schemes-featured", pageNum === 1 ? featuredCard(lead) : "");
  html = fillRegion(html, "schemes-list", lead && articles.length === 1 ? "" : listCards(slice));
  html = fillRegion(html, "schemes-pagination", staticPagination(pageNum, totalPages));
  html = fillRegion(html, "schemes-status", articles.length ? bilingual("span", `${articles.length} ${articles.length === 1 ? "published scheme" : "published schemes"}`, `${articles.length} प्रकाशित योजनाएँ`) : "");
  if (html.includes("<!-- kisan:list-structured-data -->")) {
    const canon = pageNum === 1 ? `${SITE_URL}/schemes/` : `${SITE_URL}/schemes/page/${pageNum}/`;
    const listItems = (pageNum === 1 && lead ? [lead, ...slice] : slice).map(p => ({ name: p.title, url: `${SITE_URL}/schemes/${p.slug}/` }));
    const ld = collectionStructuredData({ settings: SETTINGS, canonical: canon, name: `Government Schemes | ${SETTINGS.name}`, items: listItems }) +
      breadcrumbStructuredData([{ name: "Home", url: `${SITE_URL}/` }, { name: "Government Schemes", url: `${SITE_URL}/schemes/` }]);
    html = fillRegion(html, "list-structured-data", ld);
  }
  if (pageNum > 1) html = withCanonicalAndTitle(html, `${SITE_URL}/schemes/page/${pageNum}/`, ` – Page ${pageNum}`);
  return html;
}

const rawTemplate = fs.readFileSync(LANDING_TEMPLATE, "utf8");
const landing = renderLandingPage(rawTemplate, 1);
fs.writeFileSync(LANDING_TEMPLATE, landing, "utf8");

fs.rmSync(path.join(OUTPUT_DIR, "page"), { recursive: true, force: true });
fs.rmSync(path.join(OUTPUT_DIR, "category"), { recursive: true, force: true });
fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUTPUT_DIR, "index.html"), landing, "utf8");
for (let p = 2; p <= totalPages; p++) {
  const dir = path.join(OUTPUT_DIR, "page", String(p));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), renderLandingPage(rawTemplate, p), "utf8");
}

const header = renderHeader("schemes");
const footer = renderFooter();
let categoryPageCount = 0;
for (const cat of activeCategories) {
  const catPosts = articles.filter(post => post.category_slug === cat.slug);
  const catPages = Math.max(1, Math.ceil(catPosts.length / ARTICLE_PAGE_SIZE));
  for (let p = 1; p <= catPages; p++) {
    const dir = p === 1
      ? path.join(OUTPUT_DIR, "category", safeSlug(cat.slug))
      : path.join(OUTPUT_DIR, "category", safeSlug(cat.slug), "page", String(p));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), buildCategoryPage(cat, catPosts, p, catPages, { header, footer, activeCategories }), "utf8");
    categoryPageCount++;
  }
}

const products = readProducts();
const allBySection = {
  blog: publishedArticles("blog").articles,
  schemes: articles,
  astawan: publishedArticles("astawan").articles
};
for (const post of articles) {
  const directory = path.join(OUTPUT_DIR, safeSlug(post.slug));
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, "index.html"), buildArticlePage(post, { header, footer, articles, products, allBySection }), "utf8");
}
console.log(`Generated Government Schemes hub (${topics.length} categories, ${categoryPageCount} category page(s), ${totalPages} page(s)) and ${articles.length} scheme pages.`);

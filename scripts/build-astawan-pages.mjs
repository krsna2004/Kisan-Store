// Astawan local information: article pages at /astawan/<slug>/, hub page, and paginated lists.
//
// - Article pages: full text, author, dates, content type, sources and related
//   links in the initial HTML; NewsArticle/Article + BreadcrumbList structured data.
// - Hub (astawan.html, copied to /astawan/index.html + /astawan/page/<n>/index.html).
// - content/astawan-index.json (trimmed) + content/astawan-pages/page-<n>.json.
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
  collectionStructuredData, headTags, articleStructuredData, breadcrumbStructuredData, astawanType, fillRegion
} from "./lib/article-page.mjs";

const SETTINGS = loadSettings();
const SITE_URL = SETTINGS.siteUrl;
const INDEX_FILE = "content/astawan-index.json";
const PAGES_DIR = "content/astawan-pages";
const LANDING_TEMPLATE = "astawan.html";
const OUTPUT_DIR = "astawan";

function safeSlug(value) {
  const slug = String(value || "").trim();
  if (!SLUG_PATTERN.test(slug)) throw new Error("Invalid Astawan article slug: " + slug);
  return slug;
}

function readArticles() {
  const { articles, problems } = publishedArticles("astawan");
  if (problems.length) throw new Error("Astawan articles have problems that must be fixed in Pages CMS:\n  " + problems.join("\n  "));
  return articles;
}

function buildArticlePage(post, { header, footer, articles, products, allBySection }) {
  post = { ...post, title: String(post.title || "").trim() };
  const slug = safeSlug(post.slug);
  const canonical = `${SITE_URL}/astawan/${slug}/`;
  const title = String(post.seo_title || `${post.title} | Astawan Local Information`).trim();
  const description = String(post.meta_description || post.description || post.title).trim().slice(0, 300);
  const type = astawanType(post);
  const image = post.image
    ? renderPicture({
        src: post.image,
        alt: post.image_alt || post.title,
        sizes: SIZES.cover,
        imgClass: "astawan-post-cover",
        pictureClass: "post-cover-picture",
        loading: "eager",
        fallbackDims: { width: 1200, height: 630 }
      })
    : "";
  const crumbs = [
    { name: "Home", url: `${SITE_URL}/` },
    { name: "Astawan", url: `${SITE_URL}/astawan/` },
    { name: post.title, url: canonical }
  ];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#ffffff">
${headTags({ settings: SETTINGS, title, description, canonical, image: post.image, imageAlt: post.image_alt, article: post, section: post.category })}
<link rel="preload" href="/assets/fonts/inter-var.woff2" as="font" type="font/woff2" crossorigin media="(min-width: 861px)">
<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/astawan.css"><link rel="icon" href="/favicon.png"><script src="/script.js" defer></script><script src="/website-search.js" defer></script>
${articleStructuredData({ settings: SETTINGS, article: post, canonical, schemaType: type.schema, section: post.category, description })}
${breadcrumbStructuredData(crumbs)}
</head><body>
${header}
<main class="astawan-post">
<section class="page-hero page-hero-article"><div class="container">
<nav class="post-breadcrumb astawan-breadcrumb" aria-label="Breadcrumb"><a href="/" data-en="Home" data-hi="होम">Home</a> / <a href="/astawan/" data-en="Astawan" data-hi="अस्तावन">Astawan</a></nav>
${bilingualText("p", post.category || "Astawan", post.category_hi, 'class="eyebrow"')}
${bilingualText("h1", post.title, post.title_hi)}
${bilingualText("p", post.description || "", post.description_hi, 'class="astawan-post-description"')}
${metaLine(post, { cls: "astawan-post-meta", typeLabel: type.label })}
</div></section>
<section class="section article-section"><div class="container">
${image}
${articleBody(post, "astawan-post-content")}
${sourcesBlock(post, "article-sources")}
${relatedBlock(post, { articles, products, urlPrefix: "/astawan/", cls: "article-related", heading: { en: "More from Astawan", hi: "अस्तावन से और" }, section: "astawan", allBySection })}
<section class="astawan-related"><h2 data-en="Explore more about Astawan" data-hi="अस्तावन के बारे में और जानें">Explore more about Astawan</h2><p data-en="Discover local information, community updates and businesses." data-hi="स्थानीय जानकारी, सामुदायिक खबरें और व्यवसाय देखें।">Discover local information, community updates and businesses.</p><a class="button button-primary" href="/astawan/" data-en="Back to Astawan Local Hub" data-hi="अस्तावन लोकल हब पर वापस जाएँ">Back to Astawan Local Hub</a></section>
</div></section>
</main>${footer}</body></html>`;
}

// ------------------------------------------------------------------ hub page
function topicGrid(topics, articles = []) {
  return "\n" + topics.map((t, i) => {
    const name = String(t.name).trim();
    const count = articles.filter(post => String(post.category || "").trim() === name).length;
    const nameHtml = bilingualText("strong", name, t.name_hi);
    const descHtml = String(t.description || "").trim() ? bilingualText("small", t.description, t.description_hi) : "";
    const countHtml = count
      ? bilingual("em", `${count} ${count === 1 ? "article" : "articles"}`, `${count} लेख`)
      : bilingual("em", "Coming soon", "जल्द आएगा");
    const number = `<span>${String(i + 1).padStart(2, "0")}</span>`;
    return count
      ? `        <a href="#astawanArticles" data-category-link="${escapeHtml(name)}">${number}${nameHtml}${descHtml}${countHtml}</a>`
      : `        <div class="astawan-topic-empty">${number}${nameHtml}${descHtml}${countHtml}</div>`;
  }).join("\n") + "\n      ";
}

function listCards(articles) {
  if (!articles.length) return '<p class="astawan-empty">Astawan articles will appear here soon.</p>';
  return articles.map(post => {
    const image = post.image
      ? renderPicture({ src: post.image, alt: post.image_alt || post.title, sizes: SIZES.articleCard, loading: "lazy" })
      : "";
    const meta = `<span>${escapeHtml(formatDate(post.date, "en"))}</span>${post.author ? `<span>${escapeHtml(post.author)}</span>` : ""}`;
    return `<article class="astawan-article-card">${image}<div class="astawan-article-copy">${bilingualText("p", post.category || "Astawan", post.category_hi, 'class="astawan-article-category"')}<h3><a href="/astawan/${encodeURIComponent(post.slug)}/">${bilingualText("span", post.title, post.title_hi)}</a></h3>${bilingualText("p", post.description || "", post.description_hi)}<div class="astawan-article-meta">${meta}</div></div></article>`;
  }).join("");
}

function featuredCard(post) {
  if (!post) return "";
  const url = `/astawan/${encodeURIComponent(post.slug)}/`;
  const image = post.image
    ? renderPicture({ src: post.image, alt: post.image_alt || post.title, sizes: SIZES.blogCard, loading: "lazy" })
    : "";
  return `<article class="astawan-featured">${image}<div class="astawan-featured-copy"><p class="astawan-article-category">${bilingual("span", "Featured · ", "विशेष · ")}${bilingualText("span", post.category || "Astawan", post.category_hi)}</p><h3><a href="${url}">${bilingualText("span", post.title, post.title_hi)}</a></h3>${bilingualText("p", post.description || "", post.description_hi)}<p class="article-more"><a class="inline-link" href="${url}">${bilingual("span", "Read the story", "पूरी खबर पढ़ें")}${icon("arrow-right")}</a></p></div></article>`;
}

function staticPagination(page, totalPages) {
  if (totalPages <= 1) return "";
  const urlFor = n => (n === 1 ? "/astawan/" : `/astawan/page/${n}/`);
  const prev = page > 1
    ? `<a href="${urlFor(page - 1)}">${icon("chevron-left")}${bilingual("span", "Previous", "पिछला")}</a>`
    : `<span class="is-disabled" aria-disabled="true">${icon("chevron-left")}${bilingual("span", "Previous", "पिछला")}</span>`;
  const next = page < totalPages
    ? `<a href="${urlFor(page + 1)}">${bilingual("span", "Next", "अगला")}${icon("chevron-right")}</a>`
    : `<span class="is-disabled" aria-disabled="true">${bilingual("span", "Next", "अगला")}${icon("chevron-right")}</span>`;
  return `${prev}<span class="catalog-page-number">${bilingual("span", `Page ${page} of ${totalPages}`, `पृष्ठ ${page} / ${totalPages}`)}</span>${next}`;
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
  url: `/astawan/${post.slug}/`,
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

if (!fs.existsSync(LANDING_TEMPLATE)) throw new Error("Missing astawan.html landing template");
const topics = readCategories("astawan").sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999) || String(a.name).localeCompare(String(b.name)));
const rawLanding = fs.readFileSync(LANDING_TEMPLATE, "utf8");
const lead = articles.find(post => post.featured);
const rest = articles.filter(post => post !== lead);
const totalPages = Math.max(1, Math.ceil(rest.length / ARTICLE_PAGE_SIZE));

function renderLanding(pageNum) {
  const start = (pageNum - 1) * ARTICLE_PAGE_SIZE;
  const slice = rest.slice(start, start + ARTICLE_PAGE_SIZE);
  let html = rawLanding;
  if (topics.length) html = fillRegion(html, "astawan-topics", topicGrid(topics, articles));
  html = fillRegion(html, "astawan-featured", pageNum === 1 ? featuredCard(lead) : "");
  html = fillRegion(html, "astawan-list", lead && articles.length === 1 ? "" : listCards(slice));
  html = fillRegion(html, "astawan-pagination", staticPagination(pageNum, totalPages));
  if (html.includes("<!-- kisan:list-structured-data -->")) {
    const canon = pageNum === 1 ? `${SITE_URL}/astawan/` : `${SITE_URL}/astawan/page/${pageNum}/`;
    const listItems = (pageNum === 1 && lead ? [lead, ...slice] : slice).map(p => ({ name: p.title, url: `${SITE_URL}/astawan/${p.slug}/` }));
    const ld = collectionStructuredData({ settings: SETTINGS, canonical: canon, name: `Astawan Local Hub | ${SETTINGS.name}`, items: listItems }) +
      breadcrumbStructuredData([{ name: "Home", url: `${SITE_URL}/` }, { name: "Astawan", url: `${SITE_URL}/astawan/` }]);
    html = fillRegion(html, "list-structured-data", ld);
  }
  if (pageNum > 1) html = withCanonicalAndTitle(html, `${SITE_URL}/astawan/page/${pageNum}/`, ` – Page ${pageNum}`);
  return html;
}

const landing = renderLanding(1);
fs.writeFileSync(LANDING_TEMPLATE, landing);

fs.rmSync(path.join(OUTPUT_DIR, "page"), { recursive: true, force: true });
fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUTPUT_DIR, "index.html"), landing);
for (let p = 2; p <= totalPages; p++) {
  const dir = path.join(OUTPUT_DIR, "page", String(p));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), renderLanding(p));
}

const header = renderHeader("astawan");
const footer = renderFooter();
const products = readProducts();
const allBySection = {
  blog: publishedArticles("blog").articles,
  schemes: publishedArticles("schemes").articles,
  astawan: articles
};
for (const post of articles) {
  const directory = path.join(OUTPUT_DIR, safeSlug(post.slug));
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, "index.html"), buildArticlePage(post, { header, footer, articles, products, allBySection }));
}
console.log(`Generated Astawan hub (${topics.length} topics, ${totalPages} page(s)) and ${articles.length} article pages.`);

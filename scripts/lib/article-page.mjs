// Shared building blocks for article pages (blog: /blog/<slug>/, Astawan: /astawan/<slug>/).
//
// Everything a reader or a search engine needs is in the initial HTML: title,
// summary, author, dates, sources and the full article text (rendered by
// scripts/lib/markdown.mjs). Structured data (JSON-LD) is built only from what is
// visible on the page.
import { escapeHtml, markdownToHtml, wordCount } from "./markdown.mjs";
import { absoluteUrl } from "./settings.mjs";
import { contentType } from "./articles.mjs";

const blank = v => v === undefined || v === null || (typeof v === "string" && !v.trim());
const str = v => (blank(v) ? "" : String(v).trim());
const json = data => JSON.stringify(data).replace(/</g, "\\u003c");

// ------------------------------------------------------------------ text helpers
/**
 * One element in two languages. If there is no different Hindi text, a single
 * element is written (no hidden duplicate). Uses the site-wide switch
 * (script.js toggles [data-language-content]).
 */
export function bilingual(tag, en, hi, attrs = "") {
  const a = attrs ? " " + attrs : "";
  if (blank(hi) || str(hi) === str(en)) return `<${tag}${a}>${en}</${tag}>`;
  return `<${tag}${a}><span data-language-content="en">${en}</span><span data-language-content="hi" lang="hi" hidden>${hi}</span></${tag}>`;
}
/** Same, for text that must be escaped. */
export const bilingualText = (tag, en, hi, attrs) => bilingual(tag, escapeHtml(str(en)), blank(hi) ? "" : escapeHtml(str(hi)), attrs);

export function formatDate(iso, lang = "en") {
  const value = str(iso);
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
  const date = new Date(value.slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: lang === "hi" ? "long" : "short", year: "numeric", timeZone: "UTC" }).format(date);
}

export const readingMinutes = markdown => Math.max(1, Math.ceil(wordCount(markdown) / 200));

/** A Hindi body counts as complete when it is at least a quarter of the English length. */
export function hindiStatus(article) {
  const en = wordCount(article.content || ""), hi = wordCount(article.content_hi || "");
  if (!hi) return "missing";
  if (en && hi < en * 0.25) return "partial";
  return "complete";
}

/**
 * The article text in both languages:
 *  - complete Hindi: two blocks, switched by the language button;
 *  - partial Hindi: both blocks; the Hindi one starts with a note that the full article is in English;
 *  - no Hindi: one English block (no hidden copy) and a note shown only in Hindi mode.
 */
export function articleBody(article, cls) {
  const en = markdownToHtml(article.content || "") || "<p>Article content will be added soon.</p>";
  const status = hindiStatus(article);
  if (status === "missing") {
    return `<p class="article-language-note" data-language-content="hi" lang="hi" hidden>यह लेख अभी केवल अंग्रेज़ी में उपलब्ध है।</p>
<article class="${cls}">${en}</article>`;
  }
  const hi = markdownToHtml(article.content_hi);
  const note = status === "partial" ? `<p class="article-language-note" lang="hi">इस लेख का पूरा संस्करण अभी अंग्रेज़ी में है। अंग्रेज़ी में पढ़ने के लिए ऊपर भाषा बदलें।</p>\n` : "";
  return `<article class="${cls}"><div data-language-content="en">${en}</div><div data-language-content="hi" lang="hi" hidden>${note}${hi}</div></article>`;
}

// ------------------------------------------------------------------ visible blocks
export function metaLine(article, { cls, typeLabel } = {}) {
  const parts = [];
  const date = str(article.date), updated = str(article.updated_date);
  if (date) parts.push(`<span>${bilingualText("time", formatDate(date, "en"), formatDate(date, "hi"), `datetime="${escapeHtml(date)}"`)}</span>`);
  if (updated && updated !== date) parts.push(`<span>${bilingual("span", `Updated ${escapeHtml(formatDate(updated, "en"))}`, `अपडेट: ${escapeHtml(formatDate(updated, "hi"))}`)}</span>`);
  if (article.author) parts.push(`<span>${bilingual("span", `By ${escapeHtml(article.author)}`, `लेखक: ${escapeHtml(article.author)}`)}</span>`);
  else parts.push(`<span>${bilingual("span", "By The Kisan Store", "द किसान स्टोर")}</span>`);
  if (typeLabel) parts.push(`<span>${bilingual("span", escapeHtml(typeLabel.en), escapeHtml(typeLabel.hi))}</span>`);
  if (article.content) parts.push(`<span>${bilingual("span", `${readingMinutes(article.content)} min read`, `${readingMinutes(article.content_hi || article.content)} मिनट पढ़ने का समय`)}</span>`);
  return `<div class="${cls}">${parts.join("")}</div>`;
}

export function sourcesBlock(article, cls) {
  const sources = (article.sources || []).filter(s => s && str(s.name));
  if (!sources.length) return "";
  const items = sources.map(s => {
    const name = escapeHtml(str(s.name));
    const url = /^https?:\/\//.test(str(s.url)) ? escapeHtml(str(s.url)) : "";
    const checked = str(s.checked) ? ` <span class="article-source-date">(${bilingual("span", `checked ${escapeHtml(formatDate(s.checked, "en"))}`, `${escapeHtml(formatDate(s.checked, "hi"))} को देखा गया`)})</span>` : "";
    return `<li>${url ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>` : name}${checked}</li>`;
  });
  return `<section class="${cls}" aria-labelledby="article-sources-title">${bilingual("h2", "Sources", "स्रोत", 'id="article-sources-title"')}<ul>${items.join("")}</ul></section>`;
}

/** Contextual links to articles in the other two streams sharing products or tags. */
export function crossStreamLinks(article, currentSection, allBySection) {
  if (!allBySection) return "";
  const myProds = new Set(article.related_products || []);
  const myTags = new Set((article.tags || []).map(t => String(t).toLowerCase().trim()).filter(Boolean));
  const candidates = [];
  for (const [section, list] of Object.entries(allBySection)) {
    if (section === currentSection || !Array.isArray(list)) continue;
    for (const other of list) {
      let score = 0;
      for (const p of other.related_products || []) if (myProds.has(p)) score += 3;
      for (const t of other.tags || []) {
        const tl = String(t).toLowerCase().trim();
        if (tl && myTags.has(tl)) score += 2;
      }
      if (score > 0) candidates.push({ section, other, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score || String(b.other.date || "").localeCompare(String(a.other.date || "")) || a.other.slug.localeCompare(b.other.slug));
  const picked = candidates.slice(0, 3);
  if (!picked.length) return "";
  const links = picked.map(({ section, other }) =>
    `<li><a href="/${encodeURIComponent(section)}/${encodeURIComponent(other.slug)}/">${bilingualText("span", other.title, other.title_hi)}</a></li>`
  ).join("");
  return `${bilingual("h2", "Related guides & schemes", "संबंधित गाइड और योजनाएँ")}<ul class="article-related-list">${links}</ul>`;
}

/** Links to related articles (chosen in the CMS, else the newest in the same category) and products. */
export function relatedBlock(article, { articles, products, urlPrefix, cls, heading, section = "", allBySection = null }) {
  const bySlug = new Map(articles.map(a => [a.slug, a]));
  let picked = (article.related_articles || []).map(s => bySlug.get(s)).filter(Boolean);
  if (picked.length < 3) {
    const seen = new Set([article.slug, ...picked.map(a => a.slug)]);
    for (const a of articles) {
      if (picked.length >= 3) break;
      if (!seen.has(a.slug) && a.category === article.category) { picked.push(a); seen.add(a.slug); }
    }
    for (const a of articles) {
      if (picked.length >= 3) break;
      if (!seen.has(a.slug)) { picked.push(a); seen.add(a.slug); }
    }
  }
  const productBySlug = new Map((products || []).map(p => [p.slug, p]));
  const relatedProducts = (article.related_products || []).map(s => productBySlug.get(s)).filter(Boolean);
  const crossHtml = crossStreamLinks(article, section, allBySection);
  if (!picked.length && !relatedProducts.length && !crossHtml) return "";
  const articleLinks = picked.map(a => `<li><a href="${urlPrefix}${encodeURIComponent(a.slug)}/">${bilingualText("span", a.title, a.title_hi)}</a></li>`).join("");
  const productLinks = relatedProducts.map(p => `<li><a href="/products/${encodeURIComponent(p.slug)}/">${bilingualText("span", p.name, p.name_hi)}</a></li>`).join("");
  return `<section class="${cls}">
${articleLinks ? `${bilingual("h2", heading.en, heading.hi)}<ul class="article-related-list">${articleLinks}</ul>` : ""}
${crossHtml}
${productLinks ? `${bilingual("h2", "Related products", "संबंधित उत्पाद")}<ul class="article-related-list">${productLinks}</ul>` : ""}
</section>`;
}

// ------------------------------------------------------------------ head and structured data
export function headTags({ settings, title, description, canonical, image, imageAlt, article, section }) {
  const shareImage = image ? absoluteUrl(settings, image) : absoluteUrl(settings, settings.seo.defaultShareImage);
  const tags = (article.tags || []).map(t => `<meta property="article:tag" content="${escapeHtml(t)}">`).join("");
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<meta name="robots" content="index, follow, max-image-preview:large">`,
    `<link rel="canonical" href="${escapeHtml(canonical)}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:site_name" content="${escapeHtml(settings.name)}">`,
    `<meta property="og:locale" content="en_IN">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:url" content="${escapeHtml(canonical)}">`,
    shareImage ? `<meta property="og:image" content="${escapeHtml(shareImage)}">` : "",
    shareImage && imageAlt ? `<meta property="og:image:alt" content="${escapeHtml(imageAlt)}">` : "",
    `<meta property="article:published_time" content="${escapeHtml(str(article.date))}">`,
    `<meta property="article:modified_time" content="${escapeHtml(str(article.updated_date) || str(article.date))}">`,
    section ? `<meta property="article:section" content="${escapeHtml(section)}">` : "",
    tags,
    `<link rel="alternate" type="application/atom+xml" title="${escapeHtml(settings.name)}" href="${escapeHtml(settings.siteUrl)}/feed.xml">`,
    `<meta name="twitter:card" content="${escapeHtml(settings.seo.twitterCard)}">`
  ].filter(Boolean).join("\n");
}

/** Article / BlogPosting / NewsArticle, built only from visible page content. */
export function articleStructuredData({ settings, article, canonical, schemaType, section, description }) {
  const store = `${settings.siteUrl}/#store`;
  let author;
  if (article.author_slug === "the-kisan-store-desk") {
    author = {
      "@type": "Organization",
      name: article.author,
      url: `${settings.siteUrl}/about.html`,
      parentOrganization: { "@id": store }
    };
  } else if (article.author_slug === "hitendra-yadav") {
    author = {
      "@type": "Person",
      "@id": `${settings.siteUrl}/about.html#owner`,
      name: article.author,
      url: `${settings.siteUrl}/about.html`,
      ...(article.author_info?.role ? { jobTitle: article.author_info.role } : {}),
      worksFor: { "@id": store }
    };
  } else if (article.author) {
    author = { "@type": "Person", name: article.author, ...(article.author_info?.role ? { jobTitle: article.author_info.role } : {}) };
  } else {
    author = { "@type": "Organization", "@id": store, name: settings.name };
  }
  const citations = (article.sources || []).filter(s => str(s.name) && /^https?:\/\//.test(str(s.url))).map(s => ({ "@type": "CreativeWork", name: str(s.name), url: str(s.url) }));
  const languages = hindiStatus(article) === "missing" ? "en" : ["en", "hi"];
  const data = {
    "@context": "https://schema.org",
    "@type": schemaType,
    "@id": `${canonical}#article`,
    headline: str(article.title).slice(0, 110),
    description,
    image: article.image ? [absoluteUrl(settings, article.image)] : undefined,
    datePublished: str(article.date) || undefined,
    dateModified: str(article.updated_date) || str(article.date) || undefined,
    author,
    publisher: {
      "@type": "Organization",
      "@id": store,
      name: settings.name,
      ...(settings.logo ? { logo: { "@type": "ImageObject", url: absoluteUrl(settings, settings.logo) } } : {})
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
    isPartOf: { "@id": `${settings.siteUrl}/#website` },
    articleSection: section || undefined,
    keywords: (article.tags || []).length ? article.tags.join(", ") : undefined,
    inLanguage: languages,
    citation: citations.length ? citations : undefined
  };
  return `<script type="application/ld+json">${json(JSON.parse(JSON.stringify(data)))}</script>`;
}

export function collectionStructuredData({ settings, canonical, name, description, items }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${canonical}#page`,
    url: canonical,
    name,
    description: description || undefined,
    inLanguage: ["en", "hi"],
    isPartOf: { "@id": `${settings.siteUrl}/#website` },
    about: { "@id": `${settings.siteUrl}/#store` },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: items.length,
      itemListElement: items.map((item, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: item.name,
        url: item.url
      }))
    }
  };
  return `<script type="application/ld+json">${json(JSON.parse(JSON.stringify(data)))}</script>`;
}

export function breadcrumbStructuredData(items) {
  return `<script type="application/ld+json">${json({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, item: item.url }))
  })}</script>`;
}

/** Astawan content type label and schema type. */
export function astawanType(article) {
  const type = contentType(article.content_type);
  return type ? { label: { en: type.en, hi: type.hi }, schema: type.schema } : { label: null, schema: "Article" };
}

// ------------------------------------------------------------------ marker regions
/** Replace the content between <!-- kisan:NAME --> and <!-- /kisan:NAME --> (markers kept). */
export function fillRegion(html, name, content) {
  const re = new RegExp(`(<!-- kisan:${name} -->)[\\s\\S]*?(<!-- /kisan:${name} -->)`);
  if (!re.test(html)) throw new Error(`Marker <!-- kisan:${name} --> not found.`);
  return html.replace(re, (m, open, close) => `${open}${content}${close}`);
}

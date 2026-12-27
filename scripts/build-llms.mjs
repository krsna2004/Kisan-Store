// /llms.txt: a short plain-text overview of the store for AI tools.
//
// llms.txt is a proposed, optional convention (https://llmstxt.org/). Some AI
// tools read it, many do not; it does not affect Google ranking. Every line
// here comes from Business Information, the Homepage and Page Titles settings
// and published content. Nothing is written by hand, so it never states
// anything the website itself does not.
import fs from "node:fs";
import { loadSettings } from "./lib/settings.mjs";
import { loadHomepage, loadPageSeo, PAGE_KEYS, PAGE_LABELS } from "./lib/homepage.mjs";
import { publishedArticles } from "./lib/articles.mjs";
import { readProducts, namedProducts, productSlug } from "./lib/content.mjs";
import { markdownToPlainText } from "./lib/markdown.mjs";

const str = v => (v === undefined || v === null ? "" : String(v).replace(/\s+/g, " ").trim());
const short = (text, max = 200) => {
  // Product descriptions may be Markdown: leave out headings, keep the text.
  const body = String(text || "").split(/\n/).filter(l => !/^\s*#/.test(l)).join("\n");
  const t = str(markdownToPlainText(body));
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("। "));
  return end > 60 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, "") + "…";
};
const item = (title, url, text) => `- [${str(title)}](${url})${str(text) ? `: ${short(text)}` : ""}`;

// Page URL of each hand-written page, in the order of the site menu.
const PAGE_URLS = {
  "products.html": "/products.html", "trade-partners.html": "/trade-partners.html", "blog.html": "/blog.html",
  "schemes.html": "/schemes/", "astawan.html": "/astawan/", "media.html": "/media.html", "updates.html": "/updates.html",
  "contact.html": "/contact.html", "reviews.html": "/reviews.html", "about.html": "/about.html"
};

export function llmsText() {
  const s = loadSettings();
  const home = loadHomepage() || {};
  const pages = loadPageSeo() || {};
  const site = s.siteUrl;
  const lines = [`# ${s.name}`, "", `> ${str(s.description)}`, ""];

  const facts = [];
  if (s.alternateNames?.length) facts.push(`Also known as: ${s.alternateNames.join(", ")}.`);
  if (str(home.hero?.note)) facts.push(str(home.hero.note));
  if (facts.length) lines.push(...facts, "");

  lines.push("## Store details", "");
  lines.push(`- Address: ${s.address.full.en}`);
  lines.push(`- Opening hours: ${s.hours.long.en}`);
  lines.push(`- Phone: ${s.phone.display}`);
  lines.push(`- WhatsApp: ${s.whatsapp.url}`);
  if (s.email) lines.push(`- Email: ${s.email}`);
  if (s.mapUrl) lines.push(`- Map: ${s.mapUrl}`);
  if (s.areasServed?.length) lines.push(`- Areas served: ${s.areasServed.map(a => a.name).join(", ")}`);
  lines.push("", "## Main pages", "");
  lines.push(item("Home", `${site}/`, home.seo?.description));
  for (const [file, url] of Object.entries(PAGE_URLS)) {
    const p = pages[PAGE_KEYS[file]] || {};
    lines.push(item(PAGE_LABELS[PAGE_KEYS[file]].replace(/ page$| list$/, ""), site + url, p.description));
  }

  const products = namedProducts(readProducts());
  if (products.length) {
    lines.push("", "## Products", "");
    const byCategory = new Map();
    for (const p of products) {
      const c = str(p.category) || "Other";
      if (!byCategory.has(c)) byCategory.set(c, []);
      byCategory.get(c).push(p);
    }
    for (const [category, list] of byCategory) {
      lines.push(`### ${category}`, "");
      for (const p of list) lines.push(item(p.brand ? `${p.name} (${str(p.brand)})` : p.name, `${site}/products/${productSlug(p)}/`, p.description));
      lines.push("");
    }
    lines.pop();
  }

  const guides = publishedArticles("blog").articles;
  if (guides.length) {
    lines.push("", "## Buying guides", "");
    for (const g of guides) lines.push(item(g.title, `${site}/blog/${g.slug}/`, g.description));
  }
  const schemes = publishedArticles("schemes").articles;
  if (schemes.length) {
    lines.push("", "## Government schemes", "");
    for (const sc of schemes) lines.push(item(sc.title, `${site}/schemes/${sc.slug}/`, sc.description));
  }
  const local = publishedArticles("astawan").articles;
  if (local.length) {
    lines.push("", "## Astawan local information", "");
    for (const a of local) lines.push(item(a.title, `${site}/astawan/${a.slug}/`, a.description));
  }
  lines.push(
    "",
    "## Optional",
    "",
    `- [Full plain-text knowledge base](${site}/llms-full.txt): complete product specifications, guides, verified schemes and local updates`,
    `- [Atom feed](${site}/feed.xml): recently published and updated guides, schemes and local updates`,
    `- [Sitemap](${site}/sitemap.xml): every page of the website`,
    ""
  );
  return lines.join("\n");
}

const fullText = body => String(body || "").replace(/\r\n?/g, "\n").split("\n").map(l => l.trimEnd()).join("\n").trim();

/** Complete plain-text knowledge base for AI tools, built strictly from published content. */
export function llmsFullText() {
  const s = loadSettings();
  const site = s.siteUrl;
  const lines = [`# ${s.name} — Full Reference`, "", `> ${str(s.description)}`, ""];
  if (s.alternateNames?.length) lines.push(`Also known as: ${s.alternateNames.join(", ")}.`, "");

  lines.push("## Store details", "");
  lines.push(`- Website: ${site}/`);
  lines.push(`- Address: ${s.address.full.en}`);
  lines.push(`- Opening hours: ${s.hours.long.en}`);
  lines.push(`- Phone: ${s.phone.display}`);
  lines.push(`- WhatsApp: ${s.whatsapp.url}`);
  if (s.email) lines.push(`- Email: ${s.email}`);
  if (s.mapUrl) lines.push(`- Map: ${s.mapUrl}`);
  if (s.areasServed?.length) lines.push(`- Areas served: ${s.areasServed.map(a => a.name).join(", ")}`);

  const products = namedProducts(readProducts());
  if (products.length) {
    lines.push("", "## Products", "");
    for (const p of products) {
      const slug = productSlug(p);
      lines.push(`### ${str(p.name)}`, "");
      lines.push(`URL: ${site}/products/${slug}/`);
      if (str(p.category)) lines.push(`Category: ${str(p.category)}`);
      if (str(p.brand)) lines.push(`Brand: ${str(p.brand)}`);
      const priceNum = Number(p.price);
      if (p.price !== undefined && p.price !== null && String(p.price).trim() !== "" && Number.isFinite(priceNum) && priceNum > 0) {
        lines.push(`Price: ₹${priceNum.toFixed(2)} INR`);
      }
      if (Array.isArray(p.specifications) && p.specifications.length) {
        lines.push("Specifications:");
        for (const row of p.specifications) {
          if (row && str(row.label) && str(row.value)) lines.push(`- ${str(row.label)}: ${str(row.value)}`);
        }
      }
      const desc = fullText(markdownToPlainText(p.description || ""));
      if (desc) lines.push("", desc);
      lines.push("");
    }
  }

  const sections = [
    ["blog", "Buying Guides"],
    ["schemes", "Government Schemes"],
    ["astawan", "Astawan Local Information"]
  ];
  for (const [section, heading] of sections) {
    const list = publishedArticles(section).articles;
    if (!list.length) continue;
    lines.push(`## ${heading}`, "");
    for (const a of list) {
      lines.push(`### ${str(a.title)}`, "");
      lines.push(`URL: ${site}/${section}/${a.slug}/`);
      if (str(a.category)) lines.push(`Category: ${str(a.category)}`);
      if (str(a.date)) lines.push(`Published: ${str(a.date)}`);
      if (str(a.updated_date)) lines.push(`Updated: ${str(a.updated_date)}`);
      if (str(a.author)) lines.push(`Author: ${str(a.author)}`);
      if (str(a.description)) lines.push(`Summary: ${str(a.description)}`);
      const body = fullText(markdownToPlainText(a.content || ""));
      if (body) lines.push("", body);
      const sources = (a.sources || []).filter(src => src && str(src.name) && /^https?:\/\//.test(str(src.url)));
      if (sources.length) {
        lines.push("", "Sources:");
        for (const src of sources) {
          const checked = str(src.checked) ? ` (checked ${str(src.checked)})` : "";
          lines.push(`- ${str(src.name)}: ${str(src.url)}${checked}`);
        }
      }
      lines.push("");
    }
  }
  return lines.join("\n").trimEnd() + "\n";
}

export function writeLlms(file = "llms.txt") {
  const text = llmsText();
  fs.writeFileSync(file, text, "utf8");
  return text;
}

export function writeLlmsFull(file = "llms-full.txt") {
  const text = llmsFullText();
  fs.writeFileSync(file, text, "utf8");
  return text;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  writeLlms();
  writeLlmsFull();
}

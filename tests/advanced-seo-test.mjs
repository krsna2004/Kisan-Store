// Read-only gate for advanced SEO invariants across the built website:
//   1. Zero orphan sitemap URLs (>= 2 incoming internal links from other pages)
//   2. Zero duplicate <title> or <meta name="description"> across sitemap URLs
//   3. Discover, Open Graph & Atom feed parity on every sitemap page
//   4. Connected Schema.org entity graph (@id integrity, no FAQPage/HowTo)
//   5. Bilingual /hi/ quality & reciprocal hreflang in HTML and sitemap.xml
//   6. feed.xml validity, llms-full.txt coverage, draft exclusion & IndexNow dry-run
//
// Usage: node tests/advanced-seo-test.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadSettings } from "../scripts/lib/settings.mjs";
import { publishedArticles, SECTIONS } from "../scripts/lib/articles.mjs";
import { readProducts, namedProducts, productSlug } from "../scripts/lib/content.mjs";
import { hindiStatus } from "../scripts/lib/article-page.mjs";

const SETTINGS = loadSettings();
const SITE = SETTINGS.siteUrl;
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const problems = [];
let checks = 0;
const expect = (cond, msg) => { checks++; if (!cond) problems.push(msg); };
const decode = s => String(s || "")
  .replace(/&amp;/g, "&")
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'");
const normText = s => decode(s).replace(/\s+/g, " ").trim();
const hasDevanagari = s => /[\u0900-\u097F]/.test(String(s || ""));

function fileFor(url) {
  let p = String(url || "");
  if (p.startsWith(SITE)) p = p.slice(SITE.length);
  p = p.split(/[?#]/)[0];
  try { p = decodeURIComponent(p); } catch { /* keep raw */ }
  p = p.replace(/^\/+/, "");
  if (!p) return fs.existsSync("index.html") ? "index.html" : null;
  if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  const idx = path.join(p, "index.html");
  if (fs.existsSync(idx) && fs.statSync(idx).isFile()) return idx;
  return null;
}

const MIRROR_TO_CANONICAL = new Map([
  ["/index.html", "/"],
  ["/products/index.html", "/products.html"],
  ["/blog/index.html", "/blog.html"],
  ["/schemes.html", "/schemes/"],
  ["/astawan.html", "/astawan/"]
]);

function normalizeSiteUrl(href, pageUrl) {
  const raw = decode(href).trim();
  if (!raw || /^(#|mailto:|tel:|javascript:|data:)/i.test(raw)) return null;
  let u;
  try { u = new URL(raw, pageUrl); } catch { return null; }
  if (u.origin !== SITE) return null;
  let p = u.pathname;
  if (MIRROR_TO_CANONICAL.has(p)) p = MIRROR_TO_CANONICAL.get(p);
  else if (p.endsWith("/index.html")) p = p.slice(0, -"index.html".length);
  return SITE + p;
}

function parseHeadMeta(html) {
  const headEnd = html.search(/<\/head>/i);
  const head = (headEnd >= 0 ? html.slice(0, headEnd) : html).replace(/<script[\s\S]*?<\/script>/gi, "");
  const titleMatch = head.match(/<title>([\s\S]*?)<\/title>/i);
  const metaContent = (attrName, value) => {
    const m1 = head.match(new RegExp(`<meta\\s+[^>]*${attrName}="${escRe(value)}"[^>]*content="([^"]*)"`, "i"));
    const m2 = head.match(new RegExp(`<meta\\s+[^>]*content="([^"]*)"[^>]*${attrName}="${escRe(value)}"`, "i"));
    return m1 ? decode(m1[1]) : (m2 ? decode(m2[1]) : null);
  };
  const canonical = (head.match(/<link\s+[^>]*rel="canonical"[^>]*href="([^"]*)"/i) || [])[1] || null;
  const hreflangs = [];
  for (const m of head.matchAll(/<link\s+[^>]*rel="alternate"[^>]*hreflang="([^"]*)"[^>]*href="([^"]*)"[^>]*>/gi)) {
    hreflangs.push({ hreflang: m[1], href: decode(m[2]) });
  }
  const hasAtomFeed = new RegExp(`<link\\s+[^>]*rel="alternate"[^>]*type="application/atom\\+xml"[^>]*href="${escRe(SITE)}/feed\\.xml"`, "i").test(head);
  return {
    title: titleMatch ? normText(titleMatch[1]) : "",
    description: metaContent("name", "description") || "",
    robots: metaContent("name", "robots") || "",
    ogLocale: metaContent("property", "og:locale") || "",
    ogImage: metaContent("property", "og:image") || "",
    canonical: canonical ? decode(canonical) : "",
    hreflangs,
    hasAtomFeed
  };
}

function parseJsonLd(html) {
  const items = [];
  const parseErrors = [];
  for (const m of html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)) {
    try { items.push(JSON.parse(m[1])); } catch (e) { parseErrors.push(e.message); }
  }
  return { items, parseErrors };
}

function draftSlugs() {
  const slugs = new Set();
  for (const sec of Object.values(SECTIONS)) {
    if (!fs.existsSync(sec.dir)) continue;
    for (const f of fs.readdirSync(sec.dir).filter(x => x.endsWith(".json"))) {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(sec.dir, f), "utf8"));
        if (String(data.status || "").trim() !== "Published" && data.slug) slugs.add(String(data.slug).trim());
      } catch { /* ignore */ }
    }
  }
  return [...slugs];
}

// ------------------------------------------------------------------ Parse sitemap.xml
expect(fs.existsSync("sitemap.xml"), "sitemap.xml missing");
const sitemapXml = fs.readFileSync("sitemap.xml", "utf8");
const sitemapEntries = [];
for (const m of sitemapXml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
  const body = m[1];
  const loc = (body.match(/<loc>([^<]+)<\/loc>/) || [])[1];
  if (!loc) continue;
  const lastmod = (body.match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1] || "";
  const alts = [...body.matchAll(/<xhtml:link\s+rel="alternate"\s+hreflang="([^"]+)"\s+href="([^"]+)"\s*\/>/g)]
    .map(a => ({ hreflang: a[1], href: decode(a[2]) }));
  const image = (body.match(/<image:loc>([^<]+)<\/image:loc>/) || [])[1] || "";
  const imageTitle = (body.match(/<image:title>([^<]*)<\/image:title>/) || [])[1] || "";
  sitemapEntries.push({ loc: decode(loc), lastmod, alts, image: decode(image), imageTitle: decode(imageTitle) });
}
const sitemapByLoc = new Map(sitemapEntries.map(e => [e.loc, e]));
expect(sitemapEntries.length > 0, "sitemap.xml contains no URLs");

// Published content catalogs
const pubBySection = {
  blog: publishedArticles("blog").articles,
  schemes: publishedArticles("schemes").articles,
  astawan: publishedArticles("astawan").articles
};
const articleByUrl = new Map();
for (const [sec, list] of Object.entries(pubBySection)) {
  for (const a of list) articleByUrl.set(`${SITE}/${sec}/${a.slug}/`, { ...a, _section: sec });
}
const products = namedProducts(readProducts());
const activeProductCatSlugs = new Set(
  sitemapEntries.map(e => e.loc.match(new RegExp(`^${escRe(SITE)}/products/category/([^/]+)/$`))?.[1]).filter(Boolean)
);
const productByUrl = new Map(products.map(p => [`${SITE}/products/${productSlug(p)}/`, p]));

// ------------------------------------------------------------------ 1–5. Per-page checks
const incomingLinks = new Map(sitemapEntries.map(e => [e.loc, new Set()]));
const titleOwners = new Map();
const descOwners = new Map();
const enArticleRe = new RegExp(`^${escRe(SITE)}/(blog|schemes|astawan)/[^/]+/$`);
const hiArticleRe = new RegExp(`^${escRe(SITE)}/hi/(blog|schemes|astawan)/[^/]+/$`);
const productRe = new RegExp(`^${escRe(SITE)}/products/[^/]+/$`);
const hubOrCatRe = new RegExp(`^${escRe(SITE)}(?:/hi)?/(?:products\\.html|products/?|blog\\.html|blog/?|schemes/?|astawan/?|products/category/[^/]+/|blog/category/[^/]+/|schemes/category/[^/]+/)$`);

for (const entry of sitemapEntries) {
  const file = fileFor(entry.loc);
  expect(!!file, `${entry.loc}: built file not found`);
  if (!file) continue;
  const html = fs.readFileSync(file, "utf8");
  const isHi = entry.loc.startsWith(`${SITE}/hi/`);
  const meta = parseHeadMeta(html);

  // 1. Collect outgoing internal links
  for (const m of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/gi)) {
    const target = normalizeSiteUrl(m[1], entry.loc);
    if (target && target !== entry.loc && incomingLinks.has(target)) {
      incomingLinks.get(target).add(entry.loc);
    }
  }

  // 2. Unique title & meta description
  expect(meta.title.length > 0, `${entry.loc}: empty <title>`);
  expect(meta.description.length > 0, `${entry.loc}: empty meta description`);
  if (meta.title) {
    if (!titleOwners.has(meta.title)) titleOwners.set(meta.title, []);
    titleOwners.get(meta.title).push(entry.loc);
  }
  if (meta.description) {
    if (!descOwners.has(meta.description)) descOwners.set(meta.description, []);
    descOwners.get(meta.description).push(entry.loc);
  }

  // 3. Discover, Open Graph & Atom feed parity
  expect(/max-image-preview:large/i.test(meta.robots), `${entry.loc}: missing max-image-preview:large in robots meta ("${meta.robots}")`);
  expect(isHi ? meta.ogLocale === "hi_IN" : meta.ogLocale === "en_IN", `${entry.loc}: og:locale is "${meta.ogLocale}", expected "${isHi ? "hi_IN" : "en_IN"}"`);
  expect(meta.ogImage.startsWith(`${SITE}/`), `${entry.loc}: missing or non-absolute og:image ("${meta.ogImage}")`);
  if (meta.ogImage.startsWith(`${SITE}/`)) {
    expect(!!fileFor(meta.ogImage), `${entry.loc}: og:image does not resolve locally (${meta.ogImage})`);
  }
  expect(meta.hasAtomFeed, `${entry.loc}: missing Atom feed <link rel="alternate" type="application/atom+xml" href="${SITE}/feed.xml">`);

  // 4. Schema.org entity graph
  const { items: schemas, parseErrors } = parseJsonLd(html);
  expect(parseErrors.length === 0, `${entry.loc}: invalid JSON-LD (${parseErrors.join("; ")})`);
  const utilityPage = new RegExp(`^${escRe(SITE)}/(?:trade-partners|media|updates|reviews)\\.html$`).test(entry.loc);
  if (!utilityPage) expect(schemas.length > 0, `${entry.loc}: missing JSON-LD structured data`);
  for (const s of schemas) {
    expect(s["@type"] !== "FAQPage" && s["@type"] !== "HowTo", `${entry.loc}: disallowed ${s["@type"]} JSON-LD`);
  }
  if (entry.loc === `${SITE}/`) {
    const store = schemas.find(s => s["@type"] === "HardwareStore");
    const website = schemas.find(s => s["@type"] === "WebSite");
    expect(store && store["@id"] === `${SITE}/#store`, `${entry.loc}: HardwareStore missing @id #store`);
    expect(store && store.founder?.["@id"] === `${SITE}/about.html#owner`, `${entry.loc}: HardwareStore founder.@id missing`);
    expect(website && website["@id"] === `${SITE}/#website`, `${entry.loc}: WebSite missing @id #website`);
    expect(website && website.publisher?.["@id"] === `${SITE}/#store`, `${entry.loc}: WebSite publisher.@id missing`);
  } else if (entry.loc === `${SITE}/about.html`) {
    const about = schemas.find(s => s["@type"] === "AboutPage");
    expect(about && about.mainEntity?.["@type"] === "Person" && about.mainEntity?.["@id"] === `${SITE}/about.html#owner`, `${entry.loc}: AboutPage mainEntity #owner Person missing`);
    expect(schemas.some(s => s["@type"] === "BreadcrumbList"), `${entry.loc}: BreadcrumbList missing`);
  } else if (entry.loc === `${SITE}/contact.html`) {
    const contact = schemas.find(s => s["@type"] === "ContactPage");
    expect(contact && contact.mainEntity?.["@id"] === `${SITE}/#store`, `${entry.loc}: ContactPage mainEntity.@id missing`);
    expect(schemas.some(s => s["@type"] === "BreadcrumbList"), `${entry.loc}: BreadcrumbList missing`);
  } else if (hubOrCatRe.test(entry.loc)) {
    const col = schemas.find(s => s["@type"] === "CollectionPage");
    expect(col && col.mainEntity?.["@type"] === "ItemList", `${entry.loc}: CollectionPage with ItemList missing`);
    expect(schemas.some(s => s["@type"] === "BreadcrumbList"), `${entry.loc}: BreadcrumbList missing`);
  } else if (productRe.test(entry.loc) && !entry.loc.includes("/category/")) {
    const prod = schemas.find(s => s["@type"] === "Product");
    const crumbs = schemas.find(s => s["@type"] === "BreadcrumbList");
    expect(prod && prod["@id"] === `${entry.loc}#product`, `${entry.loc}: Product @id #product missing`);
    expect(prod && prod.isPartOf?.["@id"] === `${SITE}/#website`, `${entry.loc}: Product isPartOf #website missing`);
    const pData = productByUrl.get(entry.loc);
    const catName = String(pData?.category || "").trim();
    const expectedCrumbs = catName && activeProductCatSlugs.has(catName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")) ? 4 : 3;
    expect(crumbs && Array.isArray(crumbs.itemListElement) && crumbs.itemListElement.length >= 3, `${entry.loc}: Product BreadcrumbList missing`);
    if (expectedCrumbs === 4 && crumbs) {
      expect(crumbs.itemListElement.length === 4, `${entry.loc}: expected 4-level product breadcrumb, got ${crumbs.itemListElement.length}`);
    }
  } else if (enArticleRe.test(entry.loc)) {
    const art = schemas.find(s => ["BlogPosting", "NewsArticle", "Article"].includes(s["@type"]));
    const aData = articleByUrl.get(entry.loc);
    expect(!!art, `${entry.loc}: article schema missing`);
    if (art && aData?.author_slug === "the-kisan-store-desk") {
      expect(art.author?.["@type"] === "Organization" && art.author?.parentOrganization?.["@id"] === `${SITE}/#store`, `${entry.loc}: desk author Organization link missing`);
    } else if (art && aData?.author_slug === "hitendra-yadav") {
      expect(art.author?.["@type"] === "Person" && art.author?.["@id"] === `${SITE}/about.html#owner` && art.author?.worksFor?.["@id"] === `${SITE}/#store`, `${entry.loc}: owner author Person #owner link missing`);
    }
  }

  // 5. Bilingual /hi/ & hreflang reciprocity
  if (isHi) {
    expect(/<html\s+[^>]*lang="hi"/i.test(html), `${entry.loc}: missing <html lang="hi">`);
    expect(meta.canonical === entry.loc, `${entry.loc}: non-self canonical "${meta.canonical}"`);
    expect(hasDevanagari(meta.title), `${entry.loc}: Hindi <title> lacks Devanagari ("${meta.title}")`);
    const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
    expect(h1 && hasDevanagari(h1[1].replace(/<[^>]+>/g, " ")), `${entry.loc}: Hindi <h1> lacks Devanagari`);
    for (const tag of html.matchAll(/<([a-z0-9]+)\b[^>]*\bdata-(?:language-content|copy)="(en|hi)"[^>]*>/gi)) {
      const hasHidden = /\bhidden\b/i.test(tag[0]);
      if (tag[2] === "hi") expect(!hasHidden, `${entry.loc}: Hindi block is hidden: ${tag[0].slice(0, 120)}`);
      if (tag[2] === "en") expect(hasHidden, `${entry.loc}: English block is not hidden on /hi/: ${tag[0].slice(0, 120)}`);
    }
    if (hiArticleRe.test(entry.loc)) {
      const enLoc = entry.loc.replace(`${SITE}/hi/`, `${SITE}/`);
      const aData = articleByUrl.get(enLoc);
      expect(aData && hindiStatus(aData) === "complete", `${entry.loc}: /hi/ article exists without complete Hindi body`);
    }
  }

  // Reciprocal hreflang check in HTML and sitemap.xml
  const htmlAltMap = new Map(meta.hreflangs.map(h => [h.hreflang, h.href]));
  const xmlAltMap = new Map(entry.alts.map(a => [a.hreflang, a.href]));
  if (meta.hreflangs.length || entry.alts.length || isHi) {
    for (const code of ["en-IN", "hi-IN", "x-default"]) {
      expect(htmlAltMap.has(code), `${entry.loc}: HTML missing hreflang="${code}"`);
      expect(xmlAltMap.has(code), `${entry.loc}: sitemap missing xhtml:link hreflang="${code}"`);
      if (htmlAltMap.has(code) && xmlAltMap.has(code)) {
        expect(htmlAltMap.get(code) === xmlAltMap.get(code), `${entry.loc}: hreflang="${code}" mismatch between HTML and sitemap`);
      }
    }
    const partner = isHi ? htmlAltMap.get("en-IN") : htmlAltMap.get("hi-IN");
    expect(partner && sitemapByLoc.has(partner), `${entry.loc}: hreflang partner missing from sitemap (${partner})`);
    if (partner && sitemapByLoc.has(partner)) {
      const partnerXml = new Map(sitemapByLoc.get(partner).alts.map(a => [a.hreflang, a.href]));
      expect(partnerXml.get(isHi ? "hi-IN" : "en-IN") === entry.loc, `${entry.loc}: sitemap hreflang not reciprocal with ${partner}`);
      const pFile = fileFor(partner);
      if (pFile) {
        const pMeta = parseHeadMeta(fs.readFileSync(pFile, "utf8"));
        const pHtml = new Map(pMeta.hreflangs.map(h => [h.hreflang, h.href]));
        expect(pHtml.get(isHi ? "hi-IN" : "en-IN") === entry.loc, `${entry.loc}: HTML hreflang not reciprocal with ${partner}`);
      }
    }
  }
}

// Report orphans (1) and duplicates (2)
for (const [loc, sources] of incomingLinks) {
  expect(sources.size >= 2, `${loc}: only ${sources.size} incoming internal link(s) (need >= 2)`);
}
for (const [title, urls] of titleOwners) {
  expect(urls.length === 1, `Duplicate <title> "${title}" on: ${urls.join(", ")}`);
}
for (const [desc, urls] of descOwners) {
  expect(urls.length === 1, `Duplicate meta description "${desc.slice(0, 80)}" on: ${urls.join(", ")}`);
}

// ------------------------------------------------------------------ 6. Feeds, llms-full.txt & IndexNow
const drafts = draftSlugs();
expect(fs.existsSync("feed.xml"), "feed.xml missing");
if (fs.existsSync("feed.xml")) {
  try {
    execFileSync("python3", ["-c", "import sys,xml.dom.minidom; xml.dom.minidom.parse(sys.argv[1])", "feed.xml"], { stdio: ["ignore", "ignore", "pipe"] });
    checks++;
  } catch (e) {
    problems.push(`feed.xml is not valid XML: ${String(e.stderr || e.message).trim()}`);
  }
  const feed = fs.readFileSync("feed.xml", "utf8");
  for (const url of articleByUrl.keys()) expect(feed.includes(url), `feed.xml missing published article ${url}`);
  for (const d of drafts) expect(!feed.includes(`/${d}/`), `feed.xml includes draft slug ${d}`);
}

expect(fs.existsSync("llms.txt"), "llms.txt missing");
if (fs.existsSync("llms.txt")) {
  const llms = fs.readFileSync("llms.txt", "utf8");
  expect(llms.includes(`${SITE}/llms-full.txt`), "llms.txt does not link to llms-full.txt");
  expect(llms.includes(`${SITE}/feed.xml`), "llms.txt does not link to feed.xml");
}

expect(fs.existsSync("llms-full.txt"), "llms-full.txt missing");
if (fs.existsSync("llms-full.txt")) {
  const full = fs.readFileSync("llms-full.txt", "utf8");
  for (const url of articleByUrl.keys()) expect(full.includes(url), `llms-full.txt missing published article ${url}`);
  for (const url of productByUrl.keys()) expect(full.includes(url), `llms-full.txt missing published product ${url}`);
  for (const d of drafts) expect(!full.includes(`/${d}/`), `llms-full.txt includes draft slug ${d}`);
}

const keyFiles = fs.readdirSync(".").filter(f => /^[a-f0-9]{32}\.txt$/.test(f));
expect(keyFiles.length > 0, "No 32-hex IndexNow key file found in repository root");
if (keyFiles.length) {
  const expectedKey = fs.readFileSync(keyFiles[0], "utf8").trim();
  try {
    const out = execFileSync(process.execPath, ["scripts/integrations/indexnow.mjs", "--all", "--dry-run"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"]
    });
    const payload = JSON.parse(out);
    expect(payload.key === expectedKey, `IndexNow dry-run key mismatch (${payload.key} != ${expectedKey})`);
    expect(payload.keyLocation === `${SITE}/${keyFiles[0]}`, `IndexNow keyLocation mismatch (${payload.keyLocation})`);
    expect(Array.isArray(payload.urlList) && payload.urlList.length === sitemapEntries.length, `IndexNow urlList length ${payload.urlList?.length} != sitemap count ${sitemapEntries.length}`);
  } catch (e) {
    problems.push(`indexnow.mjs --all --dry-run failed: ${String(e.stderr || e.message).trim()}`);
  }
}

console.log(`Advanced SEO: ${sitemapEntries.length} sitemap URLs (${sitemapEntries.filter(e => e.loc.includes("/hi/")).length} Hindi), ${checks} checks, ${problems.length} problem(s).`);
if (problems.length) {
  for (const p of problems) console.log("  - " + p);
  process.exitCode = 1;
}

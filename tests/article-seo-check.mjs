// Read-only check of the generated article pages, list pages, indexes and sitemap
// (Phase 4F). Run after `node scripts/build.mjs`. Changes nothing.
//
// For every published blog and Astawan article page:
//   head      canonical = own URL, og:url = canonical, <title>/og:title from the SEO
//             title (or the fallback), description present, robots index/follow,
//             og:image points to an existing file
//   JSON-LD   BlogPosting (blog) / NewsArticle or Article (Astawan, by content type);
//             headline = h1; dates = CMS dates; author = byline; publisher logo exists;
//             mainEntityOfPage = canonical; BreadcrumbList of 3 ending at the canonical
//   content   the article text is in the initial HTML (no JavaScript): first and last
//             plain paragraphs of the source present, word count >= 90 % of the source
// Also: internal links and images on article and list pages resolve; index URLs
// resolve; indexes and sitemap list exactly the published articles; list-page copies
// and the old-link forwarder send no duplicate signals.
//
// Usage: node tests/article-seo-check.mjs
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { publishedArticles, contentType } from "../scripts/lib/articles.mjs";
import { markdownToPlainText, wordCount } from "../scripts/lib/markdown.mjs";
import { loadSettings } from "../scripts/lib/settings.mjs";
import { MOVED_PAGES } from "../scripts/lib/moved-pages.mjs";

const SETTINGS = loadSettings();
const SITE = SETTINGS.siteUrl;
const problems = [];
let checks = 0;
const expect = (cond, msg) => { checks++; if (!cond) problems.push(msg); };

const decode = s => String(s)
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const norm = s => decode(s).replace(/\s+/g, " ").trim();
const text = html => norm(String(html).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "));
const attr = (html, re) => { const m = html.match(re); return m ? decode(m[1]) : null; };
const meta = (html, key) => attr(html, new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`));
const canonicalOf = html => attr(html, /<link rel="canonical" href="([^"]*)"/);
const jsonld = html => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(m => JSON.parse(m[1]));

/** Path of the file a site URL (or root-relative path) is served from, or null. */
function fileFor(url) {
  let p = String(url).replace(SITE, "").split("#")[0].split("?")[0];
  try { p = decodeURIComponent(p); } catch { /* keep */ }
  p = p.replace(/^\/+/, "");
  const candidates = p === "" ? ["index.html"] : p.endsWith("/") ? [p + "index.html"] : [p, p + "/index.html"];
  return candidates.find(c => fs.existsSync(c) && fs.statSync(c).isFile()) || null;
}

/** Internal href/src values of a page, resolved to root-relative paths. */
function internalRefs(file, html) {
  const base = /<base href="\/">/.test(html) ? "/" : "/" + path.posix.dirname(file).replace(/^\.$/, "") + "/";
  const refs = [];
  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const v = decode(m[1]);
    if (/^(?:[a-z]+:|\/\/|#)/i.test(v)) continue;
    refs.push(v.startsWith("/") ? v : path.posix.normalize(base.replace(/\/+/g, "/") + v));
  }
  return refs;
}
function checkLinks(file) {
  const html = fs.readFileSync(file, "utf8");
  for (const ref of internalRefs(file, html)) expect(fileFor(ref), `${file}: link or image "${ref}" does not resolve`);
}

/** Plain paragraphs of a Markdown source (no headings, lists, tables, links or formatting). */
function plainParagraphs(md) {
  return String(md || "").split(/\n\s*\n/).map(p => p.trim())
    .filter(p => p && !/^(#|\||>|[-*+] |\d+[.)] |```|!\[)/.test(p) && !/[[\]*_`<]/.test(p))
    .map(p => norm(p));
}

function checkArticle(section, a) {
  const prefix = section === "blog" ? "blog" : section === "schemes" ? "schemes" : "astawan";
  const url = `/${prefix}/${a.slug}/`;
  const file = fileFor(url);
  expect(file, `${url}: page missing`);
  if (!file) return;
  const html = fs.readFileSync(file, "utf8");
  const canonical = SITE + url;
  const title = String(a.title).trim();
  const expectedTitle = String(a.seo_title || (section === "astawan" ? `${title} | Astawan Local Information` : `${title}${SETTINGS.seo.titleSeparator}${SETTINGS.name}`)).trim();

  // head
  expect(canonicalOf(html) === canonical, `${url}: canonical ${canonicalOf(html)}`);
  expect(meta(html, "og:url") === canonical, `${url}: og:url ${meta(html, "og:url")}`);
  expect(attr(html, /<title>([^<]*)<\/title>/) === expectedTitle, `${url}: <title> "${attr(html, /<title>([^<]*)<\/title>/)}" expected "${expectedTitle}"`);
  expect(meta(html, "og:title") === expectedTitle, `${url}: og:title differs from <title>`);
  expect(meta(html, "og:type") === "article", `${url}: og:type ${meta(html, "og:type")}`);
  expect((meta(html, "description") || "").length >= 50, `${url}: description missing or very short`);
  expect(meta(html, "og:description") === meta(html, "description"), `${url}: og:description differs from description`);
  expect(/^index, follow/.test(meta(html, "robots") || ""), `${url}: robots ${meta(html, "robots")}`);
  expect(fileFor(meta(html, "og:image") || ""), `${url}: og:image ${meta(html, "og:image")} does not exist`);
  expect(meta(html, "article:published_time") === a.date, `${url}: article:published_time`);

  // one h1 = headline
  const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)];
  expect(h1s.length === 1, `${url}: ${h1s.length} h1 elements`);
  const h1en = h1s[0] ? norm((h1s[0][1].match(/<span data-language-content="en">([\s\S]*?)<\/span>/) || [null, h1s[0][1]])[1].replace(/<[^>]+>/g, "")) : "";
  expect(h1en === title, `${url}: h1 "${h1en}" expected "${title}"`);

  // JSON-LD
  let ld = [];
  try { ld = jsonld(html); } catch (e) { expect(false, `${url}: JSON-LD does not parse (${e.message})`); }
  const art = ld.find(x => ["BlogPosting", "NewsArticle", "Article"].includes(x["@type"]));
  const crumbs = ld.find(x => x["@type"] === "BreadcrumbList");
  const wantType = section === "blog" ? "BlogPosting" : section === "schemes" ? "Article" : (contentType(a.content_type)?.schema || "Article");
  expect(art && art["@type"] === wantType, `${url}: article schema ${art?.["@type"]} expected ${wantType}`);
  if (art) {
    expect(art.headline === title.slice(0, 110), `${url}: headline "${art.headline}" differs from the title`);
    expect(art.datePublished === a.date, `${url}: datePublished ${art.datePublished}`);
    expect(art.dateModified === (a.updated_date || a.date), `${url}: dateModified ${art.dateModified}`);
    expect(art.mainEntityOfPage?.["@id"] === canonical, `${url}: mainEntityOfPage`);
    expect(art["@id"] === canonical + "#article", `${url}: @id`);
    const byline = a.author || SETTINGS.name;
    expect(art.author?.name === byline, `${url}: author ${art.author?.name} expected ${byline}`);
    expect(html.includes(a.author ? `By ${a.author}` : "By The Kisan Store"), `${url}: byline not visible`);
    expect(fileFor(art.publisher?.logo?.url || ""), `${url}: publisher logo missing`);
    expect(!art.image || art.image.every(i => fileFor(i)), `${url}: schema image missing`);
    expect(!art.keywords || (a.tags || []).length, `${url}: keywords without tags`);
    for (const s of art.citation || []) expect((a.sources || []).some(x => x.url === s.url), `${url}: citation ${s.url} is not a source of the article`);
  }
  expect(crumbs && crumbs.itemListElement.length === 3 && crumbs.itemListElement[2].item === canonical && crumbs.itemListElement[2].name === title,
    `${url}: BreadcrumbList wrong`);
  if (crumbs) for (const i of crumbs.itemListElement) expect(fileFor(i.item), `${url}: breadcrumb ${i.item} does not resolve`);

  // article text in the initial HTML
  const cls = section === "blog" ? "post-content" : "astawan-post-content";
  const block = (html.match(new RegExp(`<article class="${cls}">([\\s\\S]*?)</article>`)) || [])[1] || "";
  const enBlock = (block.match(/^<div data-language-content="en">([\s\S]*?)<\/div><div data-language-content="hi"/) || [null, block])[1];
  const pageText = text(enBlock);
  const source = wordCount(a.content || "");
  const shown = pageText.split(" ").filter(Boolean).length;
  expect(source === 0 || shown >= source * 0.9, `${url}: ${shown} words in the HTML, source has ${source}`);
  const paras = plainParagraphs(a.content);
  if (paras.length) {
    expect(pageText.includes(paras[0]), `${url}: first paragraph not in the initial HTML`);
    expect(pageText.includes(paras.at(-1)), `${url}: last plain paragraph not in the initial HTML`);
  }
  if (String(a.content_hi || "").trim()) {
    const hiParas = plainParagraphs(a.content_hi);
    if (hiParas.length) expect(text(block).includes(hiParas[0]), `${url}: Hindi text not in the initial HTML`);
  }
  checkLinks(file);
  return url;
}

function combinedListHtml(firstFile, dir) {
  let out = fs.existsSync(firstFile) ? fs.readFileSync(firstFile, "utf8") : "";
  const pagesDir = path.join(dir, "page");
  if (fs.existsSync(pagesDir)) {
    for (const d of fs.readdirSync(pagesDir, { withFileTypes: true })) {
      const f = path.join(pagesDir, d.name, "index.html");
      if (d.isDirectory() && fs.existsSync(f)) out += "\n" + fs.readFileSync(f, "utf8");
    }
  }
  return out;
}

// ------------------------------------------------------------------ articles
const published = {
  blog: publishedArticles("blog").articles,
  schemes: publishedArticles("schemes").articles,
  astawan: publishedArticles("astawan").articles
};
const articleUrls = [];
for (const section of ["blog", "schemes", "astawan"]) for (const a of published[section]) articleUrls.push(checkArticle(section, a));

// ------------------------------------------------------------------ list & category pages
for (const file of ["blog.html", "blog/index.html", "schemes.html", "schemes/index.html", "astawan.html", "astawan/index.html", "blog-post.html"]) {
  expect(fs.existsSync(file), `${file} missing`);
  if (fs.existsSync(file)) checkLinks(file);
}
const listCanonical = { "blog.html": "/blog.html", "blog/index.html": "/blog.html", "schemes/index.html": "/schemes/", "astawan/index.html": "/astawan/" };
for (const [file, url] of Object.entries(listCanonical)) {
  expect(canonicalOf(fs.readFileSync(file, "utf8")) === SITE + url, `${file}: canonical ${canonicalOf(fs.readFileSync(file, "utf8"))} expected ${SITE + url}`);
}
const blogListAll = combinedListHtml("blog.html", "blog");
const schemesListAll = combinedListHtml("schemes.html", "schemes");
const astawanListAll = combinedListHtml("astawan.html", "astawan");
for (const a of published.blog) expect(blogListAll.includes(`href="/blog/${a.slug}/"`), `blog list pages do not link ${a.slug} without JavaScript`);
for (const a of published.schemes) expect(schemesListAll.includes(`href="/schemes/${a.slug}/"`), `schemes list pages do not link ${a.slug} without JavaScript`);
for (const a of published.astawan) expect(astawanListAll.includes(`href="/astawan/${a.slug}/"`), `astawan list pages do not link ${a.slug} without JavaScript`);

const activeBlogCats = [...new Set(published.blog.map(a => a.category_slug).filter(Boolean))].sort();
for (const slug of activeBlogCats) {
  const catFile = `blog/category/${slug}/index.html`;
  expect(fs.existsSync(catFile), `${catFile} missing`);
  if (fs.existsSync(catFile)) {
    const html = fs.readFileSync(catFile, "utf8");
    expect(canonicalOf(html) === `${SITE}/blog/category/${slug}/`, `${catFile}: canonical wrong`);
    checkLinks(catFile);
  }
}
const activeSchemeCats = [...new Set(published.schemes.map(a => a.category_slug).filter(Boolean))].sort();
for (const slug of activeSchemeCats) {
  const catFile = `schemes/category/${slug}/index.html`;
  expect(fs.existsSync(catFile), `${catFile} missing`);
  if (fs.existsSync(catFile)) {
    const html = fs.readFileSync(catFile, "utf8");
    expect(canonicalOf(html) === `${SITE}/schemes/category/${slug}/`, `${catFile}: canonical wrong`);
    checkLinks(catFile);
  }
}

// forwarder: knows exactly the published blog slugs, sets no static canonical
const fwd = fs.readFileSync("blog-post.html", "utf8");
const map = JSON.parse((fwd.match(/var pages = (\{[^;]*\});/) || [null, "{}"])[1]);
expect(JSON.stringify(Object.keys(map).sort()) === JSON.stringify(published.blog.map(a => a.slug).sort()), `blog-post.html forwards ${Object.keys(map).join(", ")}`);
for (const [slug, target] of Object.entries(map)) expect(target === `/blog/${slug}/` && fileFor(target), `forwarder: ${slug} -> ${target}`);
expect(!/<link rel="canonical"/.test(fwd.replace(/<script[\s\S]*?<\/script>/g, "")), "blog-post.html has a static canonical");
expect(!/<meta name="robots"/.test(fwd.replace(/<script[\s\S]*?<\/script>/g, "")), "blog-post.html has a static robots meta (would block the forwarding for Google)");

// moved addresses: each old address forwards to a page that exists, and says so to search engines
for (const { from, to } of MOVED_PAGES) {
  const file = fileFor(from);
  expect(file, `${from}: forwarding page missing`);
  expect(fileFor(to), `${from}: forwards to ${to}, which does not exist`);
  if (!file) continue;
  const html = fs.readFileSync(file, "utf8");
  if (canonicalOf(html) === SITE + from) continue; // the address is used by a new page again
  expect(canonicalOf(html) === SITE + to, `${from}: canonical ${canonicalOf(html)} expected ${SITE + to}`);
  expect(html.includes(`<meta http-equiv="refresh" content="0; url=${to}">`), `${from}: does not forward without JavaScript`);
  expect(!/noindex/.test(html), `${from}: noindex would stop search engines from following the move`);
  checkLinks(file);
}

// every list page's search box has the shared search field style
const sharedCss = fs.readFileSync("style.css", "utf8");
for (const file of ["products.html", "blog.html", "schemes.html", "astawan.html"]) {
  const box = (fs.readFileSync(file, "utf8").match(/<input\b[^>]*type="search"[^>]*>/) || [""])[0];
  const id = attr(box, /\bid="([^"]+)"/);
  expect(id && new RegExp(`#${id}(?=[,\\s{])`).test(sharedCss) && sharedCss.includes(`#${id}:focus`), `${file}: search box "${id}" has no style in style.css`);
}

// category titles and descriptions never say the same thing twice
for (const file of [...activeBlogCats.map(s => `blog/category/${s}/index.html`), ...activeSchemeCats.map(s => `schemes/category/${s}/index.html`)]) {
  if (!fs.existsSync(file)) continue;
  const html = fs.readFileSync(file, "utf8");
  for (const value of [attr(html, /<title>([^<]*)<\/title>/), meta(html, "description")]) {
    expect(!/\b(schemes?|subsidies|guides?)\s+(buying\s+)?(schemes?|guides?)\b/i.test(value || ""), `${file}: repeated words in "${value}"`);
  }
}

// ------------------------------------------------------------------ indexes
for (const [section, file] of [["blog", "content/blog-index.json"], ["schemes", "content/schemes-index.json"], ["astawan", "content/astawan-index.json"]]) {
  const index = JSON.parse(fs.readFileSync(file, "utf8"));
  const want = publishedArticles(section, { requirePage: section !== "blog" }).articles.map(a => a.slug);
  expect(JSON.stringify(index.map(e => e.slug)) === JSON.stringify(want), `${file}: entries ${index.map(e => e.slug)} expected ${want}`);
  for (const e of index) {
    expect(e.status === "Published", `${file}: ${e.slug} is not published`);
    expect(!("content" in e) && !("content_hi" in e), `${file}: ${e.slug} still carries the article text`);
    expect(e.url === `/${section}/${e.slug}/` && fileFor(e.url), `${file}: ${e.slug} url ${e.url}`);
    expect(!/^[a-z0-9-]+$/.test(String(e.category || "")) || /[A-Z ]/.test(e.category), `${file}: ${e.slug} category is a slug, not a name`);
  }
}

// ------------------------------------------------------------------ sitemap
const sitemap = fs.readFileSync("sitemap.xml", "utf8");
const entries = [...sitemap.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?(?:<xhtml:link\s[^>]*\/>)*(?:<image:image><image:loc>[^<]+<\/image:loc>(?:<image:title>[^<]*<\/image:title>)?<\/image:image>)?<\/url>/g)].map(m => ({ loc: decode(m[1]), lastmod: m[2] }));
expect(entries.length === (sitemap.match(/<url>/g) || []).length, "sitemap has <url> entries in an unexpected format");
expect(!entries.some(e => e.loc.includes("?")), "sitemap contains ?slug= or other query URLs");
for (const e of entries) expect(fileFor(e.loc), `sitemap: ${e.loc} does not resolve`);
for (const { from, to } of MOVED_PAGES) expect(!entries.some(e => e.loc === SITE + from && canonicalOf(fs.readFileSync(fileFor(from), "utf8")) === SITE + to), `sitemap lists the moved address ${from}`);
const enArticleRe = new RegExp(`^${SITE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/(blog|schemes|astawan)/[^/]+/$`);
const sitemapArticles = entries.filter(e => enArticleRe.test(e.loc));
const wantArticles = [
  ...published.blog.map(a => ({ loc: `${SITE}/blog/${a.slug}/`, lastmod: a.updated_date || a.date })),
  ...published.schemes.map(a => ({ loc: `${SITE}/schemes/${a.slug}/`, lastmod: a.updated_date || a.date })),
  ...published.astawan.map(a => ({ loc: `${SITE}/astawan/${a.slug}/`, lastmod: a.updated_date || a.date }))
];
expect(JSON.stringify(sitemapArticles.map(e => e.loc).sort()) === JSON.stringify(wantArticles.map(e => e.loc).sort()), "sitemap article URLs differ from the published articles");
for (const w of wantArticles) {
  const got = entries.find(e => e.loc === w.loc);
  expect(got && got.lastmod === w.lastmod, `sitemap: ${w.loc} lastmod ${got?.lastmod} expected ${w.lastmod}`);
}
for (const slug of activeBlogCats) {
  expect(entries.some(e => e.loc === `${SITE}/blog/category/${slug}/`), `sitemap missing /blog/category/${slug}/`);
}
for (const slug of activeSchemeCats) {
  expect(entries.some(e => e.loc === `${SITE}/schemes/category/${slug}/`), `sitemap missing /schemes/category/${slug}/`);
}

// ------------------------------------------------------------------ sitemap rules (Phase 8)
for (const e of entries) {
  const f = fileFor(e.loc);
  if (!f) continue;
  const html = fs.readFileSync(f, "utf8");
  const head = html.slice(0, html.indexOf("</head>")).replace(/<script[\s\S]*?<\/script>/g, "");
  expect(!/<meta name="robots" content="[^"]*noindex/i.test(head), `sitemap: ${e.loc} is marked noindex`);
  expect(canonicalOf(html) === e.loc, `sitemap: ${e.loc} names ${canonicalOf(html)} as its main address`);
}
for (const hidden of ["/admin-reviews.html", "/blog-post.html", "/blog/", "/products/", "/privacy.html"]) {
  expect(!entries.some(e => e.loc === SITE + hidden), `sitemap lists ${hidden}`);
}
const images = [...sitemap.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map(m => decode(m[1]));
for (const img of images) expect(fileFor(img), `sitemap image ${img} does not exist`);
expect(images.length > 0, "sitemap lists no images");
try {
  execFileSync("python3", ["-c", "import sys,xml.dom.minidom; xml.dom.minidom.parse(sys.argv[1])", "sitemap.xml"], { stdio: ["ignore", "ignore", "pipe"] });
  checks++;
} catch (error) {
  problems.push("sitemap.xml is not valid XML: " + String(error.stderr || error.message).trim().split("\n").pop());
}

// robots.txt: every crawler allowed, sitemap at the site address.
const robots = fs.readFileSync("robots.txt", "utf8");
expect(/^User-agent: \*\nAllow: \/$/m.test(robots) && !/Disallow:\s*\/\s*$/m.test(robots), "robots.txt does not allow all crawlers");
expect(robots.includes(`Sitemap: ${SITE}/sitemap.xml`), "robots.txt does not name the sitemap at the site address");

// llms.txt: built from settings and published content only; every link resolves.
if (fs.existsSync("llms.txt")) {
  const llms = fs.readFileSync("llms.txt", "utf8");
  for (const m of llms.matchAll(/\]\((https:\/\/[^)]+)\)/g)) if (m[1].startsWith(SITE)) expect(fileFor(m[1]), `llms.txt links to ${m[1]}, which does not exist`);
  for (const a of published.blog) expect(llms.includes(`${SITE}/blog/${a.slug}/`), `llms.txt misses the guide ${a.slug}`);
  for (const a of published.schemes) expect(llms.includes(`${SITE}/schemes/${a.slug}/`), `llms.txt misses the scheme ${a.slug}`);
  expect(llms.includes(SETTINGS.phone.display) && llms.includes(SETTINGS.address.full.en), "llms.txt store details differ from Business Information");
  expect(!/#{2,}\s|\*\*/.test(llms.split("\n").filter(l => l.startsWith("- ")).join("\n")), "llms.txt list items contain Markdown formatting");
} else expect(false, "llms.txt missing");

// ------------------------------------------------------------------ result
for (const p of problems) console.log("FAIL  " + p);
console.log(`Article SEO check: ${articleUrls.length} article pages, ${activeBlogCats.length} category pages, ${entries.length} sitemap URLs, ${checks} checks, ${problems.length} problem(s).`);
process.exitCode = problems.length ? 1 : 0;

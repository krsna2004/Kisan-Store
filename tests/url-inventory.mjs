// URL inventory: every public URL the site exposes today, where it comes from,
// and whether it resolves locally and on the live site.
//
// Sources:
//   sitemap   - <loc> entries in sitemap.xml
//   page      - hand-written root *.html files
//   generated - products/<slug>/ and astawan/<slug>/ directories
//   link      - internal href found in any HTML file (static markup)
//   rendered  - internal link that only appears after JavaScript runs
//   data      - JSON files fetched by front-end scripts
//
// Usage: node tests/url-inventory.mjs [--no-live] [--out tests/baseline/urls.json]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadPlaywright } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";

const { chromium } = loadPlaywright();

const SITE = "https://thekisanstore.in";
const args = process.argv.slice(2);
const checkLive = !args.includes("--no-live");
const outIndex = args.indexOf("--out");
const OUT = outIndex >= 0 ? args[outIndex + 1] : "tests/baseline/urls.json";
const ROOT = process.cwd();

const entries = new Map(); // path -> { path, sources:Set, foundOn:Set }

function add(urlPath, source, foundOn) {
  if (!urlPath) return;
  const key = urlPath;
  if (!entries.has(key)) entries.set(key, { path: key, sources: new Set(), foundOn: new Set() });
  entries.get(key).sources.add(source);
  if (foundOn) entries.get(key).foundOn.add(foundOn);
}

// Normalise an href found on page `fromPath` into a site path, or null if external.
function toSitePath(href, fromPath) {
  if (!href || /^(mailto:|tel:|javascript:|#|data:)/i.test(href)) return null;
  let url;
  try { url = new URL(href, SITE + fromPath); } catch { return null; }
  if (url.origin !== SITE && !/^http:\/\/127\.0\.0\.1:\d+$/.test(url.origin)) return null;
  return url.pathname + url.search;
}

// 1. sitemap
const sitemap = fs.readFileSync("sitemap.xml", "utf8");
for (const [, loc] of sitemap.matchAll(/<loc>(.*?)<\/loc>/g)) {
  const url = new URL(loc.replace(/&amp;/g, "&"));
  add(url.pathname + url.search, "sitemap");
}

// 2. hand-written pages
const rootPages = fs.readdirSync(ROOT).filter(f => f.endsWith(".html"));
for (const f of rootPages) add(f === "index.html" ? "/" : "/" + f, "page");

// 3. generated directories
for (const dir of ["products", "astawan"]) {
  if (!fs.existsSync(dir)) continue;
  add(`/${dir}/`, "generated");
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.isDirectory() && fs.existsSync(path.join(dir, d.name, "index.html"))) add(`/${dir}/${d.name}/`, "generated");
  }
}

// 4. static links in every HTML file
function htmlFiles(dir) {
  const out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if ([".git", "node_modules", "tests"].includes(d.name)) continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) out.push(...htmlFiles(p));
    else if (d.name.endsWith(".html")) out.push(p);
  }
  return out;
}
for (const file of htmlFiles(ROOT)) {
  const rel = "/" + path.relative(ROOT, file).replace(/\\/g, "/");
  const pagePath = rel.endsWith("/index.html") ? rel.slice(0, -"index.html".length) : rel;
  const html = fs.readFileSync(file, "utf8");
  for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)) {
    const p = toSitePath(href.replace(/&amp;/g, "&"), pagePath);
    if (p) add(p, "link", pagePath);
  }
}

// 5. data files fetched by scripts
for (const f of fs.readdirSync(ROOT).filter(f => f.endsWith(".js"))) {
  const js = fs.readFileSync(f, "utf8");
  for (const [, u] of js.matchAll(/["'`](\/?content\/[a-z0-9\-/]+\.json)["'`]/gi)) add("/" + u.replace(/^\//, ""), "data", "/" + f);
}

// 6. links that only appear after JavaScript renders the page
const server = await startServer({ root: ROOT });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort()); // offline: local content only
const renderPages = ["/", "/products.html", "/blog.html", "/astawan/", "/media.html", "/updates.html"];
for (const p of [...entries.values()].filter(e => e.sources.has("sitemap")).map(e => e.path)) {
  if (!renderPages.includes(p)) renderPages.push(p);
}
const pageMeta = {};
for (const p of renderPages) {
  const page = await context.newPage();
  try {
    await page.goto(server.origin + p, { waitUntil: "networkidle", timeout: 20000 });
    const data = await page.evaluate(() => ({
      links: [...document.querySelectorAll("a[href]")].map(a => a.getAttribute("href")),
      title: document.title,
      canonical: document.querySelector('link[rel="canonical"]')?.href || "",
      robots: document.querySelector('meta[name="robots"]')?.content || "",
      description: document.querySelector('meta[name="description"]')?.content || "",
      h1: [...document.querySelectorAll("h1")].map(h => h.textContent.trim()).filter(Boolean)
    }));
    pageMeta[p] = { title: data.title, canonical: data.canonical, robots: data.robots, description: data.description, h1Count: data.h1.length };
    for (const href of data.links) {
      const sp = toSitePath(href, p);
      if (sp && !entries.has(sp)) add(sp, "rendered", p);
      else if (sp) entries.get(sp).foundOn.add(p);
    }
  } catch (error) {
    pageMeta[p] = { error: String(error.message || error).split("\n")[0] };
  }
  await page.close();
}
await browser.close();

// 7. status checks
async function localStatus(p) {
  const res = await fetch(server.origin + p, { redirect: "manual" });
  return res.status === 301 ? `301 -> ${res.headers.get("location")}` : String(res.status);
}
function liveStatus(p) {
  try {
    return execFileSync("curl", ["-s", "-o", "/dev/null", "-w", "%{http_code}", "--max-time", "20", SITE + p], { encoding: "utf8" });
  } catch (error) {
    return "error";
  }
}

const result = [];
for (const e of [...entries.values()].sort((a, b) => a.path.localeCompare(b.path))) {
  const row = {
    path: e.path,
    sources: [...e.sources].sort(),
    foundOn: [...e.foundOn].sort().slice(0, 5),
    local: await localStatus(e.path),
    live: checkLive ? liveStatus(e.path) : "not checked"
  };
  if (pageMeta[e.path]) Object.assign(row, pageMeta[e.path]);
  result.push(row);
}
server.close();

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), site: SITE, count: result.length, urls: result }, null, 2) + "\n");

const problems = result.filter(r => !/^(200|301)/.test(r.local) || (checkLive && !/^(200|301|302)$/.test(r.live)));
console.log(`URL inventory: ${result.length} URLs written to ${OUT}`);
console.log(`Local or live problems: ${problems.length}`);
for (const p of problems) console.log(`  ${p.path}  local=${p.local} live=${p.live}  sources=${p.sources.join(",")}`);

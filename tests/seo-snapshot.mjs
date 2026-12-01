// SEO and markup snapshot of every public page, measured two ways:
//   raw      - the HTML as served, without running JavaScript (what non-rendering
//              crawlers, including many AI crawlers, see)
//   rendered - after JavaScript has run (what Google sees after rendering)
//
// Usage: node tests/seo-snapshot.mjs [--out tests/baseline/seo.json]
import fs from "node:fs";
import path from "node:path";
import { loadPlaywright } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";

const { chromium } = loadPlaywright();
const args = process.argv.slice(2);
const OUT = args.includes("--out") ? args[args.indexOf("--out") + 1] : "tests/baseline/seo.json";

const inventory = JSON.parse(fs.readFileSync("tests/baseline/urls.json", "utf8"));
const PAGES = inventory.urls
  .filter(u => !u.path.startsWith("/content/") && u.path !== "/admin-reviews.html")
  .map(u => u.path);

function collect() {
  const meta = sel => document.querySelector(sel)?.getAttribute("content") || "";
  const jsonld = [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => {
    try {
      const data = JSON.parse(s.textContent);
      const items = Array.isArray(data) ? data : data["@graph"] || [data];
      return { ok: true, types: items.map(i => i["@type"]).flat() };
    } catch (e) {
      return { ok: false, error: String(e.message) };
    }
  });
  const imgs = [...document.querySelectorAll("img")];
  const visible = el => !!(el.offsetParent || el.getClientRects().length);
  const words = (document.querySelector("main") || document.body).innerText.split(/\s+/).filter(Boolean).length;
  return {
    lang: document.documentElement.lang,
    title: document.title,
    titleLength: document.title.length,
    description: meta('meta[name="description"]'),
    descriptionLength: meta('meta[name="description"]').length,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") || "",
    robots: meta('meta[name="robots"]'),
    hreflang: document.querySelectorAll('link[rel="alternate"][hreflang]').length,
    og: {
      type: meta('meta[property="og:type"]'), title: !!meta('meta[property="og:title"]'),
      description: !!meta('meta[property="og:description"]'), image: meta('meta[property="og:image"]'),
      siteName: meta('meta[property="og:site_name"]'), url: meta('meta[property="og:url"]')
    },
    twitterCard: meta('meta[name="twitter:card"]'),
    jsonld,
    h1Total: document.querySelectorAll("h1").length,
    h1Visible: [...document.querySelectorAll("h1")].filter(visible).length,
    h1Text: [...document.querySelectorAll("h1")].filter(visible).map(h => h.textContent.trim().slice(0, 90)),
    images: imgs.length,
    imagesMissingAlt: imgs.filter(i => !i.hasAttribute("alt")).length,
    imagesMissingDimensions: imgs.filter(i => !(i.getAttribute("width") && i.getAttribute("height"))).length,
    imagesLazy: imgs.filter(i => i.loading === "lazy").length,
    internalLinks: [...document.querySelectorAll("a[href]")].filter(a => a.host === location.host).length,
    mainWords: words
  };
}

const server = await startServer({ root: process.cwd() });
const browser = await chromium.launch();
const results = [];
for (const mode of ["raw", "rendered"]) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: mode === "rendered" });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
  await context.addInitScript(() => { try { sessionStorage.setItem("kisan-store-enquiry-popup-seen", "1"); } catch (_) {} });
  for (const p of PAGES) {
    const page = await context.newPage();
    await page.goto(server.origin + p, { waitUntil: mode === "rendered" ? "networkidle" : "load" });
    // collect() needs JS in the page; for "raw" evaluate still works (it runs in an isolated world).
    results.push({ path: p, mode, ...(await page.evaluate(collect)) });
    await page.close();
  }
  await context.close();
}
await browser.close();
server.close();

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2) + "\n");

const pad = (s, n) => String(s).slice(0, n).padEnd(n);
console.log(pad("page", 50), pad("mode", 9), "title desc canon h1(vis/all) jsonld words img(noalt/nodim/lazy)");
for (const r of results) {
  console.log(pad(r.path, 50), pad(r.mode, 9), pad(r.titleLength, 5), pad(r.descriptionLength, 4), pad(r.canonical ? "yes" : "NO", 5),
    pad(`${r.h1Visible}/${r.h1Total}`, 11), pad(r.jsonld.map(j => j.ok ? j.types.join("+") : "INVALID").join(",") || "-", 22),
    pad(r.mainWords, 5), `${r.images}(${r.imagesMissingAlt}/${r.imagesMissingDimensions}/${r.imagesLazy})`);
}
console.log(`Saved ${OUT}`);

// Page weight: what a phone downloads until a page has loaded (compressed, a
// first visit, a sharp 390 px screen), against a fixed budget. Also checks that
// the page scripts use the same photo sizes as the build, that every public
// script parses in a 2018 browser, and that every newer CSS value has a plain
// value in front of it.
//
// Usage: node tests/page-weight-test.mjs
import fs from "node:fs";
import { loadPlaywright } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";
import { SIZES } from "../scripts/lib/images.mjs";
import { isMovedPage } from "../scripts/lib/moved-pages.mjs";

const HOME_BUDGET = 300, BUDGET = 250; // KB
const first = dir => fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory() && fs.existsSync(`${dir}/${d.name}/index.html`)).map(d => `/${dir}/${d.name}/`);
const PAGES = ["/", "/products.html", "/products/category/plumbing/", "/media.html", "/blog.html", "/schemes/", "/about.html", "/trade-partners.html", "/contact.html",
  "/reviews.html", "/updates.html", "/astawan/", "/privacy.html", ...first("products").filter(p => p !== "/products/category/"), ...first("blog").filter(p => p !== "/blog/category/" && p !== "/blog/page/" && !isMovedPage(p)), ...first("schemes").filter(p => p !== "/schemes/page/"), ...first("astawan").filter(p => p !== "/astawan/page/")];

let failed = 0;
const report = (ok, name) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}`); };

const { chromium } = loadPlaywright();
const server = await startServer();
// Browsers load photos further ahead on slow connections (2500 px instead of
// 1250 px). Always measure that case: it is the heavier one, and it keeps the
// result the same on a fast and a busy machine.
const AHEAD = ["2G", "3G", "4G", "Unknown", "Offline", "Slow2G"].map(type => `lazyLoadingImageMarginPx${type}=2500`).join(",");
const browser = await chromium.launch({ args: [`--blink-settings=${AHEAD}`] });

async function weigh(path) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await context.route(url => !url.href.startsWith(server.origin), route => route.abort());
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  const urls = {}, sizes = {};
  cdp.on("Network.requestWillBeSent", e => { urls[e.requestId] = e.request.url.replace(server.origin, ""); });
  cdp.on("Network.loadingFinished", e => { sizes[e.requestId] = e.encodedDataLength / 1024; });
  await page.goto(server.origin + path, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await context.close();
  const files = Object.entries(sizes).sort((a, b) => b[1] - a[1]);
  const total = files.reduce((sum, [, size]) => sum + size, 0);
  const budget = path === "/" ? HOME_BUDGET : BUDGET;
  report(total <= budget, `${path} ${total.toFixed(0)} KB (budget ${budget} KB)` +
    (total <= budget ? "" : "\n      largest: " + files.slice(0, 5).map(([id, size]) => `${urls[id]} ${size.toFixed(0)} KB`).join(", ")));
  report(!files.some(([id]) => /inter-var|website-search-panel/.test(urls[id])), `${path} loads neither the computer font nor the full search on a phone`);
}
const queue = [...PAGES];
await Promise.all([1, 2, 3].map(async () => { while (queue.length) await weigh(queue.shift()); }));
await browser.close();
server.close();

for (const [file, names] of Object.entries({ "home.js": ["card"], "blog.js": ["blogCard"], "schemes.js": ["blogCard", "articleCard"], "astawan.js": ["blogCard", "articleCard"], "media.js": ["gallery"], "products-catalog.js": ["catalogue"] })) {
  for (const name of names) report(fs.readFileSync(file, "utf8").includes(SIZES[name]), `${file} uses the photo size "${name}" of scripts/lib/images.mjs`);
}

// Older phones: one unknown sign stops a whole script. Comments and strings are
// left in: none of these patterns belongs there either, except in a comment.
const NEWER = [[/\?\.(?![0-9])/, "?."], [/\?\?/, "??"], [/\.flatMap\(/, "flatMap"], [/\\p\{/, "\\p{…}"], [/\.(replaceAll|at)\(/, "replaceAll/at"], [/(\|\||&&)=/, "||= / &&="]];
for (const file of fs.readdirSync(".").filter(f => f.endsWith(".js") && !f.startsWith("admin"))) {
  const code = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const found = NEWER.filter(([pattern]) => pattern.test(code)).map(([, name]) => name);
  report(!found.length, `${file} has no syntax that older phones cannot read${found.length ? `: ${found.join(", ")}` : ""}`);
}
for (const file of fs.readdirSync(".").filter(f => f.endsWith(".css") && !f.startsWith("admin"))) {
  const css = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
    // Older browsers skip these blocks as a whole.
    .replace(/@supports \(width: clamp\([^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "");
  const bad = [];
  for (const [, body] of css.matchAll(/\{([^{}]*)\}/g)) {
    const seen = new Set();
    for (const declaration of body.split(/;(?![^(]*\))/)) {
      const [, property, value] = declaration.match(/^\s*([a-z-]+)\s*:([\s\S]*)$/) || [];
      if (!property || property.startsWith("--")) continue;
      if (/(^|[^a-z-])(clamp|min|max)\(/.test(value) && !seen.has(property)) bad.push(`${property}:${value.trim()}`);
      if (/^(inset|(margin|padding)-(inline|block))$/.test(property)) bad.push(property);
      // var() inside calc() with a newer function: older browsers drop the value instead of falling back.
      if (/calc\([^;]*var\([^;]*(clamp|min|max)\(/.test(value)) bad.push(`${property}:${value.trim()}`);
      seen.add(property);
    }
  }
  report(!bad.length, `${file}: newer CSS values have a plain value before them${bad.length ? `: ${bad.slice(0, 4).join(" | ")}` : ""}`);
}

console.log(`\n${failed ? `${failed} failed` : "All passed"}`);
process.exit(failed ? 1 : 0);

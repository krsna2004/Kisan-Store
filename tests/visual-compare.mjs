// Visual comparison: full-page screenshots of every page from a baseline
// revision and from the working tree, at 390px and 1280px, in English and
// Hindi, compared pixel by pixel.
//
// Animations are disabled, the first-visit pop-up is suppressed, third-party
// requests are blocked and the clock is fixed, so differences come only from
// the pages themselves.
//
// Usage: TEST_TOOLS_DIR=... node tests/visual-compare.mjs [--ref 3a04587] [--out dir]
//   (TEST_TOOLS_DIR must contain pixelmatch@5 and pngjs)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { loadPlaywright } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";

const args = process.argv.slice(2);
const REF = args.includes("--ref") ? args[args.indexOf("--ref") + 1] : "HEAD";
const OUT = args.includes("--out") ? args[args.indexOf("--out") + 1] : path.join(os.tmpdir(), "kisan-visual");
const req = createRequire(path.join(process.env.TEST_TOOLS_DIR || ".", "package.json"));
const pixelmatch = req("pixelmatch");
const { PNG } = req("pngjs");
const { chromium } = loadPlaywright();

// --pages /a/,/b/ replaces this list.
const PAGES = ["/", "/products.html", "/products/valve/", "/products/boring-pipes/", "/trade-partners.html", "/blog.html",
  "/blog-post.html?slug=upvc-vs-cpvc-vs-pvc-pipes", "/astawan/", "/astawan/mustard-sowing-delay-astawan-farmers/",
  "/media.html", "/updates.html", "/contact.html", "/reviews.html", "/privacy.html"];
if (args.includes("--pages")) PAGES.splice(0, PAGES.length, ...args[args.indexOf("--pages") + 1].split(","));
const VIEWPORTS = { mobile: { width: 390, height: 844 }, desktop: { width: 1280, height: 900 } };

// Baseline copy of the site.
const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-visual-base-"));
execFileSync("sh", ["-c", `git archive ${REF} | tar -x -C "${baseDir}"`]);
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const servers = { before: await startServer({ root: baseDir }), after: await startServer({ root: process.cwd() }) };
const browser = await chromium.launch();
const FREEZE = `*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }
  .brand-track, [class*="marquee"] { transform: none !important; }`;

async function shot(which, page, viewportName, lang) {
  const context = await browser.newContext({ viewport: VIEWPORTS[viewportName], reducedMotion: "reduce", deviceScaleFactor: 1 });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
  await context.addInitScript(l => {
    try { sessionStorage.setItem("kisan-store-enquiry-popup-seen", "1"); localStorage.setItem("kisan-hardware-language", l); } catch (_) {}
    const fixed = new Date("2026-12-01T10:00:00+05:30").valueOf();
    const RealDate = Date;
    // Fixed clock so dates and "years" render the same in both copies.
    globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };
  }, lang);
  const p = await context.newPage();
  await p.goto(servers[which].origin + page, { waitUntil: "networkidle" });
  await p.addStyleTag({ content: FREEZE });
  // Scroll through the page so lazy images start loading, then wait for all of them.
  await p.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 30)); }
    window.scrollTo(0, 0);
    await Promise.all([...document.images].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; setTimeout(r, 5000); })));
  });
  await p.evaluate(() => document.fonts && document.fonts.ready);
  await p.waitForTimeout(300);
  const buffer = await p.screenshot({ fullPage: true });
  await context.close();
  return PNG.sync.read(buffer);
}

const results = [];
for (const page of PAGES) {
  for (const viewportName of Object.keys(VIEWPORTS)) {
    for (const lang of ["en", "hi"]) {
      const a = await shot("before", page, viewportName, lang);
      const b = await shot("after", page, viewportName, lang);
      const name = `${page.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home"}-${viewportName}-${lang}`;
      let changed, total;
      if (a.width !== b.width || a.height !== b.height) {
        changed = -1; total = a.width * a.height;
      } else {
        const diff = new PNG({ width: a.width, height: a.height });
        changed = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1 });
        total = a.width * a.height;
        if (changed) {
          fs.writeFileSync(path.join(OUT, `${name}-diff.png`), PNG.sync.write(diff));
          fs.writeFileSync(path.join(OUT, `${name}-before.png`), PNG.sync.write(a));
          fs.writeFileSync(path.join(OUT, `${name}-after.png`), PNG.sync.write(b));
        }
      }
      const row = { page, viewport: viewportName, lang, size: `${a.width}x${a.height} -> ${b.width}x${b.height}`, changedPixels: changed, percent: changed < 0 ? null : Number((100 * changed / total).toFixed(3)) };
      results.push(row);
      console.log(`${changed === 0 ? "SAME   " : changed < 0 ? "SIZE   " : "CHANGED"} ${page.padEnd(48)} ${viewportName.padEnd(7)} ${lang}  ${changed < 0 ? row.size : changed + " px (" + row.percent + "%)"}`);
    }
  }
}
await browser.close();
servers.before.close(); servers.after.close();
fs.rmSync(baseDir, { recursive: true, force: true });
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ ref: REF, results }, null, 2));
const same = results.filter(r => r.changedPixels === 0).length;
console.log(`\n${same} of ${results.length} screenshots identical. Diff images: ${OUT}`);

// Accessibility scan with axe-core (WCAG 2.0/2.1 A and AA rules) via Playwright.
//
// Automated tools find roughly a third of accessibility problems; a clean result
// is not proof of accessibility. Keyboard and screen-reader checks are manual.
//
// Runs against the local copy (third-party requests blocked), at 390px wide,
// in English and in Hindi.
//
// Usage: TEST_TOOLS_DIR=... node tests/a11y-baseline.mjs [--out tests/baseline/a11y.json]
import fs from "node:fs";
import path from "node:path";
import { loadPlaywright, axeSource } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";

const { chromium } = loadPlaywright();
const args = process.argv.slice(2);
const OUT = args.includes("--out") ? args[args.indexOf("--out") + 1] : "tests/baseline/a11y.json";
const PAGES = ["/", "/products.html", "/products/boring-pipes/", "/trade-partners.html", "/blog.html",
  "/blog-post.html?slug=upvc-vs-cpvc-vs-pvc-pipes", "/astawan/", "/astawan/mustard-sowing-delay-astawan-farmers/",
  "/media.html", "/updates.html", "/contact.html", "/reviews.html", "/privacy.html"];

const AXE = axeSource();
const server = await startServer({ root: process.cwd() });
const browser = await chromium.launch();
const results = [];

for (const language of ["en", "hi"]) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
  await context.addInitScript(lang => {
    try {
      sessionStorage.setItem("kisan-store-enquiry-popup-seen", "1");
      localStorage.setItem("kisan-hardware-language", lang);
    } catch (_) {}
  }, language);
  for (const p of PAGES) {
    const page = await context.newPage();
    await page.goto(server.origin + p, { waitUntil: "networkidle" });
    await page.addScriptTag({ content: AXE });
    const axe = await page.evaluate(async () => {
      const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } });
      return {
        violations: r.violations.map(v => ({
          id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length,
          targets: v.nodes.slice(0, 3).map(n => n.target.join(" "))
        })),
        passes: r.passes.length, incomplete: r.incomplete.length
      };
    });
    results.push({ path: p, language, ...axe });
    await page.close();
  }
  await context.close();
}
await browser.close();
server.close();

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), tool: "axe-core", rules: "WCAG 2.0/2.1 A+AA", viewport: "390x844", results }, null, 2) + "\n");

const byRule = {};
for (const r of results) for (const v of r.violations) {
  byRule[v.id] ??= { impact: v.impact, help: v.help, pages: new Set(), nodes: 0 };
  byRule[v.id].pages.add(`${r.path} (${r.language})`);
  byRule[v.id].nodes += v.nodes;
}
for (const [id, v] of Object.entries(byRule).sort((a, b) => b[1].nodes - a[1].nodes)) {
  console.log(`${v.impact.padEnd(8)} ${id.padEnd(28)} ${String(v.nodes).padStart(3)} elements on ${v.pages.size} page/lang  — ${v.help}`);
}
console.log(`Saved ${OUT}`);

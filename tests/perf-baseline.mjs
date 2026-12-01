// Lighthouse lab measurements (mobile preset, simulated throttling).
//
// LAB DATA ONLY. These are single-machine measurements, not real-user (field) data.
// Interaction to Next Paint (INP) cannot be measured in a navigation run; Total
// Blocking Time (TBT) is reported as its lab proxy.
//
// Usage:
//   TEST_TOOLS_DIR=/path/with/lighthouse node tests/perf-baseline.mjs \
//     [--target live|local|both] [--runs 3] [--out tests/baseline/perf.json]
import fs from "node:fs";
import path from "node:path";
import { loadLighthouse, CHROME_PATH } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const TARGET = opt("--target", "both");
const RUNS = Number(opt("--runs", "3"));
const OUT = opt("--out", "tests/baseline/perf.json");

const PAGES = [
  ["Home", "/"],
  ["Products catalogue", "/products.html"],
  ["Product page", "/products/boring-pipes/"],
  ["Blog list", "/blog.html"],
  ["Blog article", "/blog-post.html?slug=upvc-vs-cpvc-vs-pvc-pipes"],
  ["Astawan article", "/astawan/mustard-sowing-delay-astawan-farmers/"],
  ["Contact", "/contact.html"]
];

const { lighthouse, chromeLauncher } = await loadLighthouse();

const median = values => {
  const v = values.filter(x => typeof x === "number").sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : null;
};

function summarise(lhr) {
  const a = lhr.audits;
  const requests = a["network-requests"]?.details?.items || [];
  const failedHosts = [...new Set(requests
    .filter(r => !r.statusCode || r.statusCode >= 400)
    .map(r => { try { return new URL(r.url).host; } catch { return r.url; } }))];
  return {
    performance: Math.round((lhr.categories.performance?.score ?? 0) * 100),
    accessibility: Math.round((lhr.categories.accessibility?.score ?? 0) * 100),
    bestPractices: Math.round((lhr.categories["best-practices"]?.score ?? 0) * 100),
    seo: Math.round((lhr.categories.seo?.score ?? 0) * 100),
    fcpMs: Math.round(a["first-contentful-paint"]?.numericValue ?? 0),
    lcpMs: Math.round(a["largest-contentful-paint"]?.numericValue ?? 0),
    tbtMs: Math.round(a["total-blocking-time"]?.numericValue ?? 0),
    cls: Number((a["cumulative-layout-shift"]?.numericValue ?? 0).toFixed(3)),
    speedIndexMs: Math.round(a["speed-index"]?.numericValue ?? 0),
    totalKB: Math.round((a["total-byte-weight"]?.numericValue ?? 0) / 1024),
    requests: requests.length,
    lcpElement: a["largest-contentful-paint-element"]?.details?.items?.[0]?.items?.[0]?.node?.snippet?.slice(0, 160) || "",
    failedHosts,
    opportunities: Object.values(a)
      .filter(x => x.details?.type === "opportunity" && (x.numericValue ?? 0) > 0 && x.score !== null && x.score < 0.9)
      .map(x => ({ id: x.id, title: x.title, savingsMs: Math.round(x.numericValue || 0) }))
      .sort((x, y) => y.savingsMs - x.savingsMs).slice(0, 6),
    failingAudits: Object.values(a)
      .filter(x => x.score !== null && x.score < 0.9 && ["binary", "numeric", "metricSavings"].includes(x.scoreDisplayMode) === false && x.scoreDisplayMode === "binary")
      .map(x => x.id)
  };
}

async function measure(origin, label) {
  const results = [];
  for (const [name, p] of PAGES) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      const flags = ["--headless=new", "--no-sandbox", "--disable-gpu"];
      // Same network path for live and local runs so third-party requests behave alike.
      if (process.env.HTTPS_PROXY) flags.push(`--proxy-server=${process.env.HTTPS_PROXY}`, "--proxy-bypass-list=127.0.0.1");
      const chrome = await chromeLauncher.launch({ chromePath: CHROME_PATH, chromeFlags: flags });
      try {
        const result = await lighthouse(origin + p, { port: chrome.port, output: "json", logLevel: "error" });
        runs.push(summarise(result.lhr));
      } catch (error) {
        runs.push({ error: String(error.message || error) });
      } finally {
        await chrome.kill();
      }
    }
    const ok = runs.filter(r => !r.error);
    const keys = ["performance", "accessibility", "bestPractices", "seo", "fcpMs", "lcpMs", "tbtMs", "cls", "speedIndexMs", "totalKB", "requests"];
    const med = Object.fromEntries(keys.map(k => [k, median(ok.map(r => r[k]))]));
    const best = ok.find(r => r.performance === med.performance) || ok[0] || {};
    results.push({
      page: name, path: p, target: label, runs: ok.length, errors: runs.filter(r => r.error).map(r => r.error),
      median: med,
      range: Object.fromEntries(["performance", "lcpMs", "tbtMs", "cls"].map(k => [k, [Math.min(...ok.map(r => r[k])), Math.max(...ok.map(r => r[k]))]])),
      raw: ok.map(r => ({ performance: r.performance, lcpMs: r.lcpMs, tbtMs: r.tbtMs, cls: r.cls, totalKB: r.totalKB })),
      lcpElement: best.lcpElement, failedHosts: best.failedHosts, opportunities: best.opportunities, failingAudits: best.failingAudits
    });
    console.log(`${label.padEnd(5)} ${name.padEnd(20)} perf ${med.performance}  LCP ${med.lcpMs}ms  TBT ${med.tbtMs}ms  CLS ${med.cls}  ${med.totalKB}KB/${med.requests} req  a11y ${med.accessibility}  seo ${med.seo}`);
  }
  return results;
}

const all = [];
if (TARGET === "live" || TARGET === "both") all.push(...await measure("https://thekisanstore.in", "live"));
if (TARGET === "local" || TARGET === "both") {
  const server = await startServer({ root: process.cwd() });
  all.push(...await measure(server.origin, "local"));
  server.close();
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({
  generatedAt: new Date().toISOString(),
  method: `Lighthouse ${(await import("node:module")).createRequire(path.join(process.env.TEST_TOOLS_DIR, "package.json"))("lighthouse/package.json").version}, mobile preset, simulated throttling, ${RUNS} runs per page, median reported`,
  dataType: "LAB (not field/real-user data)",
  results: all
}, null, 2) + "\n");
console.log(`Saved ${OUT}`);

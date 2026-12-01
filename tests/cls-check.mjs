// Direct Cumulative Layout Shift measurement in a real browser (mobile, 390px),
// several loads per page, live and local. Records each shift's source element.
// LAB data. Usage: node tests/cls-check.mjs [--runs 5] [--out tests/baseline/cls.json]
import fs from "node:fs";
import { loadPlaywright } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";

const { chromium } = loadPlaywright();
const args = process.argv.slice(2);
const RUNS = Number(args.includes("--runs") ? args[args.indexOf("--runs") + 1] : 5);
const OUT = args.includes("--out") ? args[args.indexOf("--out") + 1] : "tests/baseline/cls.json";
// --throttle: emulate a slow mobile connection (150 ms RTT, 1.6 Mbps down) and a 4x slower CPU.
const THROTTLE = args.includes("--throttle");
const PAGES = ["/", "/products.html", "/blog.html", "/blog-post.html?slug=upvc-vs-cpvc-vs-pvc-pipes",
  "/astawan/", "/products/boring-pipes/", "/astawan/mustard-sowing-delay-astawan-farmers/"];

const server = await startServer({ root: process.cwd() });
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1" } : undefined;
const browser = await chromium.launch({ proxy });
const out = [];
for (const [target, origin] of [["live", "https://thekisanstore.in"], ["local", server.origin]]) {
  for (const p of PAGES) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await context.addInitScript(() => {
        try { sessionStorage.setItem("kisan-store-enquiry-popup-seen", "1"); } catch (_) {}
        window.__shifts = [];
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) {
            if (e.hadRecentInput) continue;
            window.__shifts.push({ value: e.value, at: Math.round(e.startTime),
              sources: (e.sources || []).map(s => s.node ? (s.node.id ? "#" + s.node.id : (s.node.className && typeof s.node.className === "string" ? s.node.nodeName.toLowerCase() + "." + s.node.className.split(" ")[0] : s.node.nodeName?.toLowerCase())) : "?") });
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      const page = await context.newPage();
      if (THROTTLE) {
        const cdp = await context.newCDPSession(page);
        await cdp.send("Network.enable");
        await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      }
      await page.goto(origin + p, { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(2500);
      const shifts = await page.evaluate(() => window.__shifts);
      runs.push({ cls: Number(shifts.reduce((s, x) => s + x.value, 0).toFixed(3)), shifts: shifts.filter(s => s.value > 0.01).slice(0, 4) });
      await context.close();
    }
    const values = runs.map(r => r.cls).sort((a, b) => a - b);
    out.push({ target, path: p, median: values[Math.floor(values.length / 2)], max: values.at(-1), values, worst: runs.find(r => r.cls === values.at(-1)).shifts });
    console.log(target.padEnd(6), p.padEnd(56), "median", out.at(-1).median, "max", out.at(-1).max, JSON.stringify(out.at(-1).worst.map(s => [s.value.toFixed(3), s.sources.join("+")])));
  }
}
await browser.close();
server.close();
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), dataType: THROTTLE ? "LAB, Playwright Chromium, 390x844, slow-4G network (150ms RTT, 1.6Mbps) + 4x CPU" : "LAB, Playwright Chromium, 390x844, no throttling", runs: RUNS, results: out }, null, 2) + "\n");
console.log("Saved " + OUT);

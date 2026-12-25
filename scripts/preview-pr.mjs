// Headless Playwright preview & screenshot verifier for PR branches.
// Builds a throwaway copy, serves it locally, verifies HTTP 200, zero page errors,
// <picture> AVIF/WebP loading, zero horizontal overflow, and English + Hindi views.
//
// Usage:
//   NODE_PATH=/tmp/kisan-test-tools/node_modules PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright \
//     node scripts/preview-pr.mjs /blog/tractor-linkage-pins-bolts-guide/ --out-dir /path/to/previews
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadPlaywright } from "../tests/lib/tools.mjs";
import { startServer } from "../tests/lib/static-server.mjs";

function parseArgs(argv) {
  const args = { positional: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) args[argv[i].slice(2)] = argv[++i];
    else args.positional.push(argv[i]);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const articlePath = args.positional[0];
if (!articlePath || !/^\/(blog|schemes|astawan)\/[a-z0-9-]+\/$/.test(articlePath)) {
  console.error("Usage: node scripts/preview-pr.mjs /<blog|schemes|astawan>/<slug>/ [--out-dir <dir>]");
  process.exit(1);
}
const outDir = args["out-dir"] ? path.resolve(args["out-dir"]) : path.resolve(".agents/tmp/previews");
fs.mkdirSync(outDir, { recursive: true });
const listPath = articlePath.startsWith("/blog/") ? "/blog.html" : articlePath.startsWith("/schemes/") ? "/schemes/" : "/astawan/";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-preview-"));
const sh = (cmd, argv, cwd) => execFileSync(cmd, argv, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const failures = [];

let browser, server;
try {
  sh("sh", ["-c", `git ls-files -co --exclude-standard -z | xargs -0 -I{} cp --parents "{}" "${TMP}/"`], process.cwd());
  if (fs.existsSync(path.resolve("node_modules"))) {
    fs.symlinkSync(path.resolve("node_modules"), path.join(TMP, "node_modules"));
  }
  console.log("Building throwaway preview site...");
  sh(process.execPath, ["scripts/build.mjs"], TMP);

  server = await startServer({ root: TMP });
  const { chromium } = loadPlaywright();
  browser = await chromium.launch();

  const viewports = [
    ["desktop", { width: 1280, height: 900 }],
    ["mobile", { width: 390, height: 844 }, true]
  ];

  for (const [label, vp, isMobile = false] of viewports) {
    const context = await browser.newContext({ viewport: vp, isMobile, hasTouch: isMobile });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
    await context.addInitScript(() => { try { sessionStorage.setItem("kisan-store-enquiry-popup-seen", "1"); } catch (_) {} });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));

    const res = await page.goto(server.origin + articlePath, { waitUntil: "networkidle", timeout: 20000 });
    if (!res || res.status() !== 200) failures.push(`${label} ${articlePath}: HTTP ${res?.status()}`);
    await page.waitForTimeout(250);

    const check = await page.evaluate(() => {
      const overflow = document.documentElement.scrollWidth > window.innerWidth;
      const pic = document.querySelector("picture.post-cover-picture img, img.post-cover, img.astawan-post-cover");
      const avif = document.querySelector('picture.post-cover-picture source[type="image/avif"]');
      return {
        overflow,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        hasAvifSource: Boolean(avif),
        coverLoaded: pic ? (pic.complete && pic.naturalWidth > 0) : false,
        currentSrc: pic ? pic.currentSrc : ""
      };
    });
    if (check.overflow) failures.push(`${label} ${articlePath}: horizontal overflow (${check.scrollWidth} > ${check.innerWidth})`);
    if (!check.coverLoaded) failures.push(`${label} ${articlePath}: cover image failed to load`);
    console.log(`[${label} EN] ${articlePath} overflow=${check.overflow} avif=${check.hasAvifSource} src=${check.currentSrc}`);
    await page.screenshot({ path: path.join(outDir, `article-${label}-en.png`), fullPage: false });

    await page.click("#langBtn");
    await page.waitForTimeout(200);
    const hiLang = await page.evaluate(() => document.documentElement.lang);
    const hiOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    if (hiLang !== "hi") failures.push(`${label} ${articlePath}: language did not switch to hi`);
    if (hiOverflow) failures.push(`${label} ${articlePath} (HI): horizontal overflow`);
    await page.screenshot({ path: path.join(outDir, `article-${label}-hi.png`), fullPage: false });

    const listRes = await page.goto(server.origin + listPath, { waitUntil: "networkidle", timeout: 20000 });
    if (!listRes || listRes.status() !== 200) failures.push(`${label} ${listPath}: HTTP ${listRes?.status()}`);
    if (label === "desktop") {
      await page.click("#langBtn"); // switch back to EN for listing screenshot
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(outDir, `list-desktop-en.png`), fullPage: false });
    }
    if (errors.length) failures.push(`${label}: page errors: ${errors.join(" | ")}`);
    await context.close();
  }
} finally {
  if (browser) await browser.close();
  if (server) server.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}

if (failures.length) {
  console.error("Preview verification FAILED:");
  for (const f of failures) console.error("  - " + f);
  process.exit(1);
}
console.log(`Preview verification PASSED. Screenshots saved to ${outDir}`);

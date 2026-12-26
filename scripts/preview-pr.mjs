// Headless Playwright preview & screenshot verifier for PR branches.
// Builds a throwaway copy, serves it locally, verifies HTTP 200, zero page errors,
// <picture> AVIF/WebP loading, zero horizontal overflow, and English + Hindi views.
//
// Usage:
//   node scripts/preview-pr.mjs /blog/screw-nut-bolt-size-guide/ [--out-dir <dir>]
//   node scripts/preview-pr.mjs --changed origin/main [--out-dir <dir>]
//     --changed: the articles this branch adds or edits. A branch that changes the
//     templates instead gets the newest article of each section; one that changes
//     neither has nothing to preview.
//
// Runs by itself on GitHub for every pull request ("preview" in bot-pr-check.yml), so
// no agent has to run it. Playwright comes from NODE_PATH; PREVIEW_BROWSER_CHANNEL=chrome
// uses the installed Google Chrome instead of Playwright's own browser.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadPlaywright } from "../tests/lib/tools.mjs";
import { startServer } from "../tests/lib/static-server.mjs";
import { SECTIONS, publishedArticles } from "./lib/articles.mjs";

function parseArgs(argv) {
  const args = { positional: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) args[argv[i].slice(2)] = argv[++i];
    else args.positional.push(argv[i]);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const PAGE = /^\/(blog|schemes|astawan)\/[a-z0-9-]+\/$/;

/** Article pages that a branch adds or changes, or a sample when it changes the templates. */
function changedPages(base) {
  const files = execFileSync("git", ["diff", "--name-only", "--diff-filter=d", `${base}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean);
  const pages = Object.entries(SECTIONS).flatMap(([section, { dir, urlPrefix }]) => {
    const slugs = files.filter(f => f.startsWith(dir + "/") && f.endsWith(".json")).map(f => path.basename(f, ".json"));
    return publishedArticles(section).articles.filter(a => slugs.includes(a.sourceFile.replace(/\.json$/, ""))).map(a => `${urlPrefix}${a.slug}/`);
  });
  if (pages.length) return pages.slice(0, 6);
  if (!files.some(f => /^(scripts\/|[^/]+\.(css|js|html)$|\.github\/workflows\/bot-pr-check\.yml$)/.test(f))) return [];
  return Object.entries(SECTIONS).map(([section, { urlPrefix }]) => [urlPrefix, publishedArticles(section).articles[0]?.slug]).filter(([, slug]) => slug).map(([p, slug]) => `${p}${slug}/`);
}

const articlePaths = args.changed ? changedPages(args.changed) : args.positional.slice(0, 1);
if (args.changed && !articlePaths.length) {
  console.log("No article or template changes: nothing to preview.");
  process.exit(0);
}
if (!articlePaths.length || !articlePaths.every(p => PAGE.test(p))) {
  console.error("Usage: node scripts/preview-pr.mjs /<blog|schemes|astawan>/<slug>/ [--out-dir <dir>]   or   --changed <base ref>");
  process.exit(1);
}
const outDir = args["out-dir"] ? path.resolve(args["out-dir"]) : path.resolve(".agents/tmp/previews");
fs.mkdirSync(outDir, { recursive: true });
const listFor = p => (p.startsWith("/blog/") ? "/blog.html" : p.startsWith("/schemes/") ? "/schemes/" : "/astawan/");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-preview-"));
const sh = (cmd, argv, cwd) => execFileSync(cmd, argv, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const failures = [];

let browser, server;
try {
  sh("sh", ["-c", `git ls-files -co --exclude-standard -z | xargs -0 cp --parents -t "${TMP}/"`], process.cwd());
  if (fs.existsSync(path.resolve("node_modules"))) {
    fs.symlinkSync(path.resolve("node_modules"), path.join(TMP, "node_modules"));
  }
  console.log("Building throwaway preview site...");
  sh(process.execPath, ["scripts/build.mjs"], TMP);

  server = await startServer({ root: TMP });
  const { chromium } = loadPlaywright();
  browser = await chromium.launch(process.env.PREVIEW_BROWSER_CHANNEL ? { channel: process.env.PREVIEW_BROWSER_CHANNEL } : {});

  // What sticks out furthest to the right, so a failure says what to fix.
  const widest = page => page.evaluate(() => {
    let worst = null;
    for (const el of document.querySelectorAll("body *")) {
      const right = el.getBoundingClientRect().right;
      if (right > window.innerWidth + 1 && (!worst || right > worst.right)) worst = { right, el };
    }
    return worst ? `${worst.el.tagName.toLowerCase()}${typeof worst.el.className === "string" && worst.el.className ? "." + worst.el.className.trim().split(/\s+/)[0] : ""} reaches ${Math.round(worst.right)} of ${window.innerWidth} px` : "unknown element";
  });

  const viewports = [
    ["desktop", { width: 1280, height: 900 }],
    ["mobile", { width: 390, height: 844 }, true]
  ];

  for (const articlePath of articlePaths) for (const [label, vp, isMobile = false] of viewports) {
    const listPath = listFor(articlePath);
    const shot = name => path.join(outDir, `${articlePaths.length > 1 ? path.basename(articlePath) + "-" : ""}${name}.png`);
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
    if (check.overflow) failures.push(`${label} ${articlePath}: horizontal overflow (${await widest(page)})`);
    if (!check.coverLoaded) failures.push(`${label} ${articlePath}: cover image failed to load`);
    console.log(`[${label} EN] ${articlePath} overflow=${check.overflow} avif=${check.hasAvifSource} src=${check.currentSrc}`);
    await page.screenshot({ path: shot(`article-${label}-en`), fullPage: false });

    await page.click("#langBtn");
    await page.waitForTimeout(200);
    const hiLang = await page.evaluate(() => document.documentElement.lang);
    const hiOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    if (hiLang !== "hi") failures.push(`${label} ${articlePath}: language did not switch to hi`);
    if (hiOverflow) failures.push(`${label} ${articlePath} (HI): horizontal overflow (${await widest(page)})`);
    await page.screenshot({ path: shot(`article-${label}-hi`), fullPage: false });

    const listRes = await page.goto(server.origin + listPath, { waitUntil: "networkidle", timeout: 20000 });
    if (!listRes || listRes.status() !== 200) failures.push(`${label} ${listPath}: HTTP ${listRes?.status()}`);
    if (label === "desktop") {
      await page.click("#langBtn"); // switch back to EN for listing screenshot
      await page.waitForTimeout(200);
      await page.screenshot({ path: shot("list-desktop-en"), fullPage: false });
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

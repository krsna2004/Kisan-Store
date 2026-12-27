// IndexNow URL submission adapter for Bing, ChatGPT Search, Copilot, DuckDuckGo & Yandex.
// Reads the 32-char hex verification key file in the repository root and siteUrl from settings.
//
// Usage:
//   node scripts/integrations/indexnow.mjs --urls <u1> <u2>... [--dry-run]
//   node scripts/integrations/indexnow.mjs --since <git-ref> [--dry-run]
//   node scripts/integrations/indexnow.mjs --all [--dry-run]
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { loadSettings } from "../lib/settings.mjs";

const KEY_FILE_RE = /^[a-f0-9]{32}\.txt$/;
const ENDPOINT = "https://api.indexnow.org/indexnow";

export function findIndexNowKey(root = ".") {
  const files = fs.readdirSync(root).filter(f => KEY_FILE_RE.test(f)).sort();
  for (const file of files) {
    const content = fs.readFileSync(`${root}/${file}`, "utf8").trim();
    if (`${content}.txt` === file) return { key: content, file };
  }
  throw new Error("No valid 32-character hex IndexNow key file found in repository root.");
}

export function parseSitemapEntries(xml) {
  const map = new Map();
  for (const m of String(xml || "").matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = (m[1].match(/<loc>([^<]+)<\/loc>/) || [])[1];
    if (!loc) continue;
    const lastmod = (m[1].match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1] || "";
    map.set(loc, lastmod);
  }
  return map;
}

export function changedUrlsSince(gitRef, sitemapPath = "sitemap.xml") {
  const current = parseSitemapEntries(fs.readFileSync(sitemapPath, "utf8"));
  let previous = new Map();
  try {
    const oldXml = execFileSync("git", ["show", `${gitRef}:${sitemapPath}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    });
    previous = parseSitemapEntries(oldXml);
  } catch {
    return [...current.keys()];
  }
  const changed = [];
  for (const [loc, lastmod] of current) {
    if (!previous.has(loc) || previous.get(loc) !== lastmod) changed.push(loc);
  }
  return changed;
}

export function buildPayload(urls, { root = "." } = {}) {
  const settings = loadSettings();
  const site = settings.siteUrl;
  const host = new URL(site).hostname;
  const { key, file } = findIndexNowKey(root);
  const urlList = [...new Set(urls.map(u => String(u || "").trim()).filter(u => u.startsWith(site)))];
  return {
    host,
    key,
    keyLocation: `${site}/${file}`,
    urlList
  };
}

export async function submitIndexNow(urls, { dryRun = false, root = "." } = {}) {
  const payload = buildPayload(urls, { root });
  if (dryRun) return { dryRun: true, status: 0, payload };
  if (!payload.urlList.length) return { dryRun: false, status: 0, skipped: true, payload };
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000)
  });
  return { dryRun: false, status: res.status, ok: res.ok, payload };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  let urls = [];
  if (args.includes("--all")) {
    urls = [...parseSitemapEntries(fs.readFileSync("sitemap.xml", "utf8")).keys()];
  } else if (args.includes("--since")) {
    const ref = args[args.indexOf("--since") + 1] || "HEAD~1";
    urls = changedUrlsSince(ref);
  } else if (args.includes("--urls")) {
    const start = args.indexOf("--urls") + 1;
    for (let i = start; i < args.length && !args[i].startsWith("--"); i++) urls.push(args[i]);
  } else {
    console.error("Usage: node scripts/integrations/indexnow.mjs (--urls <u...> | --since <git-ref> | --all) [--dry-run]");
    process.exit(1);
  }

  const result = await submitIndexNow(urls, { dryRun });
  if (dryRun) {
    console.log(JSON.stringify(result.payload, null, 2));
    return;
  }
  if (result.skipped) {
    console.log("IndexNow: no new or updated URLs to submit.");
    return;
  }
  console.log(`IndexNow: submitted ${result.payload.urlList.length} URL(s) -> HTTP ${result.status}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch(err => {
    console.error(`IndexNow error: ${err.message}`);
    process.exitCode = 1;
  });
}

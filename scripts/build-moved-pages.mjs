// Forwarding pages at the old addresses listed in scripts/lib/moved-pages.mjs.
//
// Each page names the new address as its main address (canonical), forwards at
// once (with JavaScript the #section part is kept, without it by meta refresh),
// and shows a link in both languages. Forwarding pages are never in the sitemap.
// A published guide or category that uses an old address again always wins.
import fs from "node:fs";
import path from "node:path";
import { loadSettings } from "./lib/settings.mjs";
import { publishedArticles } from "./lib/articles.mjs";
import { escapeHtml } from "./lib/markdown.mjs";
import { MOVED_PAGES } from "./lib/moved-pages.mjs";

const SETTINGS = loadSettings();
const fileOf = url => path.join(url.replace(/^\/+/, ""), "index.html");

function forwardingPage(to) {
  const canonical = `${SETTINGS.siteUrl}${to}`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>This page has moved | ${escapeHtml(SETTINGS.name)}</title>
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <script>location.replace(${JSON.stringify(to)} + location.hash);</script>
  <meta http-equiv="refresh" content="0; url=${escapeHtml(to)}">
  <link rel="icon" type="image/png" href="/favicon.png">
</head>
<body>
  <p>This page has moved. <a href="${escapeHtml(to)}">Open the new page</a></p>
  <p lang="hi">यह पेज नई जगह पर है। <a href="${escapeHtml(to)}">नया पेज खोलें</a></p>
</body>
</html>
`;
}

const inUse = new Set();
for (const section of ["blog", "schemes", "astawan"]) {
  for (const post of publishedArticles(section).articles) {
    inUse.add(`/${section}/${post.slug}/`);
    if (post.category_slug) inUse.add(`/${section}/category/${post.category_slug}/`);
  }
}

let written = 0;
for (const { from, to } of MOVED_PAGES) {
  if (inUse.has(from)) continue;
  if (!fs.existsSync(fileOf(to))) throw new Error(`${from} forwards to ${to}, which does not exist. Correct it in scripts/lib/moved-pages.mjs.`);
  fs.mkdirSync(path.dirname(fileOf(from)), { recursive: true });
  fs.writeFileSync(fileOf(from), forwardingPage(to), "utf8");
  written++;
}
console.log(`Generated ${written} forwarding page(s) for moved addresses.`);

// What the website already has in one category, so the writer picks something new.
// Writes nothing. The branch and the files are made by scripts/agent/submit.mjs.
//
//   node scripts/agent/start.mjs <category>
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { SECTIONS } from "../lib/articles.mjs";
import { storeToday } from "../lib/content.mjs";
import { articlesHere, articlesOnOtherBranches } from "../lib/article-audit.mjs";

const slugsIn = dir => fs.readdirSync(dir).filter(f => f.endsWith(".json")).map(f => f.replace(/\.json$/, ""));
const category = String(process.argv[2] || "").trim();
const section = Object.keys(SECTIONS).find(k => slugsIn(SECTIONS[k].categoriesDir).includes(category));
if (!section) {
  console.error("Usage: node scripts/agent/start.mjs <category>\n" + Object.values(SECTIONS).map(s => `${s.dir}: ${slugsIn(s.categoriesDir).join(", ")}`).join("\n"));
  process.exit(1);
}
try { execFileSync("git", ["fetch", "--quiet", "origin"], { stdio: "ignore" }); } catch { console.log("Note: could not reach GitHub; other branches may be out of date."); }

const newest = (a, b) => String(b.date).localeCompare(String(a.date));
const localArticles = articlesHere();
const all = [...localArticles, ...articlesOnOtherBranches()].filter(a => a.section === section).sort(newest);
const line = a => `- ${a.title}${a.branch ? " (waiting on another branch)" : ""}`;
const here = all.filter(a => a.category === category), rest = all.filter(a => a.category !== category);

const productCounts = new Map(slugsIn("content/products").map(slug => [slug, 0]));
for (const a of localArticles.filter(x => x.status === "Published")) {
  try {
    const data = JSON.parse(fs.readFileSync(a.file, "utf8"));
    for (const slug of Array.isArray(data.related_products) ? data.related_products : []) {
      if (productCounts.has(slug)) productCounts.set(slug, productCounts.get(slug) + 1);
    }
  } catch { /* ignore unreadable file */ }
}
const orderedProducts = [...productCounts.entries()]
  .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
  .map(([slug, count]) => `${slug} (${count})`);

let gscLine = "";
const gscFile = ".agents/tmp/gsc-opportunities.json";
if (fs.existsSync(gscFile)) {
  try {
    const gsc = JSON.parse(fs.readFileSync(gscFile, "utf8"));
    const items = [
      ...(Array.isArray(gsc.opportunities) ? gsc.opportunities : []),
      ...(Array.isArray(gsc.strikingDistance) ? gsc.strikingDistance : []),
      ...(Array.isArray(gsc.questions) ? gsc.questions : [])
    ];
    const seen = new Set();
    const top = [];
    for (const item of items) {
      const q = String(typeof item === "string" ? item : item?.query || item?.keys?.[0] || "").trim();
      if (!q || seen.has(q.toLowerCase())) continue;
      seen.add(q.toLowerCase());
      top.push(q);
      if (top.length >= 5) break;
    }
    if (top.length) gscLine = `\nGSC demand queries: ${top.join(" | ")}`;
  } catch { /* optional file */ }
}

const SEARCH = {
  blog: "Search once for what a buyer or user needs to know about it. Best pages: a manufacturer in India, BIS, a government or university page. One such page is enough, otherwise two pages from different sites.",
  schemes: "Search once for the scheme owner's own pages (ministry, department, DIPR or PIB), dated in the last 6 months, and take two or more. Never myscheme.gov.in: its summaries fall behind. The scheme must be taking applications now.",
  astawan: "Search once for what is new for Bharatpur district and Kumher (weather, crops, mandi, notices). One official page is enough, otherwise two news sites."
};
console.log(`${category} (${section}), ${storeToday()}
Already written here:\n${here.slice(0, 25).map(line).join("\n") || "- nothing yet"}
Newest in other categories:\n${rest.slice(0, 8).map(line).join("\n") || "- none"}
${SEARCH[section]}
Structure for search & PAA: open with a 40-55 word direct answer, include a Markdown comparison table when figures exist, and end with 3-4 buyer/farmer ### question headings answered strictly from the source pages.${gscLine}
related_products can be (underlinked first): ${orderedProducts.join(", ")}`);

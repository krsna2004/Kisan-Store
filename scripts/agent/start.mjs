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
const all = [...articlesHere(), ...articlesOnOtherBranches()].filter(a => a.section === section).sort(newest);
const line = a => `- ${a.title}${a.branch ? " (waiting on another branch)" : ""}`;
const here = all.filter(a => a.category === category), rest = all.filter(a => a.category !== category);
const SEARCH = {
  blog: "Search once for what a buyer or user needs to know about it. Best pages: a manufacturer in India, BIS, a government or university page. One such page is enough, otherwise two pages from different sites.",
  schemes: "Search once, only .gov.in and .nic.in pages count. www.myscheme.gov.in/schemes/… and www.pib.gov.in open most reliably. The scheme must be open now or announced.",
  astawan: "Search once for what is new for Bharatpur district and Kumher (weather, crops, mandi, notices). One official page is enough, otherwise two news sites."
};
console.log(`${category} (${section}), ${storeToday()}
Already written here:\n${here.slice(0, 25).map(line).join("\n") || "- nothing yet"}
Newest in other categories:\n${rest.slice(0, 8).map(line).join("\n") || "- none"}
${SEARCH[section]}
related_products can be: ${slugsIn("content/products").join(", ")}`);

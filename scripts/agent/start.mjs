// Step 1 of an automated article: what already exists, then an empty article to fill in.
// Replaces reading the ledger, the content folders and a full sample article.
//
//   node scripts/agent/start.mjs <category>                              what exists; nothing is written
//   node scripts/agent/start.mjs <category> --title "…" --slug <slug>    checks the topic, makes the branch and the files
//
// Exit codes: 0 ready, 1 wrong input, 3 the topic is already written.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { SECTIONS, RESERVED_ARTICLE_SLUGS } from "../lib/articles.mjs";
import { SLUG_PATTERN, storeToday } from "../lib/content.mjs";
import { articlesHere, articlesOnOtherBranches, closest, DUPLICATE_AT, writeRecord, recordFile } from "../lib/article-audit.mjs";

const argv = process.argv.slice(2);
const opt = name => { const i = argv.indexOf(`--${name}`); return i >= 0 ? String(argv[i + 1] || "").trim() : ""; };
const stop = (message, code = 1) => { console.error(message); process.exit(code); };
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const slugsIn = dir => fs.readdirSync(dir).filter(f => f.endsWith(".json")).map(f => f.replace(/\.json$/, ""));

const category = String(argv[0] || "").trim();
const section = Object.keys(SECTIONS).find(k => slugsIn(SECTIONS[k].categoriesDir).includes(category));
if (!section) {
  stop("Usage: node scripts/agent/start.mjs <category> [--title \"…\" --slug <slug>]\n" +
    Object.values(SECTIONS).map(s => `${s.dir}: ${slugsIn(s.categoriesDir).join(", ")}`).join("\n"));
}

try { git("fetch", "--quiet", "origin"); } catch { console.log("Note: could not reach GitHub; other branches may be out of date."); }
const existing = [...articlesHere(), ...articlesOnOtherBranches()];
const line = a => `- ${a.slug} | ${a.title}${a.branch ? ` | NOT on main: branch ${a.branch}` : a.status === "Draft" ? " | draft" : ""}`;
const title = opt("title"), slug = opt("slug");

if (!title || !slug) {
  const same = existing.filter(a => a.section === section);
  const inCategory = same.filter(a => a.category === category).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const newest = same.filter(a => a.category !== category).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  console.log(`In ${category} (${inCategory.length}):\n${inCategory.slice(0, 25).map(line).join("\n") || "- nothing yet"}`);
  console.log(`Newest in other ${section} categories:\n${newest.slice(0, 10).map(line).join("\n") || "- none"}`);
  console.log("Pick a topic not listed, then run again with --title and --slug.");
  process.exit(0);
}

if (!SLUG_PATTERN.test(slug) || RESERVED_ARTICLE_SLUGS.has(slug)) stop(`Slug "${slug}" is not allowed. Use lowercase words joined by single hyphens.`);
if (existing.some(a => a.slug === slug)) stop(`ALREADY WRITTEN: ${line(existing.find(a => a.slug === slug))}`, 3);
const near = closest({ title, slug }, existing);
if (near[0]?.overlap >= DUPLICATE_AT) stop(`ALREADY WRITTEN, same topic:\n${near.filter(a => a.overlap >= DUPLICATE_AT).map(line).join("\n")}\nPick another topic, or ask the owner.`, 3);

// A new branch from the newest main, so the pull request always goes to main.
if (git("status", "--porcelain")) stop("The working copy has unsaved changes. Commit or move them first.");
const today = storeToday();
const base = `bot/${section === "blog" ? category : section}-${today}`;
const taken = new Set(git("for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes/origin").split("\n").map(r => r.replace(/^origin\//, "")));
let branch = base;
for (let n = 2; taken.has(branch); n++) branch = `${base}-${n}`;
git("switch", "--quiet", "--no-track", "-c", branch, "origin/main");

const { dir } = SECTIONS[section];
const image = `assets/images/${section}/${slug}.jpg`;
const article = {
  title, title_hi: "", slug, category,
  ...(section === "astawan" ? { content_type: "" } : {}),
  description: "", description_hi: "",
  image, image_alt: "",
  content: "", content_hi: "",
  author: "the-kisan-store-desk", date: today, status: "Published", featured: false,
  tags: [], related_articles: [], related_products: [],
  seo_title: "", meta_description: "",
  sources: [{ name: "", url: "", checked: today }]
};
fs.writeFileSync(`${dir}/${slug}.json`, JSON.stringify(article, null, 2) + "\n", "utf8");
writeRecord(slug, { slug, section, category, date: today, branch, submissions: 0, facts: [{ claim: "", source: "", quote: "" }] });

const others = articlesHere().filter(a => a.section === section && a.slug !== slug && a.status === "Published");
console.log(`Branch: ${branch}
Article: ${dir}/${slug}.json
Facts: ${recordFile(slug)}
Cover: ${image}
Similar, for links: ${near.slice(0, 4).filter(a => !a.branch).map(a => a.slug).join(", ") || "none"}
related_articles can be: ${closest({ title, slug }, others, 0).slice(0, 12).map(a => a.slug).join(", ") || "none"}
related_products can be: ${slugsIn("content/products").join(", ")}${section === "astawan" ? "\ncontent_type: Original report | Interview or community update | Information guide | Official announcement or government scheme | Based on other sources (last two need a linked source)" : ""}`);

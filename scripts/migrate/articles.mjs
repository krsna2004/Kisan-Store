// One-time migration of blog and Astawan articles to Pages CMS lists.
//
//   node scripts/migrate/articles.mjs --check     forward + reverse in a temporary copy; compare
//   node scripts/migrate/articles.mjs --forward   create the lists and convert the article files
//   node scripts/migrate/articles.mjs --reverse   convert the article files back (rollback)
//
// Forward:
//   - creates content/blog-categories/ (the 6 existing blog categories),
//     content/astawan-topics/ (the 8 existing topics with their hub descriptions,
//     plus 2 new topics approved by the owner) and content/authors/ (Hitendra Yadav)
//   - in each article: category -> slug, author -> slug (trimmed), tags text -> list,
//     source_name/source_url -> sources list; Astawan articles without a content
//     type get "Original report" (owner to confirm)
//   - never changes titles, descriptions, article text, dates, images or slugs,
//     never renames or deletes files.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readJsonFile, slugify } from "../lib/content.mjs";
import { tagList } from "../lib/articles.mjs";

const ROOT = process.cwd();

// The 6 values of the old "Category" dropdown of Blog Posts in .pages.yml.
const BLOG_CATEGORIES = ["Buying Guides", "Plumbing", "Sanitaryware", "Hardware", "Home Improvement", "Store News"];
// The 8 topics of the old dropdown, in the order and with the descriptions of the
// topic grid on astawan.html; then the 2 topics approved by the owner in Phase 4.
const ASTAWAN_TOPICS = [
  ["Local News & Updates", "Village news and announcements"],
  ["Businesses & Shops", "Local shops and useful services"],
  ["Development & Infrastructure", "Roads and public facilities"],
  ["Events & Community", "Programs, festivals and people"],
  ["Agriculture & Farming", "Farming and seasonal information"],
  ["Education & Opportunities", "Schools, learning and jobs"],
  ["Weather & Climate", "Weather and seasonal updates"],
  ["History & Places", "Local heritage and places"],
  ["Government Schemes & Notices", "Official schemes and notices, with sources"],
  ["Markets & Mandi Prices", "Local market and mandi price updates"]
];
const AUTHORS = ["Hitendra Yadav"];
const DEFAULT_CONTENT_TYPE = "Original report";

const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
};
const articleFiles = (root, dir) => fs.existsSync(path.join(root, dir))
  ? fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith(".json")).sort().map(f => path.join(root, dir, f))
  : [];

/** Replace keys in place, keeping the original key order. */
function rewrite(obj, changes, after = {}) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k in changes) { if (changes[k] !== undefined) out[k] = changes[k]; }
    else out[k] = v;
  }
  for (const [k, v] of Object.entries(after)) if (v !== undefined && !(k in out)) out[k] = v;
  return out;
}

export function forward(root = ROOT, { force = false } = {}) {
  const at = p => path.join(root, p);
  if (fs.existsSync(at("content/authors")) && !force) throw new Error("content/authors/ already exists: the migration has already run (use --force to rewrite the lists).");

  const blogCats = new Map(BLOG_CATEGORIES.map(name => [name, slugify(name)]));
  const topics = new Map(ASTAWAN_TOPICS.map(([name]) => [name, slugify(name)]));
  const authors = new Map(AUTHORS.map(name => [name, slugify(name)]));

  BLOG_CATEGORIES.forEach((name, i) => write(at(`content/blog-categories/${blogCats.get(name)}.json`), { name, slug: blogCats.get(name), order: i + 1 }));
  ASTAWAN_TOPICS.forEach(([name, description], i) => write(at(`content/astawan-topics/${topics.get(name)}.json`), { name, slug: topics.get(name), description, order: i + 1 }));
  for (const name of AUTHORS) write(at(`content/authors/${authors.get(name)}.json`), { name, slug: authors.get(name) });

  const convert = (file, categoryMap, isAstawan) => {
    const a = readJsonFile(file);
    const changes = {};
    if (a.category !== undefined && a.category !== "") {
      const slug = categoryMap.get(String(a.category).trim());
      if (!slug) throw new Error(`${file}: category "${a.category}" is not one of the existing categories. Stopping.`);
      changes.category = slug;
    }
    if (a.author !== undefined) {
      const name = String(a.author).trim();
      if (!name) changes.author = undefined;
      else if (!authors.has(name)) throw new Error(`${file}: author "${a.author}" is not known. Stopping.`);
      else changes.author = authors.get(name);
    }
    if (a.tags !== undefined && !Array.isArray(a.tags)) {
      const list = tagList(a.tags);
      changes.tags = list.length ? list : undefined;
    }
    const after = {};
    if (isAstawan) {
      const name = String(a.source_name || "").trim(), url = String(a.source_url || "").trim();
      if ("source_name" in a) changes.source_name = undefined;
      if ("source_url" in a) changes.source_url = undefined;
      if (name || url) after.sources = [{ name: name || url, ...(url ? { url } : {}) }];
      if (!a.content_type) after.content_type = DEFAULT_CONTENT_TYPE;
    }
    write(file, rewrite(a, changes, after));
  };
  const blogFiles = articleFiles(root, "content/blogs"), astawanFiles = articleFiles(root, "content/astawan");
  blogFiles.forEach(f => convert(f, blogCats, false));
  astawanFiles.forEach(f => convert(f, topics, true));
  return { blog: blogFiles.length, astawan: astawanFiles.length, blogCategories: BLOG_CATEGORIES.length, topics: ASTAWAN_TOPICS.length, authors: AUTHORS.length };
}

export function reverse(root = ROOT) {
  const at = p => path.join(root, p);
  const nameBySlug = dir => new Map(articleFiles(root, dir).map(f => { const d = readJsonFile(f); return [d.slug, d.name]; }));
  const blogCats = nameBySlug("content/blog-categories"), topics = nameBySlug("content/astawan-topics"), authors = nameBySlug("content/authors");
  const convert = (file, categories, isAstawan) => {
    const a = readJsonFile(file);
    const changes = {};
    if (a.category && categories.has(a.category)) changes.category = categories.get(a.category);
    if (a.author && authors.has(a.author)) changes.author = authors.get(a.author);
    if (Array.isArray(a.tags)) changes.tags = a.tags.join(", ");
    const after = {};
    if (isAstawan) {
      if (a.content_type === DEFAULT_CONTENT_TYPE) changes.content_type = undefined;
      if (Array.isArray(a.sources)) {
        changes.sources = undefined;
        if (a.sources[0]) { after.source_name = a.sources[0].name || ""; after.source_url = a.sources[0].url || ""; }
      }
    }
    write(file, rewrite(a, changes, after));
  };
  articleFiles(root, "content/blogs").forEach(f => convert(f, blogCats, false));
  articleFiles(root, "content/astawan").forEach(f => convert(f, topics, true));
}

/** Copy articles to a temporary folder, run forward then reverse, and report every difference. */
export async function check(root = ROOT) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-articles-check-"));
  const diffs = [];
  try {
    for (const dir of ["content/blogs", "content/astawan"]) {
      fs.mkdirSync(path.join(tmp, dir), { recursive: true });
      for (const f of articleFiles(root, dir)) fs.copyFileSync(f, path.join(tmp, dir, path.basename(f)));
    }
    const original = Object.fromEntries([...articleFiles(tmp, "content/blogs"), ...articleFiles(tmp, "content/astawan")].map(f => [path.relative(tmp, f), readJsonFile(f)]));
    const summary = forward(tmp);

    // 1. What the website receives after the migration (resolved values) must equal the original.
    const { resolveArticles } = await import(new URL("../lib/articles.mjs", import.meta.url).href + `?check=${Date.now()}`);
    const cwd = process.cwd();
    process.chdir(tmp);
    let resolved;
    try { resolved = [...resolveArticles("blog").articles.map(a => ["content/blogs/" + a.sourceFile, a]), ...resolveArticles("astawan").articles.map(a => ["content/astawan/" + a.sourceFile, a])]; }
    finally { process.chdir(cwd); }
    for (const [file, after] of resolved) {
      const before = original[file];
      for (const [key, value] of Object.entries(before)) {
        let expected = value, actual = after[key];
        if (key === "author") expected = String(value).trim() || undefined;           // documented: trimmed
        if (key === "tags") { expected = tagList(value); actual = after.tags; }        // documented: text -> list
        if (key === "source_name" || key === "source_url") continue;                   // moved into sources
        if (JSON.stringify(actual) !== JSON.stringify(expected)) diffs.push(`${file} ${key}: ${JSON.stringify(value)} -> ${JSON.stringify(actual)}`);
      }
      if (before.content !== after.content || before.content_hi !== after.content_hi) diffs.push(`${file}: article text changed`);
    }

    // 2. Reverse must give back the original files (apart from the trimmed author).
    reverse(tmp);
    for (const [file, before] of Object.entries(original)) {
      const back = readJsonFile(path.join(tmp, file));
      const expected = { ...before };
      if (typeof expected.author === "string") expected.author = expected.author.trim();
      const strip = o => JSON.stringify(Object.fromEntries(Object.entries(o).filter(([k, v]) => !((k === "source_name" || k === "source_url") && !v))));
      if (strip(back) !== strip(expected)) diffs.push(`${file}: reverse migration does not give back the original file`);
    }
    return { summary, diffs };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const mode = process.argv[2];
  try {
    if ((mode === "--check" || mode === "--forward") && fs.existsSync(path.join(ROOT, "content/authors")) && !process.argv.includes("--force")) {
      console.log("The articles are already migrated (content/authors/ exists). The round trip is tested on the pre-migration files by tests/articles-test.mjs.");
    } else if (mode === "--check" || mode === "--forward") {
      const { summary, diffs } = await check();
      console.log(`Round trip of ${summary.blog} blog and ${summary.astawan} Astawan articles: ${diffs.length ? diffs.length + " difference(s)" : "identical (apart from documented normalisations)"}`);
      for (const d of diffs) console.log("  " + d);
      if (diffs.length) { process.exitCode = 1; if (mode === "--forward") console.log("Nothing migrated."); }
      else if (mode === "--forward") {
        const s = forward(ROOT, { force: process.argv.includes("--force") });
        console.log(`Migrated: ${s.blog} blog articles, ${s.astawan} Astawan articles; created ${s.blogCategories} blog categories, ${s.topics} Astawan topics, ${s.authors} author(s).`);
      }
    } else if (mode === "--reverse") {
      reverse();
      console.log("Article files converted back to the old field shapes. The lists in content/blog-categories, content/astawan-topics and content/authors were not deleted.");
    } else {
      console.log("Usage: node scripts/migrate/articles.mjs --check | --forward [--force] | --reverse");
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

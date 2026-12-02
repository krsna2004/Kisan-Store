// Read-only proof that Phase 4 did not change article wording, images or content
// unintentionally. Compares a revision before Phase 4 (default f8121f9, the merge
// of Phases 1-3) with the working tree.
//
// - Every article file that existed before still exists, under the same name.
// - Text fields (titles, summaries, article text in both languages, image, alt
//   text, dates, slug, SEO fields, status, featured) are byte-identical.
// - Only the documented migration changes are allowed:
//     category  name -> slug of the same category/topic (same name after resolving)
//     author    name -> slug of the same author (same name, trimmed)
//     tags      comma text -> list with the same tags
//     content_type added to Astawan articles ("Original report")
// - No file under assets/ was added, changed or deleted (except the generated
//   smaller versions in assets/resized/).
// - The UPVC article still holds the C1/C2 tables exactly as before (4E not applied).
//
// Usage: node tests/content-integrity-check.mjs [--ref f8121f9]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { resolveArticles, tagList } from "../scripts/lib/articles.mjs";

const args = process.argv.slice(2);
const REF = args.includes("--ref") ? args[args.indexOf("--ref") + 1] : "f8121f9";
const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const problems = [];
let checks = 0;
const expect = (cond, msg) => { checks++; if (!cond) problems.push(msg); };

const UNCHANGED = ["title", "title_hi", "description", "description_hi", "content", "content_hi", "image", "image_alt",
  "date", "updated_date", "slug", "seo_title", "meta_description", "status", "featured", "source_name", "source_url"];
const ALLOWED_NEW = { astawan: ["content_type"], blog: [] };

for (const [section, dir] of [["blog", "content/blogs"], ["astawan", "content/astawan"]]) {
  const before = git("ls-tree", "--name-only", `${REF}:${dir}`).split("\n").filter(f => f.endsWith(".json"));
  const resolved = new Map(resolveArticles(section).articles.map(a => [a.sourceFile, a]));
  for (const file of before) {
    const old = JSON.parse(git("show", `${REF}:${dir}/${file}`));
    const cur = path.join(dir, file);
    expect(fs.existsSync(cur), `${cur}: article file missing (renamed or deleted)`);
    if (!fs.existsSync(cur)) continue;
    const now = JSON.parse(fs.readFileSync(cur, "utf8"));
    const shown = resolved.get(file);
    for (const key of UNCHANGED) {
      if (!(key in old) && !(key in now)) continue;
      if ((key === "source_name" || key === "source_url") && !old[key]) continue; // empty legacy fields
      expect(JSON.stringify(old[key]) === JSON.stringify(now[key]), `${cur}: "${key}" changed`);
    }
    if ("category" in old) expect(shown.category === String(old.category).trim(), `${cur}: category shows "${shown.category}", was "${old.category}"`);
    if ("author" in old && String(old.author).trim()) expect(shown.author === String(old.author).trim(), `${cur}: author shows "${shown.author}", was "${old.author}"`);
    if ("tags" in old) expect(JSON.stringify(tagList(now.tags)) === JSON.stringify(tagList(old.tags)), `${cur}: tags changed`);
    const added = Object.keys(now).filter(k => !(k in old));
    for (const k of added) expect(ALLOWED_NEW[section].includes(k), `${cur}: new field "${k}"`);
    const removed = Object.keys(old).filter(k => !(k in now) && !((k === "source_name" || k === "source_url" || k === "author") && !String(old[k]).trim()));
    expect(!removed.length, `${cur}: fields removed: ${removed.join(", ")}`);
    if (section === "astawan") expect(now.content_type === "Original report", `${cur}: content type "${now.content_type}"`);
  }
}

// No image or other asset changed.
// assets/resized/ holds generated smaller versions (Phase 9); the originals stay protected.
const assetChanges = git("diff", "--name-status", REF, "--", "assets/", ":(exclude)assets/resized/").trim();
expect(!assetChanges, `assets changed since ${REF}:\n${assetChanges}`);
const untracked = git("ls-files", "--others", "--exclude-standard", "--", "assets/", ":(exclude)assets/resized/").trim();
expect(!untracked, `untracked files in assets/: ${untracked}`);

// 4E not applied: the UPVC article still has the rows with the extra empty cell (C1)
// and the Hindi table as HTML in a code fence (C2).
const upvc = JSON.parse(fs.readFileSync("content/blogs/upvc-vs-cpvc-vs-pvc-pipes-differences-uses-and-which-is-best.json", "utf8"));
for (const row of ["Full form", "Composition", "Structure"]) {
  expect(new RegExp(`^\\| ${row} \\|  \\| `, "m").test(upvc.content), `C1: the '${row}' row no longer has its extra empty cell (4E applied?)`);
}
expect(/```[^\n]*\n[\s\S]*<table/i.test(upvc.content_hi || ""), "C2: the Hindi table is no longer HTML in a code fence (4E applied?)");

for (const p of problems) console.log("FAIL  " + p);
console.log(`Content integrity (${REF} -> working tree): ${checks} checks, ${problems.length} problem(s).`);
process.exitCode = problems.length ? 1 : 0;

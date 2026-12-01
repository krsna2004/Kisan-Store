// Dependency report: who references each asset, data file and script, and which
// references point at files that do not exist. Read-only; deletes nothing.
//
// Usage: node tests/deps-report.mjs [--json tests/baseline/dependencies.json]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";

const args = process.argv.slice(2);
const JSON_OUT = args.includes("--json") ? args[args.indexOf("--json") + 1] : "tests/baseline/dependencies.json";
const ROOT = process.cwd();
const SKIP_DIRS = new Set([".git", "node_modules", "tests", "docs"]);

function walk(dir, out = []) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(d.name)) continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p, out);
    else out.push(path.relative(ROOT, p).replace(/\\/g, "/"));
  }
  return out;
}

const files = walk(ROOT);
const TEXT_EXT = /\.(html|js|mjs|css|json|yml|yaml|xml|txt|md)$/i;

// Classify where a referencing file lives.
function kind(file) {
  if (file === ".pages.yml") return "cms-config";
  if (file.startsWith(".github/")) return "workflow";
  if (file.startsWith("scripts/")) return "build-script";
  if (/^content\/(blogs|astawan|updates|media)\//.test(file) || ["content/products.json", "content/homepage-promotions.json"].includes(file)) return "cms-content";
  if (file.startsWith("content/")) return "generated-data";
  if (/^(products|astawan)\/.+\.html$/.test(file)) return "generated-page";
  if (file.endsWith(".html")) return "page";
  if (/\.(js|css)$/.test(file)) return "site-code";
  if (file.endsWith(".md")) return "documentation";
  return "other";
}

const texts = files.filter(f => TEXT_EXT.test(f)).map(f => ({ file: f, kind: kind(f), text: fs.readFileSync(f, "utf8") }));

const basenameCount = {};
for (const f of files) basenameCount[path.basename(f)] = (basenameCount[path.basename(f)] || 0) + 1;

function referencesTo(target) {
  // When two files share a name (e.g. images/a.webp and slides/a.webp), match the
  // path below the top folder so one does not count as a reference to the other.
  const base = basenameCount[path.basename(target)] > 1 ? target.split("/").slice(-2).join("/") : path.basename(target);
  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Basename must not be preceded by another filename character (avoids "x-1000.jpg" matching "1000.jpg").
  const re = new RegExp(`(^|[^A-Za-z0-9_.-])${escaped}(?![A-Za-z0-9_-])`);
  return texts.filter(t => t.file !== target && re.test(t.text)).map(t => ({ file: t.file, kind: t.kind }));
}

function sizeKB(f) { return Math.round(fs.statSync(f).size / 102.4) / 10; }
function addedBy(f) {
  try {
    return execFileSync("git", ["log", "--diff-filter=A", "--format=%as %s", "--", f], { encoding: "utf8" }).trim().split("\n").pop();
  } catch { return ""; }
}

// Candidates: every asset, every generated data file, and site code at the root.
const candidates = files.filter(f =>
  /^assets\//.test(f) ||
  /^[^/]+\.(png|jpe?g|webp|svg|ico)$/i.test(f) ||
  /^content\/(product-pages\/|[^/]+-index\.json$|brands\.json$)/.test(f) ||
  /^[^/]+\.(js|css)$/.test(f)
);

const rows = candidates.map(f => {
  const refs = referencesTo(f);
  const kinds = [...new Set(refs.map(r => r.kind))].sort();
  const usedBySite = refs.some(r => ["page", "generated-page", "site-code", "cms-content", "generated-data"].includes(r.kind));
  const ext = path.extname(f);
  const stem = f.slice(0, -ext.length);
  const siblings = files.filter(o => o !== f && o.startsWith(stem + ".") && path.dirname(o) === path.dirname(f)).map(o => path.basename(o));
  let status;
  if (usedBySite) status = "in use";
  else if (refs.length) status = "referenced only by " + kinds.join(", ");
  else status = "no references found";
  return { file: f, sizeKB: sizeKB(f), status, referencedBy: kinds, examples: refs.slice(0, 4).map(r => r.file), siblings, added: addedBy(f) };
});

// Broken references: asset paths mentioned in site files that do not exist.
const missing = [];
const fileSet = new Set(files);
for (const t of texts) {
  if (["documentation", "workflow"].includes(t.kind)) continue;
  const text = /\.(m?js|css)$/.test(t.file) ? t.text.replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*$/gm, "$1") : t.text; // ignore code comments
  for (const m of text.matchAll(/(?:^|["'(\s=])\/?((?:assets|content)\/[A-Za-z0-9_\-./]+\.(?:png|jpe?g|webp|svg|gif|mp4|webm|json))/g)) {
    const ref = m[1];
    if (!fileSet.has(ref) && !ref.includes("${")) missing.push({ reference: ref, in: t.file });
  }
}
const uniqueMissing = [...new Map(missing.map(m => [m.reference + "|" + m.in, m])).values()];

// Byte-identical duplicates among assets.
const byHash = {};
for (const f of files.filter(f => /^assets\/|^[^/]+\.(png|jpe?g|webp)$/i.test(f))) {
  const h = crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
  (byHash[h] ||= []).push(f);
}
const duplicates = Object.values(byHash).filter(g => g.length > 1);

fs.mkdirSync(path.dirname(JSON_OUT), { recursive: true });
fs.writeFileSync(JSON_OUT, JSON.stringify({ generatedAt: new Date().toISOString(), files: rows, missingReferences: uniqueMissing, duplicates }, null, 2) + "\n");

const unused = rows.filter(r => r.status !== "in use");
console.log(`Checked ${rows.length} files: ${rows.length - unused.length} in use, ${unused.length} not used by the website.`);
for (const r of unused) console.log(`  ${r.file} (${r.sizeKB} KB) — ${r.status}${r.siblings.length ? " — siblings: " + r.siblings.join(", ") : ""}`);
console.log(`Missing files referenced: ${uniqueMissing.length}`);
for (const m of uniqueMissing) console.log(`  ${m.reference}  (in ${m.in})`);
console.log(`Byte-identical duplicate groups: ${duplicates.length}`);
for (const g of duplicates) console.log(`  ${g.join("  ==  ")}`);

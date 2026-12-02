// Phase 4E (owner approved): table corrections in the guide
// "UPVC vs CPVC vs PVC Pipes" (content/blogs/upvc-vs-cpvc-vs-pvc-pipes-…json).
//
//   C1   English comparison table: the rows "Full form", "Composition" and
//        "Structure" had one extra empty cell after the row label, which pushed
//        their values one column to the right. Only that empty cell is removed.
//   C2   Hindi comparison table (section 2) and
//   C2b  Hindi "which pipe for which use" table (section 7): both were HTML
//        inside a code block, so the page showed the HTML code. They become
//        Markdown tables with exactly the same cell text, in the same order.
//   C5   English "which pipe for which use" (section 7): the lines
//        "Requirement| Recommended option", "Cold-water supply| UPVC", … were
//        separate paragraphs. They become one Markdown table with the same text.
//
// No word is changed. Each fix is applied only where it is still needed, so the
// script can be run again safely. Everything outside these places stays
// byte-identical (checked here and by tests/content-integrity-check.mjs).
//
//   node scripts/migrate/upvc-tables.mjs --check     verify against the original (git), cell by cell
//   node scripts/migrate/upvc-tables.mjs --apply     write the corrected article
import fs from "node:fs";
import { execFileSync } from "node:child_process";

export const FILE = "content/blogs/upvc-vs-cpvc-vs-pvc-pipes-differences-uses-and-which-is-best.json";
export const ORIGINAL_REF = "f8121f9"; // the article before Phase 4
const C1_ROWS = ["Full form", "Composition", "Structure"];
const C5_HEADER = "Requirement| Recommended option";

const decode = s => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const line = cells => `| ${cells.join(" | ")} |`;
const markdownTable = (header, rows) => [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
const HTML_FENCE = /```[^\n]*\n(<div class="table-responsive">[\s\S]*?<\/table>\s*<\/div>)\n```/g;

/** C1: "| Full form |  | a | …" -> "| Full form | a | …" (only where the empty cell is still there). */
export function fixC1(content) {
  let out = content;
  for (const row of C1_ROWS) out = out.replace(new RegExp(`^(\\| ${row} \\|)  \\| `, "m"), "$1 ");
  return out;
}

/** Cells of an HTML table: { header: [...], rows: [[...]] }. */
export function htmlTableCells(block) {
  const cells = html => [...html.matchAll(/<(th|td)>([\s\S]*?)<\/\1>/g)].map(m => decode(m[2].trim()));
  const header = cells((block.match(/<thead>([\s\S]*?)<\/thead>/) || [])[1] || "");
  const rows = [...((block.match(/<tbody>([\s\S]*?)<\/tbody>/) || [])[1] || "").matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(m => cells(m[1]));
  return { header, rows };
}

/** C2 + C2b: every HTML table inside a code block -> Markdown table (same cells). */
export function fixHindiTables(contentHi) {
  return contentHi.replace(HTML_FENCE, (whole, block) => {
    const { header, rows } = htmlTableCells(block);
    if (!header.length || !rows.length || rows.some(r => r.length !== header.length)) throw new Error(`Hindi table has an unexpected shape: ${header.length} columns, rows ${rows.map(r => r.length)}`);
    for (const c of [...header, ...rows.flat()]) if (/[|\n]/.test(c)) throw new Error(`Hindi table cell "${c}" contains "|" or a line break.`);
    return markdownTable(header, rows);
  });
}

/** C5: the "Requirement| Recommended option" paragraphs -> one Markdown table. */
export function fixC5(content) {
  const start = content.indexOf(C5_HEADER);
  if (start === -1) return content; // already a table
  const lines = [];
  let end = start;
  for (const m of content.slice(start).matchAll(/([^\n|]+)\| ([^\n]+)\n*/gy)) {
    lines.push([m[1].trim(), m[2].trim()]);
    end += m[0].length;
  }
  // Keep the blank lines that followed the last row (before the next paragraph).
  const trailing = content.slice(start, end).match(/\n*$/)[0];
  const [header, ...rows] = lines;
  if (header.join("|") !== "Requirement|Recommended option" || rows.length < 1) throw new Error("C5: unexpected lines " + JSON.stringify(lines));
  return content.slice(0, start) + markdownTable(header, rows) + trailing + content.slice(end);
}

/** All 4E corrections applied to an article (a new object). Safe to run again. */
export function applyFixes(article) {
  return { ...article, content: fixC5(fixC1(article.content)), content_hi: fixHindiTables(article.content_hi) };
}

// ------------------------------------------------------------------ checks
/** Cells of every Markdown table in a text, in order. */
function markdownTables(text) {
  const tables = [];
  let cur = null;
  for (const l of text.split("\n")) {
    if (/^\|.*\|$/.test(l)) {
      if (/^\|( ?-{3,} ?\|)+$/.test(l.replace(/\s+/g, " "))) continue;
      (cur ||= []).push(l.replace(/^\|\s*|\s*\|$/g, "").split(/\s*\|\s*/));
    } else if (cur) { tables.push(cur); cur = null; }
  }
  if (cur) tables.push(cur);
  return tables;
}
const words = s => s.replace(/<[^>]+>/g, " ").replace(/```|-{3,}|\|/g, " ").replace(/\s+/g, " ").trim();

export function check(original, after) {
  const problems = [];
  // Words: identical (only table markup, empty cells and blank lines differ).
  if (words(after.content) !== words(original.content)) problems.push("English text: words changed");
  if (words(after.content_hi) !== words(original.content_hi)) problems.push("Hindi text: words changed");
  // C2/C2b: each Markdown table equals the HTML table it replaced, cell by cell.
  const html = [...original.content_hi.matchAll(HTML_FENCE)].map(m => { const t = htmlTableCells(m[1]); return [t.header, ...t.rows]; });
  const md = markdownTables(after.content_hi);
  if (JSON.stringify(md) !== JSON.stringify(html)) problems.push("Hindi tables differ from the original HTML tables");
  // C1 and C5: the English tables.
  const en = markdownTables(after.content);
  const comparison = en.find(t => t[0][0] === "Comparison");
  if (!comparison || comparison.some(r => r.length !== 4)) problems.push("C1: comparison table rows do not all have 4 cells");
  const original5 = [...original.content.matchAll(/^([^\n|#]+)\| ([^\n]+)$/gm)].map(m => [m[1].trim(), m[2].trim()]);
  const requirement = en.find(t => t[0][0] === "Requirement");
  if (!requirement || JSON.stringify(requirement) !== JSON.stringify(original5)) problems.push("C5: table differs from the original lines");
  const cells = html.flat(2).length + (requirement ? requirement.flat().length : 0) + (comparison ? comparison.flat().length : 0);
  return { problems, cells, tables: { english: en.length, hindi: md.length } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const mode = process.argv[2];
  try {
    const original = JSON.parse(execFileSync("git", ["show", `${ORIGINAL_REF}:${FILE}`], { encoding: "utf8" }));
    const current = JSON.parse(fs.readFileSync(FILE, "utf8"));
    const after = applyFixes(current);
    const fromOriginal = applyFixes(original);
    const { problems, cells, tables } = check(original, after);
    // The article text must be exactly the original with 4E applied (other fields
    // changed only by the documented Phase 4A migration, checked elsewhere).
    for (const k of ["content", "content_hi"]) if (after[k] !== fromOriginal[k]) problems.push(`${k} has other changes than 4E`);
    for (const k of Object.keys(current)) if (!["content", "content_hi"].includes(k) && JSON.stringify(after[k]) !== JSON.stringify(current[k])) problems.push(`field ${k} would change`);
    console.log(`4E: ${tables.english} English and ${tables.hindi} Hindi tables, ${cells} cells compared with the original. Problems: ${problems.length ? problems.join("; ") : "none"}.`);
    if (problems.length) process.exitCode = 1;
    else if (mode === "--apply") {
      fs.writeFileSync(FILE, JSON.stringify(after, null, 2) + "\n", "utf8");
      console.log(`Written: ${FILE}`);
    } else if (mode !== "--check") console.log("Usage: node scripts/migrate/upvc-tables.mjs --check | --apply");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

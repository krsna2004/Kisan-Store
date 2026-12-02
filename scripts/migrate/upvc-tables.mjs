// Phase 4E (owner approved): the two table corrections in the guide
// "UPVC vs CPVC vs PVC Pipes" (content/blogs/upvc-vs-cpvc-vs-pvc-pipes-…json).
//
//   C1  English table: the rows "Full form", "Composition" and "Structure" had one
//       extra empty cell after the row label, which pushed their values one
//       column to the right. Only that empty cell is removed.
//   C2  Hindi table: it was HTML inside a code block, so the page showed the HTML
//       code instead of a table. It becomes a Markdown table with exactly the
//       same cell text, in the same order.
//
// No word is changed. Everything outside these two places stays byte-identical
// (checked by --check and by tests/content-integrity-check.mjs).
//
//   node scripts/migrate/upvc-tables.mjs --check     show what would change, verify cell by cell
//   node scripts/migrate/upvc-tables.mjs --apply     write the corrected article
import fs from "node:fs";

export const FILE = "content/blogs/upvc-vs-cpvc-vs-pvc-pipes-differences-uses-and-which-is-best.json";
const C1_ROWS = ["Full form", "Composition", "Structure"];

const decode = s => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** C1: "| Full form |  | a | b | c |" -> "| Full form | a | b | c |". */
export function fixC1(content) {
  let out = content;
  for (const row of C1_ROWS) {
    const re = new RegExp(`^(\\| ${row} \\|)  \\| `, "m");
    if (!re.test(out)) throw new Error(`C1: row "${row}" does not have the extra empty cell (already fixed?).`);
    out = out.replace(re, "$1 ");
  }
  return out;
}

/** Cells of the HTML table inside the ``` code block: { header: [...], rows: [[...]] }. */
export function htmlTableCells(block) {
  const cells = tag => [...tag.matchAll(/<(th|td)>([\s\S]*?)<\/\1>/g)].map(m => decode(m[2].trim()));
  const header = cells((block.match(/<thead>([\s\S]*?)<\/thead>/) || [])[1] || "");
  const rows = [...((block.match(/<tbody>([\s\S]*?)<\/tbody>/) || [])[1] || "").matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(m => cells(m[1]));
  return { header, rows };
}

/** C2: the code block holding the HTML table -> Markdown table (same cells). */
export function fixC2(contentHi) {
  const m = contentHi.match(/```[^\n]*\n(<div class="table-responsive">[\s\S]*?<\/table>\s*<\/div>)\n```/);
  if (!m) throw new Error("C2: the Hindi HTML table in a code block was not found (already fixed?).");
  const { header, rows } = htmlTableCells(m[1]);
  if (header.length !== 4 || !rows.length || rows.some(r => r.length !== header.length)) throw new Error(`C2: unexpected table shape ${header.length} columns / ${rows.map(r => r.length)}`);
  for (const c of [...header, ...rows.flat()]) if (/[|\n]/.test(c)) throw new Error(`C2: cell "${c}" contains "|" or a line break.`);
  const line = cells => `| ${cells.join(" | ")} |`;
  const table = [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
  return { text: contentHi.replace(m[0], table), header, rows, table };
}

/** Both corrections applied to an article object (a new object). */
export function applyFixes(article) {
  return { ...article, content: fixC1(article.content), content_hi: fixC2(article.content_hi).text };
}

/** Cells of a Markdown table as the site's renderer reads them (for the cell-by-cell check). */
function markdownCells(table) {
  return table.split("\n").filter((l, i) => i !== 1).map(l => l.replace(/^\|\s*|\s*\|$/g, "").split(/\s*\|\s*/));
}

export function check(article) {
  const problems = [];
  const after = applyFixes(article);
  // C1: same words, three empty cells fewer.
  const words = s => s.replace(/[|\s-]+/g, " ").trim();
  if (words(after.content) !== words(article.content)) problems.push("C1 changed words");
  if (article.content.length - after.content.length !== 3 * 3) problems.push(`C1 removed ${article.content.length - after.content.length} characters, expected 9`);
  // C2: every cell, in order, identical to the HTML table.
  const { header, rows, table } = fixC2(article.content_hi);
  const back = markdownCells(table);
  const want = [header, ...rows];
  if (JSON.stringify(back) !== JSON.stringify(want)) problems.push("C2 cells differ from the HTML table");
  // Outside the code block, the Hindi text is unchanged.
  const fence = article.content_hi.match(/```[^\n]*\n<div class="table-responsive">[\s\S]*?<\/div>\n```/)[0];
  const [pre, post] = article.content_hi.split(fence);
  if (!after.content_hi.startsWith(pre) || !after.content_hi.endsWith(post)) problems.push("C2 changed text outside the table");
  // No other field changes.
  for (const k of Object.keys(article)) if (!["content", "content_hi"].includes(k) && JSON.stringify(after[k]) !== JSON.stringify(article[k])) problems.push(`field ${k} changed`);
  return { problems, cells: want.flat().length, after };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const mode = process.argv[2];
  const article = JSON.parse(fs.readFileSync(FILE, "utf8"));
  try {
    const { problems, cells, after } = check(article);
    console.log(`C1: 3 rows fixed. C2: ${cells} cells compared one by one. Problems: ${problems.length ? problems.join("; ") : "none"}.`);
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

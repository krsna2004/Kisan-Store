// Shows what Phase 2 changed in the website output compared with a baseline
// revision, ignoring the data-kisan-* marker attributes (which do not affect
// what visitors see). Usage: node tests/settings-diff.mjs [baseline-ref]
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const REF = process.argv[2] || "HEAD";
const files = execFileSync("git", ["diff", "--name-only", REF, "--", "*.html", "*.js"], { encoding: "utf8" })
  .split("\n").filter(f => f && !f.startsWith("scripts/") && !f.startsWith("tests/"));
const strip = s => s.replace(/ data-kisan-(href|text)="[^"]*"/g, "").replace(/ ?<!-- \/?kisan:structured-data -->\n?/g, "");
const changes = {};
for (const f of files) {
  const before = strip(execFileSync("git", ["show", `${REF}:${f}`], { encoding: "utf8" })).split("\n");
  const after = strip(fs.readFileSync(f, "utf8")).split("\n");
  const removed = before.filter(l => !after.includes(l));
  const added = after.filter(l => !before.includes(l));
  if (removed.length || added.length) changes[f] = { removed, added };
}
for (const [f, { removed, added }] of Object.entries(changes)) {
  console.log(`\n=== ${f}`);
  for (const l of removed) console.log(`- ${l.trim().slice(0, 260)}`);
  for (const l of added) console.log(`+ ${l.trim().slice(0, 260)}`);
}
console.log(`\n${Object.keys(changes).length} file(s) with visible or metadata changes; ${files.length - Object.keys(changes).length} changed only by marker attributes.`);

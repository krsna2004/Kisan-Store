// Checks .pages.yml against the files it edits.
//
// Pages CMS saves a file using only the fields listed in .pages.yml: any key in
// the file without a matching field would be DELETED on the next save. This test
// makes sure every key in each configured file has a field, that every select
// field offers the value currently stored, that required fields are filled, and
// that every configured path exists.
//
// Usage: node tests/cms-config-check.mjs        (needs python3 with PyYAML to read YAML)
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const config = JSON.parse(execFileSync("python3", ["-c",
  "import yaml,json,sys; print(json.dumps(yaml.safe_load(open('.pages.yml'))))"], { encoding: "utf8" }));
const problems = [];

function entries(list) {
  return list.flatMap(e => (e.type === "group" ? entries(e.items || []) : [e]));
}

function checkValue(value, fields, where) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return;
  const byName = Object.fromEntries((fields || []).map(f => [f.name, f]));
  for (const key of Object.keys(value)) {
    if (!byName[key]) problems.push(`${where}: key "${key}" has no field in .pages.yml (it would be deleted on save)`);
  }
  for (const f of fields || []) {
    const v = value[f.name];
    const label = `${where}.${f.name}`;
    if (f.required && (v === undefined || v === null || String(v).trim() === "")) problems.push(`${label}: required but empty`);
    if (v === undefined || v === null) continue;
    if (f.list && !Array.isArray(v)) problems.push(`${label}: field is a list but the stored value is not`);
    const items = f.list ? v : [v];
    if (f.type === "object") items.forEach((item, i) => checkValue(item, f.fields, f.list ? `${label}[${i}]` : label));
    if (f.type === "select") {
      const allowed = (f.options?.values || []).map(x => (typeof x === "object" ? x.value : x));
      const stored = f.options?.multiple ? (Array.isArray(v) ? v : [v]) : items;
      for (const x of stored) if (x !== "" && !allowed.includes(x)) problems.push(`${label}: stored value "${x}" is not one of the options`);
    }
    if (f.pattern && typeof v === "string" && v !== "" && !new RegExp(f.pattern).test(v)) problems.push(`${label}: stored value "${v}" does not match the field pattern`);
  }
}

let checked = 0;
for (const e of entries(config.content || [])) {
  if (!fs.existsSync(e.path)) { problems.push(`${e.name}: path ${e.path} does not exist`); continue; }
  const files = e.type === "collection"
    ? fs.readdirSync(e.path).filter(f => f.endsWith(".json")).map(f => `${e.path}/${f}`)
    : [e.path];
  for (const file of files) {
    const raw = fs.readFileSync(file, "utf8");
    if (!raw.trim()) continue; // Pages CMS writes an empty file when a list is emptied
    const data = JSON.parse(raw);
    const values = e.list ? data : [data];
    values.forEach((v, i) => checkValue(v, e.fields, e.list ? `${file}[${i}]` : file));
    checked++;
  }
}

if (problems.length) {
  console.log(`CMS configuration check: ${problems.length} problem(s) in ${checked} file(s):`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exitCode = 1;
} else {
  console.log(`CMS configuration check passed: ${checked} file(s) match their .pages.yml fields.`);
}

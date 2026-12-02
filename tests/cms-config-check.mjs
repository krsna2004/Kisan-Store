// Checks .pages.yml against the files it edits.
//
// Pages CMS saves a file using only the fields listed in .pages.yml: any key in
// the file without a matching field would be DELETED on the next save. This test
// makes sure every key in each configured file has a field, that every select
// field offers the value currently stored, that required fields are filled, and
// that every configured path exists. It also reads every file the way Pages CMS
// does, so a file the CMS cannot open (for example an empty list file) fails here.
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
    if (f.pattern && typeof v === "string" && v !== "" && !new RegExp(typeof f.pattern === "object" ? f.pattern.regex : f.pattern).test(v)) problems.push(`${label}: stored value "${v}" does not match the field pattern`);
  }
}

// Values a reference field may store: the target collection's entries rendered with options.value.
function referenceValues(name) {
  const target = entries(config.content || []).find(e => e.name === name);
  if (!target || !fs.existsSync(target.path)) return null;
  return target;
}
const referenceProblems = [];
function checkReferences(value, fields, where) {
  if (!value || typeof value !== "object") return;
  for (const f of fields || []) {
    const v = value[f.name];
    if (f.type === "object" && v) (f.list ? v : [v]).forEach((item, i) => checkReferences(item, f.fields, `${where}.${f.name}`));
    if (f.type !== "reference" || v === undefined || v === null || v === "") continue;
    const target = referenceValues(f.options?.collection);
    if (!target) { referenceProblems.push(`${where}.${f.name}: reference collection "${f.options?.collection}" is not configured`); continue; }
    const template = f.options?.value || "{path}";
    const allowed = new Set(fs.readdirSync(target.path).filter(x => x.endsWith(".json")).map(file => {
      const data = JSON.parse(fs.readFileSync(`${target.path}/${file}`, "utf8"));
      return template.replace(/\{(?:fields\.)?([\w.]+)\}/g, (m, key) => key === "path" ? `${target.path}/${file}` : String(key.split(".").reduce((o, k) => o?.[k], data) ?? ""));
    }));
    for (const x of Array.isArray(v) ? v : [v]) {
      if (!allowed.has(x)) referenceProblems.push(`${where}.${f.name}: "${x}" is not an entry of "${f.options.collection}" (the CMS picker would show it as missing)`);
    }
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
    // Read the file the way Pages CMS 3 does (src/shared/content-serialization.ts:
    // an empty file becomes {}; src/server/content/entry-editor.ts: a "list: true"
    // file must be an array, anything else must be an object). Otherwise the CMS
    // page fails with "Something went wrong".
    let data;
    try {
      data = raw.trim() ? JSON.parse(raw) : {};
    } catch (error) {
      problems.push(`${file}: invalid JSON, Pages CMS cannot open it (${error.message})`);
      continue;
    }
    if (e.list && !Array.isArray(data)) {
      problems.push(`${file}: Pages CMS cannot open "${e.label || e.name}": the file must contain a list ([] when empty)${raw.trim() ? "" : ", but it is empty"}`);
      continue;
    }
    if (!e.list && (data === null || typeof data !== "object" || Array.isArray(data))) {
      problems.push(`${file}: Pages CMS cannot open "${e.label || e.name}": the file must contain an object ({...})`);
      continue;
    }
    if (!raw.trim()) { checked++; continue; }
    const values = e.list ? data : [data];
    values.forEach((v, i) => checkValue(v, e.fields, e.list ? `${file}[${i}]` : file));
    values.forEach((v, i) => checkReferences(v, e.fields, e.list ? `${file}[${i}]` : file));
    checked++;
  }
}

problems.push(...referenceProblems);

// The Astawan "Type of Article" choices must be exactly the build's list
// (scripts/lib/articles.mjs CONTENT_TYPES), or the source rule could be skipped.
{
  const { CONTENT_TYPES } = await import("../scripts/lib/articles.mjs");
  const astawan = entries(config.content || []).find(e => e.path === "content/astawan");
  const field = (astawan?.fields || []).find(f => f.name === "content_type");
  const cms = (field?.options?.values || []).map(v => (typeof v === "object" ? v.value : v));
  const build = CONTENT_TYPES.map(t => t.value);
  if (JSON.stringify(cms) !== JSON.stringify(build)) problems.push(`Astawan "Type of Article" choices ${JSON.stringify(cms)} differ from the build's list ${JSON.stringify(build)}`);
}

// The build's own detection of Pages CMS list files (validate-content.mjs, which
// stops the build when such a file is empty) must find exactly the list files
// in .pages.yml, wherever they sit in the sidebar groups.
{
  const { cmsListFiles } = await import("../scripts/validate-content.mjs");
  const detected = cmsListFiles(fs.readFileSync(".pages.yml", "utf8")).map(x => x.path).sort();
  const actual = entries(config.content || []).filter(e => e.type === "file" && e.list === true).map(e => e.path).sort();
  if (JSON.stringify(detected) !== JSON.stringify(actual)) problems.push(`the content check detects list files ${JSON.stringify(detected)}, but .pages.yml has ${JSON.stringify(actual)}`);
}

// Phone-friendly setup (Phase 7): at most 5 sidebar groups, an "Add …" button and
// a default sort on every collection, file types on every media library, and
// every button's workflow exists and accepts the Pages CMS "payload" input.
{
  const groups = (config.content || []).filter(e => e.type === "group");
  if (groups.length > 5) problems.push(`${groups.length} sidebar groups; keep at most 5 for phones`);
  for (const e of entries(config.content || [])) {
    if (e.type !== "collection") continue;
    if (!e.create?.label) problems.push(`${e.label || e.name}: no create.label ("Add …" button text)`);
    if (!e.view?.default?.sort) problems.push(`${e.label || e.name}: no view.default.sort`);
  }
  for (const m of config.media || []) if (!m.categories && !m.extensions) problems.push(`media library ${m.name}: no categories or extensions (any file type could be uploaded)`);
  for (const a of config.actions || []) {
    const wf = `.github/workflows/${a.workflow}`;
    if (!fs.existsSync(wf)) { problems.push(`button "${a.label}": ${wf} does not exist`); continue; }
    if (!/workflow_dispatch:\s*\n\s+inputs:\s*\n\s+payload:/.test(fs.readFileSync(wf, "utf8"))) problems.push(`button "${a.label}": ${wf} does not accept the "payload" input`);
  }
}

if (problems.length) {
  console.log(`CMS configuration check: ${problems.length} problem(s) in ${checked} file(s):`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exitCode = 1;
} else {
  console.log(`CMS configuration check passed: ${checked} file(s) match their .pages.yml fields.`);
}

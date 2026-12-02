// Pages CMS coverage check (run by scripts/build.mjs and the "Check the website" button).
//
// Fails when:
//   1. a .pages.yml entry edits a path that no build step or website script reads
//      (a CMS edit there would change nothing on the website);
//   2. something under content/ is neither edited in Pages CMS nor written by the
//      build (it could only be changed by a developer, and would be forgotten);
//   3. a Pages CMS button (actions) starts a workflow that does not exist.
//
// Usage: node scripts/check-cms-coverage.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { GENERATED_PATHS } from "./lib/generated-paths.mjs";

export function coverageProblems() {
  let config;
  try {
    config = JSON.parse(execFileSync("python3", ["-c",
      "import yaml,json; print(json.dumps(yaml.safe_load(open('.pages.yml'))))"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
  } catch (error) {
    const e = new Error("python3 with PyYAML is needed to read .pages.yml");
    e.skipped = true;
    throw e;
  }
  const entries = list => list.flatMap(e => (e.type === "group" ? entries(e.items || []) : [e]));
  const cms = entries(config.content || []);
  const problems = [];

  // Code that reads content: build scripts and the website's own scripts.
  const files = [
    ...fs.readdirSync("scripts", { recursive: true }).filter(f => f.endsWith(".mjs")).map(f => path.join("scripts", f)),
    ...fs.readdirSync(".").filter(f => f.endsWith(".js"))
  ];
  const corpus = files.map(f => fs.readFileSync(f, "utf8")).join("\n");

  // 1. Every CMS entry is used.
  for (const e of cms) {
    const p = String(e.path || "");
    if (!corpus.includes(p)) problems.push(`Pages CMS "${e.label || e.name}" edits ${p}, but no build step or website script reads it.`);
  }

  // 2. Everything in content/ is edited in the CMS or generated.
  const cmsPaths = cms.map(e => String(e.path || ""));
  const covered = p => cmsPaths.some(c => p === c || p.startsWith(c + "/")) ||
    GENERATED_PATHS.some(g => (g.endsWith("/") ? (p + "/").startsWith(g) : p === g));
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => {
    const p = path.posix.join(dir, d.name);
    return d.isDirectory() ? walk(p) : [p];
  });
  for (const f of walk("content")) {
    if (path.basename(f) === ".gitkeep") continue;
    if (!covered(f)) problems.push(`${f} is not edited in Pages CMS and not written by the build.`);
  }

  // 3. Buttons start existing workflows.
  for (const a of config.actions || []) {
    if (!fs.existsSync(path.join(".github/workflows", String(a.workflow || "")))) problems.push(`Pages CMS button "${a.label}" starts ${a.workflow}, which does not exist in .github/workflows/.`);
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const problems = coverageProblems();
  if (problems.length) {
    console.error(`Pages CMS coverage check: ${problems.length} problem(s):`);
    for (const p of problems) console.error("  - " + p);
    process.exitCode = 1;
  } else {
    console.log("Pages CMS coverage check passed: every CMS entry is used by the website, and everything in content/ is edited in Pages CMS or generated.");
  }
}

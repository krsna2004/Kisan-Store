// Stages the build output for the workflow's commit, and nothing else.
//
// Fails (exit 1) if the build changed any file outside GENERATED_PATHS, so a
// bug in a generator can never commit changes to CMS content, templates or code.
import { execFileSync } from "node:child_process";
import { GENERATED_PATHS, isGenerated } from "../lib/generated-paths.mjs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

// -z output: NUL-separated, no quoting of unusual file names.
const entries = git("status", "--porcelain=v1", "-z", "--untracked-files=all").split("\0").filter(Boolean);
const changed = [];
for (let i = 0; i < entries.length; i++) {
  const status = entries[i].slice(0, 2);
  changed.push(entries[i].slice(3));
  if (status.startsWith("R") || status.startsWith("C")) i++; // skip the rename source
}

const unexpected = changed.filter(file => !isGenerated(file));
if (unexpected.length) {
  console.error("The build changed files that it must never change. Nothing was committed:");
  for (const file of unexpected) console.error(`  ${file}`);
  process.exit(1);
}

git("add", "--all", "--", ...GENERATED_PATHS);
const staged = git("diff", "--cached", "--name-only").split("\n").filter(Boolean);
console.log(staged.length ? `Staged ${staged.length} generated file(s):\n  ${staged.join("\n  ")}` : "No generated files changed.");

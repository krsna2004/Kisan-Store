// Build check: runs the build exactly as the GitHub workflow does, in a temporary
// copy of a git revision, and reports every generated file that differs from
// what is committed in that revision. Read-only for the working tree.
//
//   node tests/build-check.mjs              # check HEAD
//   node tests/build-check.mjs --ref main   # check another revision
//
// "Reproducible" means: building the committed sources produces exactly the
// committed generated files. Any diff is either an intended change (to be
// reviewed) or a bug.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const REF = args.includes("--ref") ? args[args.indexOf("--ref") + 1] : "HEAD";

// Build order used before scripts/build.mjs existed (baseline 3c95858).
const STEPS = [
  "scripts/build-blog-index.mjs",
  "scripts/build-product-catalog.mjs",
  "scripts/build-product-pages.mjs",
  "scripts/build-astawan-pages.mjs",
  "scripts/build-brands-index.mjs"
];

const run = (cmd, argv, cwd) => execFileSync(cmd, argv, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-build-check-"));
try {
  const sha = run("git", ["rev-parse", "--short", REF], process.cwd()).trim();
  run("sh", ["-c", `git archive ${sha} | tar -x -C "${tmp}"`], process.cwd());
  run("git", ["init", "-q"], tmp);
  run("git", ["add", "-A"], tmp);
  run("git", ["-c", "user.email=check@local", "-c", "user.name=check", "commit", "-qm", "base"], tmp);

  const started = Date.now();
  // Since Phase 1 the build has a single entry point; older revisions use the step list.
  const steps = fs.existsSync(path.join(tmp, "scripts/build.mjs")) ? ["scripts/build.mjs"] : STEPS;
  for (const step of steps) {
    if (!fs.existsSync(path.join(tmp, step))) continue;
    try {
      run("node", [step], tmp);
    } catch (error) {
      console.error(`BUILD FAILED at ${step}:\n${error.stderr || error.message}`);
      process.exit(1);
    }
  }
  const changes = run("git", ["status", "--porcelain"], tmp).trim();
  console.log(`Build of ${REF} (${sha}) finished in ${Date.now() - started} ms.`);
  if (!changes) {
    console.log("Reproducible: generated files are identical to the committed files.");
  } else {
    console.log("Generated files differ from the committed files:");
    console.log(changes);
    console.log(run("git", ["diff", "--stat"], tmp));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

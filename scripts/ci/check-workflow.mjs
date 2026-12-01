// Safety checks for the build workflow, run by the workflow itself and locally.
//
// 1. No infinite build loop: the workflow must push with the built-in
//    GITHUB_TOKEN. GitHub does not start new workflow runs for pushes made with
//    that token. A personal access token or deploy key would re-trigger the
//    workflow on its own commit, again and again.
// 2. Builds queue instead of cancelling: a running build must never be
//    cancelled half-way by a newer one.
//
// Usage: node scripts/ci/check-workflow.mjs [.github/workflows/build-blog-index.yml]
import fs from "node:fs";

const file = process.argv[2] || ".github/workflows/build-blog-index.yml";
const yml = fs.readFileSync(file, "utf8");
const problems = [];

for (const [, value] of yml.matchAll(/^\s*token:\s*(.+)$/gm)) {
  if (!/^\$\{\{\s*(secrets\.GITHUB_TOKEN|github\.token)\s*\}\}\s*$/.test(value.trim())) {
    problems.push(`checkout/push must use the built-in GITHUB_TOKEN, found "token: ${value.trim()}"`);
  }
}
for (const [secret] of yml.matchAll(/secrets\.[A-Za-z0-9_]+/g)) {
  if (secret !== "secrets.GITHUB_TOKEN") problems.push(`unexpected secret ${secret}: pushes must use GITHUB_TOKEN`);
}
if (/ssh-key:/.test(yml)) problems.push("checkout uses an SSH deploy key; pushes must use GITHUB_TOKEN");
if (!/^concurrency:\s*$/m.test(yml)) problems.push("missing top-level concurrency group");
if (!/cancel-in-progress:\s*false/.test(yml)) problems.push("concurrency must set cancel-in-progress: false (queue builds, never cancel a running one)");
if (/persist-credentials:\s*false/.test(yml)) problems.push("persist-credentials: false would stop the bot from pushing with GITHUB_TOKEN");

if (problems.length) {
  console.error(`Workflow safety check failed for ${file}:`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`Workflow safety check passed: ${file} pushes with GITHUB_TOKEN and queues builds.`);

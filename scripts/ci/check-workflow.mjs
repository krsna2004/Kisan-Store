// Safety checks for the build workflow, run by the workflow itself and locally.
//
// 1. No infinite build loop: the workflow must push with the built-in
//    GITHUB_TOKEN. GitHub does not start new workflow runs for pushes made with
//    that token. A personal access token or deploy key would re-trigger the
//    workflow on its own commit, again and again.
// 2. Builds queue instead of cancelling: a running build must never be
//    cancelled half-way by a newer one.
//
// 3. With --read-only (the "Check the website" workflow): read-only permissions,
//    no stored credentials, no secrets and no git push.
// 4. Pages CMS buttons: a workflow with workflow_dispatch must accept the
//    "payload" input that Pages CMS sends.
//
// Usage: node scripts/ci/check-workflow.mjs [workflow.yml] [--read-only]
import fs from "node:fs";

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith("--")) || ".github/workflows/build-blog-index.yml";
const yml = fs.readFileSync(file, "utf8");
const problems = [];
if (/workflow_dispatch:/.test(yml) && !/workflow_dispatch:\s*\n\s+inputs:\s*\n\s+payload:/.test(yml)) {
  problems.push('workflow_dispatch must accept the "payload" input (Pages CMS buttons send it)');
}
if (args.includes("--read-only")) {
  if (!/^permissions:\s*\n\s+contents:\s*read\s*$/m.test(yml)) problems.push("read-only workflow must set permissions: contents: read");
  if (!/persist-credentials:\s*false/.test(yml)) problems.push("read-only workflow must check out with persist-credentials: false");
  if (/secrets\./.test(yml)) problems.push("read-only workflow must not use secrets");
  if (/git\s+push|commit-generated/.test(yml)) problems.push("read-only workflow must not push or commit");
  if (problems.length) {
    console.error(`Workflow safety check failed for ${file}:`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`Workflow safety check passed: ${file} is read-only.`);
  process.exit(0);
}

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

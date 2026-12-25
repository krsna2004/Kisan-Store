// Release Manager gate for merging PRs via the owner's `gh` login (R3)
// and dispatching build-blog-index.yml so generated pages deploy immediately.
//
// Usage:
//   node scripts/release-pr.mjs <pr-number> [--supervised-confirm]
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const prNumber = args.find(a => /^\d+$/.test(a));
const supervisedConfirm = args.includes("--supervised-confirm");

if (!prNumber) {
  console.error("Usage: node scripts/release-pr.mjs <pr-number> [--supervised-confirm]");
  process.exit(1);
}

const gh = argv => execFileSync("gh", argv, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

let autoPublish = "false";
try {
  autoPublish = gh(["variable", "get", "AUTO_PUBLISH_ENABLED"]).toLowerCase();
} catch {
  autoPublish = "false";
}

console.log(`PR #${prNumber} | AUTO_PUBLISH_ENABLED=${autoPublish} | supervisedConfirm=${supervisedConfirm}`);
if (autoPublish !== "true" && !supervisedConfirm) {
  console.error("RELEASE BLOCKED: AUTO_PUBLISH_ENABLED is not 'true'. Re-run with --supervised-confirm only after explicit owner approval.");
  process.exit(2);
}

const pr = JSON.parse(gh(["pr", "view", prNumber, "--json", "state,baseRefName,headRefName,statusCheckRollup,mergeStateStatus"]));
if (pr.state !== "OPEN") {
  console.error(`RELEASE BLOCKED: PR #${prNumber} state is ${pr.state}.`);
  process.exit(1);
}
const failing = (pr.statusCheckRollup || []).filter(c => c.conclusion && !["SUCCESS", "SKIPPED", "NEUTRAL"].includes(c.conclusion));
const pending = (pr.statusCheckRollup || []).filter(c => !c.conclusion);
if (failing.length || pending.length) {
  console.error(`RELEASE BLOCKED: failing=${failing.length}, pending=${pending.length} status check(s).`);
  process.exit(1);
}

console.log(`Merging PR #${prNumber} (${pr.headRefName} -> ${pr.baseRefName})...`);
gh(["pr", "merge", prNumber, "--squash", "--delete-branch"]);
console.log(`PR #${prNumber} merged.`);

if (pr.baseRefName === "main") {
  // R3: Guarantee immediate rebuild even when merge does not trigger push workflow.
  console.log("Dispatching build-blog-index.yml on main...");
  gh(["workflow", "run", "build-blog-index.yml", "--ref", "main", "-f", "payload={}"]);
  console.log("Rebuild workflow dispatched on main.");
}

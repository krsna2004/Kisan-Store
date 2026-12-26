// Release gate: the only way an automated pull request is merged. Merges with the
// owner's `gh` login, makes sure one rebuild runs, and waits until the new page is live.
//
// Usage:
//   node scripts/release-pr.mjs <pr-number> [--supervised-confirm]
//
// --supervised-confirm: only after the owner has said yes to this pull request.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { BOT_BRANCH_RE, ALLOWED_BOT_FILE_RE, REQUIRED_CHECKS } from "./lib/bot-rules.mjs";

const SITE = "https://thekisanstore.in";
const WORKFLOW = "build-blog-index.yml";
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Why this pull request must not be merged; empty means it may. */
export function releaseProblems(pr) {
  const out = [];
  if (pr.state !== "OPEN") out.push(`it is ${pr.state}, not open`);
  if (pr.isDraft) out.push("it is still a draft");
  if (pr.baseRefName !== "main") out.push(`it goes to "${pr.baseRefName}", not main, so it would never reach the website. Change its base to main first`);
  if (pr.isCrossRepository) out.push("it comes from a copy (fork) of the repository");
  if (["DIRTY", "CONFLICTING"].includes(pr.mergeStateStatus)) out.push("it conflicts with main");

  const checks = (pr.statusCheckRollup || []).map(c => ({ name: c.name || c.context || "", result: String(c.conclusion || c.state || "").toUpperCase() }));
  const good = ["SUCCESS", "SKIPPED", "NEUTRAL"];
  for (const c of checks) if (!good.includes(c.result)) out.push(`check "${c.name}" is ${c.result.toLowerCase() || "still running"}`);

  const bot = String(pr.headRefName || "").startsWith("bot/");
  for (const name of bot ? REQUIRED_CHECKS : ["guard"]) {
    const runs = checks.filter(c => c.name === name);
    if (!runs.length) out.push(`check "${name}" has not run`);
    else if (!runs.some(c => c.result === "SUCCESS")) out.push(`check "${name}" has not succeeded`);
  }
  if (bot) {
    // The checks run the pull request's own copy of the scripts, so the file list is
    // read again here, by the copy on this computer.
    if (!BOT_BRANCH_RE.test(pr.headRefName)) out.push(`branch name "${pr.headRefName}" is not allowed for automation`);
    const files = (pr.files || []).map(f => f.path);
    if (!files.length || (Number.isInteger(pr.changedFiles) && files.length !== pr.changedFiles)) out.push("its full file list could not be read");
    for (const f of files) if (!ALLOWED_BOT_FILE_RE.test(f)) out.push(`automation may not change ${f}`);
  }
  return [...new Set(out)];
}

/** Public addresses of the articles in the pull request. */
export const articleUrls = files => (files || []).map(f => f.path.match(/^content\/(blogs|schemes|astawan)\/([a-z0-9-]+)\.json$/)).filter(Boolean)
  .map(m => `${SITE}/${m[1] === "blogs" ? "blog" : m[1]}/${m[2]}/`);

async function main() {
  const args = process.argv.slice(2);
  const prNumber = args.find(a => /^\d+$/.test(a));
  const supervisedConfirm = args.includes("--supervised-confirm");
  if (!prNumber) {
    console.error("Usage: node scripts/release-pr.mjs <pr-number> [--supervised-confirm]");
    process.exit(1);
  }
  const gh = argv => execFileSync("gh", argv, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

  let autoPublish = "false";
  try { autoPublish = gh(["variable", "get", "AUTO_PUBLISH_ENABLED"]).toLowerCase(); } catch { autoPublish = "false"; }
  console.log(`PR #${prNumber} | AUTO_PUBLISH_ENABLED=${autoPublish} | supervisedConfirm=${supervisedConfirm}`);
  if (autoPublish !== "true" && !supervisedConfirm) {
    console.error("RELEASE BLOCKED: AUTO_PUBLISH_ENABLED is not 'true'. Re-run with --supervised-confirm only after explicit owner approval.");
    process.exit(2);
  }

  const pr = JSON.parse(gh(["pr", "view", prNumber, "--json",
    "state,isDraft,baseRefName,headRefName,headRefOid,isCrossRepository,statusCheckRollup,mergeStateStatus,files,changedFiles"]));
  const problems = releaseProblems(pr);
  if (problems.length) {
    console.error(`RELEASE BLOCKED: PR #${prNumber}\n${problems.map(p => `  - ${p}`).join("\n")}`);
    process.exit(1);
  }

  // --match-head-commit: merge only the commit whose checks were read above.
  gh(["pr", "merge", prNumber, "--squash", "--delete-branch", "--match-head-commit", pr.headRefOid]);
  console.log(`PR #${prNumber} merged into main.`);

  // A merge with the owner's login starts the rebuild by itself. Start one by hand only
  // when none appears (merges made with GITHUB_TOKEN do not start it).
  const wait = Number(process.env.RELEASE_POLL_MS || 5000);
  let started = false;
  try {
    const sha = JSON.parse(gh(["pr", "view", prNumber, "--json", "mergeCommit"])).mergeCommit?.oid;
    for (let i = 0; sha && i < 6 && !started; i++) {
      if (i) await sleep(wait);
      started = JSON.parse(gh(["run", "list", "--workflow", WORKFLOW, "--commit", sha, "--json", "databaseId"])).length > 0;
    }
  } catch { started = false; }
  if (started) console.log("Rebuild already running on main.");
  else {
    gh(["workflow", "run", WORKFLOW, "--ref", "main", "-f", "payload={}"]);
    console.log("Rebuild started on main.");
  }

  for (const url of articleUrls(pr.files)) {
    let live = false;
    for (let i = 0; i < 40 && !live; i++) {
      if (i) await sleep(wait * 2);
      try { live = (await fetch(`${url}?check=${pr.headRefOid.slice(0, 8)}`, { signal: AbortSignal.timeout(15000) })).ok; } catch { live = false; }
    }
    console.log(live ? `LIVE: ${url}` : `NOT LIVE YET: ${url}. Look at the "${WORKFLOW}" run on GitHub.`);
    if (!live) process.exitCode = 3;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) await main();

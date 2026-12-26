// Release gate: the only way an automated pull request is merged. Merges with the
// owner's `gh` login, makes sure one rebuild runs, and waits until the new page is live.
//
// Usage:
//   node scripts/release-pr.mjs <pr-number> [--wait] [--supervised-confirm]
//
// --supervised-confirm: only after the owner has said yes to this pull request.
// --wait: wait up to 10 minutes for GitHub's checks to finish.
//
// Without --supervised-confirm it publishes only when the repository variable
// AUTO_PUBLISH_ENABLED is "true", and then only what the owner's schedule allows
// (autoProblems below). Everything else stays open for the owner.
//
// Exit codes: 0 live, 1 blocked, 2 the switch is off, 3 merged but not live yet, 5 waits for the owner.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { BOT_BRANCH_RE, ALLOWED_BOT_FILE_RE, REQUIRED_CHECKS, SCHEDULE, BOT_AUTHOR } from "./lib/bot-rules.mjs";
import { SECTIONS } from "./lib/articles.mjs";
import { storeToday } from "./lib/content.mjs";
import { botArticlesAt, servedUntil, recordProblems, recordFile } from "./lib/article-audit.mjs";

const SITE = "https://thekisanstore.in";
const WORKFLOW = "build-blog-index.yml";
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** True while a required check has not appeared or any check is unfinished. */
export function checksRunning(pr) {
  if (pr.state !== "OPEN") return false;
  const checks = pr.statusCheckRollup || [];
  const needed = String(pr.headRefName || "").startsWith("bot/") ? REQUIRED_CHECKS : ["guard"];
  return needed.some(n => !checks.some(c => c.name === n)) || checks.some(c => !(c.conclusion || c.state) || c.state === "PENDING");
}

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

/**
 * What else must hold when nobody is watching. `read(path)` returns a file of the pull
 * request or null, `isNew(path)` says whether main lacks it, `live` is botArticlesAt(main).
 */
export function autoProblems(pr, { read, isNew, live, today = storeToday() }) {
  if (!String(pr.headRefName || "").startsWith("bot/")) return ["only article pull requests can be published automatically"];
  const files = (pr.files || []).map(f => f.path).filter(f => f.startsWith("content/"));
  if (files.length !== 1) return [`it has ${files.length} articles; the schedule publishes one at a time`];
  const [file] = files, out = [];
  const section = Object.keys(SECTIONS).find(k => file.startsWith(SECTIONS[k].dir + "/"));
  const raw = read(file);
  let a, record = null;
  try { a = JSON.parse(raw); record = JSON.parse(read(recordFile(a.slug))); } catch { return ["its article or record cannot be read"]; }
  const plan = SCHEDULE[section];
  if (!isNew(file)) out.push("it changes an article that is already published");
  if (a.status !== "Published" || a.author !== BOT_AUTHOR) out.push("it is not a finished automated article");
  if (a.date !== today) out.push(`it is dated ${a.date}, not today`);
  if (!plan.categories.includes(a.category)) out.push(`"${a.category}" is a subject for the owner`);
  if (servedUntil(live, section, plan.everyDays, today)) out.push(`the schedule already has its ${section} article for ${plan.everyDays === 1 ? "today" : "this week"}`);
  out.push(...recordProblems(a, raw, record));
  if (record.audit?.disputed?.length) out.push(`the script could not find the quoted words of fact ${record.audit.disputed.join(", ")} on the source page`);
  return out;
}

/** Public addresses of the articles in the pull request. */
export const articleUrls = files => (files || []).map(f => f.path.match(/^content\/(blogs|schemes|astawan)\/([a-z0-9-]+)\.json$/)).filter(Boolean)
  .map(m => `${SITE}/${m[1] === "blogs" ? "blog" : m[1]}/${m[2]}/`);

async function main() {
  const args = process.argv.slice(2);
  const prNumber = args.find(a => /^\d+$/.test(a));
  const supervisedConfirm = args.includes("--supervised-confirm");
  if (!prNumber) {
    console.error("Usage: node scripts/release-pr.mjs <pr-number> [--wait] [--supervised-confirm]");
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

  const view = () => JSON.parse(gh(["pr", "view", prNumber, "--json",
    "state,isDraft,baseRefName,headRefName,headRefOid,isCrossRepository,statusCheckRollup,mergeStateStatus,files,changedFiles"]));
  let pr = view();
  const wait = Number(process.env.RELEASE_POLL_MS || 5000);
  for (let i = 0; args.includes("--wait") && i < 120 && checksRunning(pr); i++) { await sleep(wait); pr = view(); }
  const problems = releaseProblems(pr);
  if (problems.length) {
    console.error(`RELEASE BLOCKED: PR #${prNumber}\n${problems.map(p => `  - ${p}`).join("\n")}`);
    process.exit(1);
  }

  if (!supervisedConfirm) {
    const git = argv => execFileSync("git", argv, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
    git(["fetch", "--quiet", "origin", "main", pr.headRefName]);
    const show = (rev, file) => { try { return git(["show", `${rev}:${file}`]); } catch { return null; } };
    const waits = autoProblems(pr, { read: f => show(pr.headRefOid, f), isNew: f => show("origin/main", f) === null, live: botArticlesAt("origin/main") });
    if (waits.length) {
      console.error(`WAITS FOR THE OWNER: PR #${prNumber}\n${waits.map(p => `  - ${p}`).join("\n")}`);
      process.exit(5);
    }
  }

  // --match-head-commit: merge only the commit whose checks were read above.
  gh(["pr", "merge", prNumber, "--squash", "--delete-branch", "--match-head-commit", pr.headRefOid]);
  console.log(`PR #${prNumber} merged into main.`);

  // A merge with the owner's login starts the rebuild by itself. Start one by hand only
  // when none appears (merges made with GITHUB_TOKEN do not start it).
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

// Release gate: the only way an automated pull request is merged. Merges with the
// owner's `gh` login, makes sure a rebuild runs, and waits until the new pages are live.
// Several pull requests go out together: they share one wait for the checks and the website.
//
// Usage:
//   node scripts/release-pr.mjs <pr-number> [<pr-number> …] [--wait] [--supervised-confirm]
//
// --supervised-confirm: only after the owner has said yes to every pull request named.
// --wait: wait up to 10 minutes for GitHub's checks to finish.
//
// Without --supervised-confirm it publishes only when the repository variable
// AUTO_PUBLISH_ENABLED is "true", and then only what the owner's schedule allows
// (autoProblems below). Everything else stays open for the owner.
//
// Exit codes: 0 all live, 1 blocked, 2 the switch is off, 3 merged but not live yet, 5 waits for the owner.
// With several pull requests the code is that of the last one that did not go live; each has its own line.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { BOT_BRANCH_RE, ALLOWED_BOT_FILE_RE, REQUIRED_CHECKS, SCHEDULE, BOT_AUTHOR } from "./lib/bot-rules.mjs";
import { SECTIONS } from "./lib/articles.mjs";
import { storeToday } from "./lib/content.mjs";
import { botArticlesAt, servedUntil, recordProblems, recordFile } from "./lib/article-audit.mjs";
import { submitIndexNow } from "./integrations/indexnow.mjs";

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
  // What scripts/agent/submit.mjs found about a scheme's pages (schemeHolds).
  if (section === "schemes") {
    if (!Array.isArray(record?.hold)) out.push("its record does not say that a scheme may publish by itself");
    else out.push(...record.hold.map(why => `a scheme like this waits for the owner: ${why}`));
  }
  return out;
}

/** Public addresses of the articles in the pull request. */
export const articleUrls = files => (files || []).map(f => f.path.match(/^content\/(blogs|schemes|astawan)\/([a-z0-9-]+)\.json$/)).filter(Boolean)
  .map(m => `${SITE}/${m[1] === "blogs" ? "blog" : m[1]}/${m[2]}/`);

const gh = argv => execFileSync("gh", argv, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const POLL = Number(process.env.RELEASE_POLL_MS || 5000);

/** Checks and merges one pull request. Returns { code, line, urls, sha }. */
async function release(number, { wait, supervisedConfirm }) {
  const view = () => JSON.parse(gh(["pr", "view", number, "--json",
    "state,isDraft,baseRefName,headRefName,headRefOid,isCrossRepository,statusCheckRollup,mergeStateStatus,files,changedFiles"]));
  let pr = view();
  for (let i = 0; wait && i < 120 && checksRunning(pr); i++) { await sleep(POLL); pr = view(); }
  // The Antigravity run and the backup on GitHub (.github/workflows/publish-articles.yml)
  // can both reach the same pull request. Whoever comes second only waits for the website.
  if (pr.state === "MERGED") return { code: 0, line: `PR #${number} was already merged.`, urls: articleUrls(pr.files), sha: mergeSha(number) };
  const problems = releaseProblems(pr);
  if (problems.length) return { code: 1, line: `RELEASE BLOCKED: PR #${number}\n${problems.map(p => `  - ${p}`).join("\n")}` };

  if (!supervisedConfirm) {
    const git = argv => execFileSync("git", argv, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
    git(["fetch", "--quiet", "origin", "main", pr.headRefName]);
    const show = (rev, file) => { try { return git(["show", `${rev}:${file}`]); } catch { return null; } };
    const waits = autoProblems(pr, { read: f => show(pr.headRefOid, f), isNew: f => show("origin/main", f) === null, live: botArticlesAt("origin/main") });
    if (waits.length) return { code: 5, line: `WAITS FOR THE OWNER: PR #${number}\n${waits.map(p => `  - ${p}`).join("\n")}` };
  }

  // --match-head-commit: merge only the commit whose checks were read above. GitHub can refuse
  // for a moment right after another merge ("base branch was modified"), so it is asked again.
  for (let i = 1; ; i++) {
    try { gh(["pr", "merge", number, "--squash", "--delete-branch", "--match-head-commit", pr.headRefOid]); break; }
    catch (e) {
      if (view().state === "MERGED") break;
      if (i >= 4) return { code: 1, line: `RELEASE BLOCKED: PR #${number}\n  - GitHub did not merge it: ${String(e.stderr || e.message).trim().slice(0, 300)}` };
      await sleep(POLL);
    }
  }
  return { code: 0, line: `PR #${number} merged into main.`, urls: articleUrls(pr.files), sha: mergeSha(number) };
}

function mergeSha(number) {
  try { return JSON.parse(gh(["pr", "view", number, "--json", "mergeCommit"])).mergeCommit?.oid || ""; } catch { return ""; }
}

/**
 * The owner's switch, the repository variable AUTO_PUBLISH_ENABLED. GitHub's own token
 * cannot read variables, so on GitHub the workflow hands the value over in the same name.
 */
export function readSwitch(env = process.env) {
  try { return gh(["variable", "get", "AUTO_PUBLISH_ENABLED"]).toLowerCase(); }
  catch { return env.GITHUB_ACTIONS === "true" ? String(env.AUTO_PUBLISH_ENABLED || "false").trim().toLowerCase() : "false"; }
}

async function main() {
  const args = process.argv.slice(2);
  const numbers = [...new Set(args.filter(a => /^\d+$/.test(a)))];
  const options = { wait: args.includes("--wait"), supervisedConfirm: args.includes("--supervised-confirm") };
  if (!numbers.length) {
    console.error("Usage: node scripts/release-pr.mjs <pr-number> [<pr-number> …] [--wait] [--supervised-confirm]");
    process.exit(1);
  }

  const autoPublish = readSwitch();
  console.log(`PR ${numbers.map(n => `#${n}`).join(", ")} | AUTO_PUBLISH_ENABLED=${autoPublish} | supervisedConfirm=${options.supervisedConfirm}`);
  if (autoPublish !== "true" && !options.supervisedConfirm) {
    console.error("RELEASE BLOCKED: AUTO_PUBLISH_ENABLED is not 'true'. Re-run with --supervised-confirm only after explicit owner approval.");
    process.exit(2);
  }

  const urls = [];
  let sha = "";
  for (const n of numbers) {
    let r;
    try { r = await release(n, options); } catch (e) { r = { code: 1, line: `RELEASE BLOCKED: PR #${n}\n  - ${String(e.stderr || e.message).trim().slice(0, 300)}` }; }
    (r.code ? console.error : console.log)(r.line);
    if (r.code) process.exitCode = r.code;
    else { urls.push(...r.urls); sha = r.sha; }
  }
  if (!urls.length) return;

  // A merge with the owner's login starts the rebuild by itself. Start one by hand only
  // when none appears for the last merge (merges made with GITHUB_TOKEN do not start it).
  let started = false;
  try {
    for (let i = 0; sha && i < 6 && !started; i++) {
      if (i) await sleep(POLL);
      started = JSON.parse(gh(["run", "list", "--workflow", WORKFLOW, "--commit", sha, "--json", "databaseId"])).length > 0;
    }
  } catch { started = false; }
  if (started) console.log("Rebuild already running on main.");
  else {
    gh(["workflow", "run", WORKFLOW, "--ref", "main", "-f", "payload={}"]);
    console.log("Rebuild started on main.");
  }

  const liveUrls = [];
  await Promise.all(urls.map(async url => {
    let live = false;
    for (let i = 0; i < 40 && !live; i++) {
      if (i) await sleep(POLL * 2);
      try { live = (await fetch(`${url}?check=${sha.slice(0, 8) || Date.now()}`, { signal: AbortSignal.timeout(15000) })).ok; } catch { live = false; }
    }
    console.log(live ? `LIVE: ${url}` : `NOT LIVE YET: ${url}. Look at the "${WORKFLOW}" run on GitHub.`);
    if (live) {
      liveUrls.push(url);
      const hiUrl = url.replace(`${SITE}/`, `${SITE}/hi/`);
      try {
        if ((await fetch(`${hiUrl}?check=${sha.slice(0, 8) || Date.now()}`, { signal: AbortSignal.timeout(8000) })).ok) {
          liveUrls.push(hiUrl);
        }
      } catch { /* no Hindi counterpart or transient error */ }
    } else process.exitCode = 3;
  }));
  if (liveUrls.length && process.env.RELEASE_SKIP_INDEXNOW !== "1") {
    try {
      const r = await submitIndexNow(liveUrls);
      console.log(`IndexNow: submitted ${r.payload.urlList.length} live URL(s) -> HTTP ${r.status}`);
    } catch (e) {
      console.log(`IndexNow skipped: ${e.message}`);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) await main();

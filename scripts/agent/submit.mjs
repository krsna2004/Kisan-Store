// Last step of an automated article: run every check once, push, and open the pull
// request to main. Prints only what failed. Never merges.
//
//   node scripts/agent/submit.mjs <slug>
//
// The first submission and two fixes are allowed (MAX_SUBMISSIONS). The count is kept
// in the article's record, so a new session cannot start it again.
//
// Exit codes: 0 pull request ready, 1 fix the listed problems, 4 stop and hand over to a person.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import { findArticle, readRecord, writeRecord, recordFile, MAX_SUBMISSIONS, OWN_SOURCES } from "../lib/article-audit.mjs";

const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const stop = (message, code = 1) => { console.error(message); process.exit(code); };

const slug = process.argv[2];
const found = slug && findArticle(slug);
const record = found && readRecord(slug);
if (!found || !record) stop("Usage: node scripts/agent/submit.mjs <slug>   (an article made with scripts/agent/start.mjs)");
const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
if (branch !== record.branch) stop(`This article belongs to branch ${record.branch}, but the current branch is ${branch}.`);

if ((record.submissions || 0) >= MAX_SUBMISSIONS) stop(`STOP: ${MAX_SUBMISSIONS} submissions used. Do not try again. Give the owner the last failure and the branch ${branch}.`, 4);
record.submissions = (record.submissions || 0) + 1;
writeRecord(slug, record);

const files = [found.file, recordFile(slug), found.article.image].filter(f => f && fs.existsSync(f));
run("git", ["add", "--", ...files]);
const others = run("git", ["status", "--porcelain"]).split("\n").filter(l => l && !/^[AM]  /.test(l));
if (others.length) stop(`Only the article, its cover and its record may change. Also changed:\n${others.join("\n")}`);
run("git", ["commit", "--quiet", "-m", `bot(${record.category}): ${found.article.title}`]);

const guard = spawnSync(process.execPath, ["scripts/ci/bot-guard.mjs", "--base", "origin/main", "--head", "HEAD", "--branch", branch], { encoding: "utf8" });
if (guard.status !== 0) {
  const why = (guard.stderr || guard.stdout || "").trim().slice(0, 2500);
  const left = MAX_SUBMISSIONS - record.submissions;
  stop(`${why}\n\n${left ? `Fix only these. ${left} of ${MAX_SUBMISSIONS - 1} fixes left.` : "STOP: no fixes left. Give the owner this output."}`, left ? 1 : 4);
}

run("git", ["push", "--quiet", "--set-upstream", "origin", branch]);
const facts = record.facts || [];
const web = facts.filter(f => !OWN_SOURCES.includes(f.source));
const body = `${found.article.description}

**Page:** \`${found.url}\`
**Audit:** ${facts.length} facts. ${record.audit.found.length} quotes found on their source pages by script, ${record.audit.read_by_auditor.length} read by the auditor, ${facts.length - web.length} from the store or a calculation.

| # | Fact | Source |
|---:|---|---|
${facts.map((f, i) => `| ${i + 1} | ${String(f.claim).replace(/\|/g, "\\|").replace(/\s+/g, " ")} | ${OWN_SOURCES.includes(f.source) ? f.source : `<${f.source}>`}${(record.audit.disputed || []).includes(i + 1) ? " (**owner, please check:** the script could not find these words)" : record.audit.read_by_auditor.includes(i + 1) ? " (read by the auditor)" : ""} |`).join("\n")}

The quoted words are in \`${recordFile(slug)}\`. Screenshots are attached to the **preview** check of this pull request.

Published by \`scripts/release-pr.mjs\`: with the owner's yes, or by the schedule when \`AUTO_PUBLISH_ENABLED\` is \`true\`.`;
const bodyFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kisan-pr-")), "body.md");
fs.writeFileSync(bodyFile, body);
let url = "";
try { url = run("gh", ["pr", "view", branch, "--json", "url,state", "--jq", 'select(.state=="OPEN").url']); } catch { /* none yet */ }
if (url) run("gh", ["pr", "edit", branch, "--body-file", bodyFile]);
else url = run("gh", ["pr", "create", "--base", "main", "--head", branch, "--title", `bot(${record.category}): ${found.article.title}`, "--body-file", bodyFile]);
fs.rmSync(path.dirname(bodyFile), { recursive: true, force: true });
console.log(`READY FOR THE OWNER: ${url}\nAll checks passed here. GitHub now repeats them and takes the screenshots. Do not merge it yourself.`);

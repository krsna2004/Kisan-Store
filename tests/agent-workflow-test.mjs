// The article automation: what it lets through and what it stops.
//
//   1. article-audit.mjs: figures, Hindi, dates, sources, names, duplicates, evidence
//   2. the articles already on the website pass the English/Hindi comparison (no false alarms)
//   3. release-pr.mjs refuses unsafe merges
//   4. agent, skill and rule files are ones Antigravity can load, and stay small
//   5. start -> audit -> submit in a throwaway clone with a pretend GitHub
//
// Reads the repository and writes only to a temporary folder. No network.
// Usage: node tests/agent-workflow-test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import {
  articleProblems, recordProblems, numbersMissingFrom, topicOverlap, closest, realDate, contentSha, comparable, articlesHere, DUPLICATE_AT
} from "../scripts/lib/article-audit.mjs";
import { SECTIONS } from "../scripts/lib/articles.mjs";
import { releaseProblems, articleUrls, autoProblems, checksRunning } from "../scripts/release-pr.mjs";
import { dueToday, nextCategory } from "../scripts/agent/due.mjs";
import { SCHEDULE, BOT_AUTHOR } from "../scripts/lib/bot-rules.mjs";
import { checkFacts } from "../scripts/agent/audit.mjs";
import { htmlToText, publicUrl } from "../scripts/agent/source.mjs";
import { sweep, pastDeadlines } from "../scripts/agent/sweep.mjs";

let passed = 0, failed = 0;
const ok = (cond, name, detail = "") => {
  if (cond) passed++;
  else { failed++; console.error(`FAIL  ${name}${detail ? `\n      ${String(detail).slice(0, 700)}` : ""}`); }
};
const has = (list, re, name) => ok(list.some(p => re.test(p)), name, JSON.stringify(list));

// ------------------------------------------------------------------ 1. article checks
const TODAY = "2026-12-26";
const URL1 = "https://www.example.gov.in/scheme";
const article = {
  title: "Drip Kit Subsidy for Small Farms", title_hi: "छोटे खेतों के लिए ड्रिप किट अनुदान", slug: "drip-kit-subsidy-small-farms",
  category: "irrigation-solar-subsidies", description: "Get 50% of the cost.", description_hi: "लागत का 50% पाएँ।",
  content: "Farmers get 50% of the cost, up to ₹15,000.\n\n## Who can apply\n\nTwo papers are needed.", content_hi: "किसानों को लागत का ५०% मिलता है, अधिकतम ₹15,000।\n\n## कौन आवेदन कर सकता है\n\nदो कागज चाहिए।",
  author: "the-kisan-store-desk", date: TODAY, status: "Published", related_articles: [], related_products: [],
  seo_title: "Drip Kit Subsidy | The Kisan Store", meta_description: "Small farms get half the cost of a drip kit. See who can apply and which papers to keep ready.", image_alt: "Drip pipe in a field", sources: [{ name: "Scheme page", url: URL1, checked: TODAY }]
};
const facts = [{ claim: "50% of the cost, up to ₹15,000", source: URL1, quote: "assistance of 50% of cost, maximum Rs. 15000 per farmer" }];
const check = (change = {}, opts = {}) => articleProblems({ ...article, ...change }, { section: "schemes", today: TODAY, others: [], ...opts });

ok(check().length === 0, "a good article has no problems", check().join("; "));
has(check({ content_hi: article.content_hi.replace("15,000", "18,000") }), /Hindi has figures the English does not: 18000/, "a different Hindi amount is caught");
has(check({ content_hi: article.content_hi.replace("15,000", "18,000") }), /missing figures from the English: 15000/, "the missing English amount is named");
has(check({ content_hi: article.content }), /mostly not Hindi/, "English text in the Hindi field is caught");
has(check({ content_hi: article.content_hi.replace("## ", "") }), /1 headings, Hindi has 0/, "a dropped Hindi section is caught");
has(check({ seo_title: "Drip Kit Subsidy | Kisan Store" }), /in full/, "the short store name is caught");
has(check({ sources: [{ ...article.sources[0], checked: "2026-99-99" }] }), /no real checked date/, "an impossible date is caught");
has(check({ sources: [{ ...article.sources[0], checked: "2027-01-05" }] }), /in the future/, "a future date is caught");
has(check({ sources: [{ ...article.sources[0], checked: "2026-11-01" }] }), /55 days ago/, "an old check is caught");
has(check({ sources: [] }, { section: "blog" }), /at least one source/, "a buying guide without a source is caught");
has(check({ meta_description: "Too short." }), /only 10 characters/, "a short description is caught before submitting");
has(check({ related_articles: ["no-such-page"] }), /does not exist/, "a related article that does not exist is caught");
has(check({ related_products: ["no-such-product"] }), /does not exist/, "a related product that does not exist is caught");
has(check({}, { others: [{ section: "blog", slug: "small-farm-drip-kit-guide", title: "Small Farm Drip Kit Subsidy Guide", file: "x.json", branch: "bot/x" }] }), /waiting on branch bot\/x/, "the same topic on an unmerged branch is caught");

ok(!realDate("2026-02-30") && realDate("2028-02-29"), "real calendar dates only");
ok(numbersMissingFrom("2 हेक्टेयर", "two hectares").length === 0, "a figure matches its word");
ok(numbersMissingFrom("₹1,50,000", "₹150000").length === 0, "Indian and plain thousands match");
ok(!numbersMissingFrom("[x](/blog/size-20w-40/)", "").length, "link addresses are not figures");
ok(numbersMissingFrom("## Step 4: Raise the tank\n4. Check it", "").length === 0, "step and list numbering are not figures");
ok(comparable("“50 %  – ₹15,000”") === comparable('"50 % - ₹15000"'), "quotes compare without typography");

const record = { facts, audit: { verdict: "pass", content_sha: "", found: [1], read_by_auditor: [] } };
const raw = JSON.stringify(article);
record.audit.content_sha = contentSha(raw, record);
ok(recordProblems(article, raw, record).length === 0, "a full record has no problems", recordProblems(article, raw, record).join("; "));
has(recordProblems(article, raw, null), /no record file/, "an article without a record is caught");
has(recordProblems(article, raw + " ", record), /changed after the audit/, "a change after the audit is caught");
has(recordProblems(article, raw, { ...record, facts: [{ ...facts[0], quote: facts[0].quote.replace("15000", "12000") }] }), /not in the quoted words: 15000/, "a claim that its quote does not support is caught");
has(recordProblems({ ...article, content: article.content + " Apply in 15 days." }, raw, record), /no fact behind them: 15/, "a figure without a fact is caught");
has(recordProblems(article, raw, { ...record, facts: [{ ...facts[0], source: "https://other.example.com/" }] }), /not in the article's sources/, "a fact from an unlisted source is caught");
has(recordProblems(article, raw, { ...record, audit: null }), /not passed by the auditor/, "an unaudited article is caught");
has(recordProblems(article, raw, { ...record, audit: { ...record.audit, found: [] } }), /not confirmed on their source page: 1/, "an unconfirmed fact is caught");

const page = "<html><style>x</style><body><table><tr><td>Assistance of 50% of&nbsp;cost,</td><td>maximum Rs. 15,000 per farmer</td></tr></table></body></html>";
const states = await checkFacts([...facts, { claim: "x 9", source: URL1, quote: "nine hundred farmers were paid" }, { claim: "open 7 to 7", source: "store" }, { claim: "b", source: "https://b.gov.in/", quote: "words on a closed page" }],
  async u => (u === URL1 ? { text: htmlToText(page) } : { problem: "HTTP 403" }));
ok(states.map(s => s.state).join() === "found,open,own,open", "quotes are looked up on the page", JSON.stringify(states));
ok(/NOT on the page/.test(states[1].why) && states[3].why === "HTTP 403", "an invented quote and a closed page are told apart");
ok(!publicUrl("http://localhost/x") && !publicUrl("http://192.168.1.1/") && !publicUrl("http://[::1]/") && !publicUrl("file:///etc/passwd") && publicUrl(URL1), "only public pages are opened");

// ------------------------------------------------------------------ 2. no false alarms on real articles
const live = articlesHere().filter(a => a.status === "Published").map(a => ({ ...a, full: JSON.parse(fs.readFileSync(a.file, "utf8")) }));
for (const a of live.filter(a => a.full.content_hi && a.full.content_hi.length > a.full.content.length * 0.25)) {
  const gap = [...numbersMissingFrom(a.full.content, a.full.content_hi), ...numbersMissingFrom(a.full.content_hi, a.full.content)];
  ok(!gap.length, `${a.slug}: English and Hindi figures agree`, gap.join(", "));
}
for (const a of live) {
  const near = closest(a, live.filter(b => b !== a), DUPLICATE_AT);
  ok(!near.length, `${a.slug}: not mistaken for another topic`, near.map(n => n.slug).join(", "));
}
ok(topicOverlap({ title: "Tractor Hitch Pins and Linch Pin Sizes", slug: "tractor-hitch-linch-pins" }, { title: "Tractor Linkage Pins, Linch Pins and High-Tensile Bolt Guide", slug: "tractor-linkage-pins-bolts-guide" }) >= DUPLICATE_AT, "a reworded tractor pins guide is seen as the same topic");
ok(topicOverlap({ title: "Tractor Battery Buying Guide", slug: "tractor-battery-guide" }, { title: "Tractor Linkage Pins, Linch Pins and High-Tensile Bolt Guide", slug: "tractor-linkage-pins-bolts-guide" }) < DUPLICATE_AT, "another tractor topic is allowed");

// ------------------------------------------------------------------ 3. release gate
const good = {
  state: "OPEN", isDraft: false, baseRefName: "main", headRefName: "bot/plumbing-2026-12-26", isCrossRepository: false, mergeStateStatus: "CLEAN", changedFiles: 1,
  files: [{ path: "content/blogs/tap-guide.json" }],
  statusCheckRollup: [{ name: "guard", conclusion: "SUCCESS" }, { name: "preview", conclusion: "SUCCESS" }]
};
const release = change => releaseProblems({ ...good, ...change });
ok(release({}).length === 0, "a good pull request may be merged", release({}).join("; "));
has(release({ baseRefName: "automation/agent-pipeline" }), /not main/, "PR 30's mistake (wrong base) is refused");
has(release({ statusCheckRollup: [] }), /"guard" has not run/, "no checks at all is refused");
has(release({ statusCheckRollup: [good.statusCheckRollup[0]] }), /"preview" has not run/, "a missing preview is refused");
has(release({ statusCheckRollup: [good.statusCheckRollup[0], { name: "preview", conclusion: "" }] }), /still running/, "a running check is refused");
has(release({ statusCheckRollup: [{ name: "guard", conclusion: "SKIPPED" }, good.statusCheckRollup[1]] }), /has not succeeded/, "a skipped check is refused");
has(release({ changedFiles: 2, files: [...good.files, { path: "scripts/ci/bot-guard.mjs" }] }), /may not change scripts/, "automation that edits its own checks is refused");
has(release({ changedFiles: 140 }), /file list/, "a file list that is cut short is refused");
has(release({ isCrossRepository: true }), /fork/, "a fork is refused");
has(release({ isDraft: true }), /draft/, "a draft is refused");
ok(articleUrls(good.files)[0] === "https://thekisanstore.in/blog/tap-guide/", "the live address is worked out from the files");

// ------------------------------------------------------------------ 3b. publishing without the owner
{
  const file = `content/schemes/${article.slug}.json`;
  const pr = { ...good, headRefName: "bot/schemes-2026-12-26", files: [{ path: file }, { path: `.agents/state/articles/${article.slug}.json` }] };
  const auto = ({ art = article, rec = {}, live = [], isNew = true, today = TODAY, prChange = {} } = {}) => {
    const text = JSON.stringify(art), r = { ...record, ...rec };
    r.audit = { ...r.audit, content_sha: contentSha(text, r), ...(rec.audit || {}) };
    return autoProblems({ ...pr, ...prChange }, { read: f => (f === file ? text : f.startsWith(".agents/") ? JSON.stringify(r) : null), isNew: () => isNew, live, today });
  };
  ok(auto().length === 0, "a due, audited article is published by the schedule", auto().join("; "));
  has(auto({ live: [{ section: "schemes", date: TODAY }] }), /already has its schemes article for today/, "a second scheme on one day waits");
  ok(!auto({ live: [{ section: "schemes", date: "2026-12-25" }, { section: "blog", date: TODAY }] }).length, "yesterday's scheme and today's guide do not block it");
  has(auto({ isNew: false }), /already published/, "a change to a published article waits");
  has(auto({ today: "2026-12-27" }), /not today/, "an old article waits");
  has(auto({ rec: { audit: { disputed: [1], found: [], read_by_auditor: [1] } } }), /could not find the quoted words of fact 1/, "a disputed quote waits");
  has(auto({ rec: { audit: { verdict: "fail" } } }), /not passed/, "a failed audit waits");
  has(auto({ art: { ...article, category: "store-news" } }), /subject for the owner/, "store news waits");
  has(auto({ art: { ...article, status: "Draft" } }), /not a finished/, "a draft waits");
  has(auto({ prChange: { headRefName: "claude/redesign" } }), /only article pull requests/, "code is never published automatically");
  has(auto({ prChange: { files: [{ path: file }, { path: "content/schemes/two.json" }] } }), /2 articles/, "two articles at once wait");
  has(autoProblems(pr, { read: () => null, isNew: () => true, live: [], today: TODAY }), /cannot be read/, "a missing record waits");
  ok(checksRunning({ ...good, statusCheckRollup: [] }) && checksRunning({ ...good, statusCheckRollup: [good.statusCheckRollup[0], { name: "preview", conclusion: "" }] }) && !checksRunning(good), "it knows when checks are still running");

  const due = change => dueToday({ live: [], waiting: [], all: [], today: TODAY, ...change });
  ok(due({}).due.map(d => d.section).join() === "blog,schemes,astawan", "all three are due on the first day");
  const lived = [{ section: "blog", date: TODAY }, { section: "schemes", date: "2026-12-25" }, { section: "astawan", date: "2026-12-20" }];
  ok(due({ live: lived }).due.map(d => d.section).join() === "schemes", "a guide today and an Astawan article 6 days ago are enough", JSON.stringify(due({ live: lived })));
  ok(due({ live: [{ section: "astawan", date: "2026-12-19" }] }).due.some(d => d.section === "astawan"), "Astawan is due again after 7 days");
  ok(!due({ waiting: [{ section: "schemes", date: TODAY, category: "x" }] }).due.some(d => d.section === "schemes"), "an article waiting in a pull request is not written twice");
  ok(due({ waiting: [1, 2, 3, 4].map(n => ({ section: "blog", date: `2026-12-2${n + 1}` })) }).stopped, "four stuck articles stop the writing");
  ok(nextCategory(["a", "b", "c"], [{ category: "a", date: "2026-12-26" }, { category: "b", date: "2026-12-20" }, { category: "c", date: "2026-12-24" }]) === "b" && nextCategory(["a", "b"], [{ category: "a", date: "2026-01-01" }]) === "b", "categories take turns");
  for (const [section, { categories }] of Object.entries(SCHEDULE)) for (const c of categories) ok(fs.existsSync(`${SECTIONS[section].categoriesDir}/${c}.json`), `scheduled category ${c} exists`);
  const local = { category: "weather-climate", content_type: "Original report" };
  has(check(local, { section: "astawan" }), /someone was there/, "automation cannot write an original report");
  ok(!check({ ...local, content_type: "Based on other sources" }, { section: "astawan" }).length, "a sourced Astawan article is fine");
  has(check({ ...local, content_type: "Information guide", sources: [] }, { section: "astawan" }), /at least one source/, "an Astawan article without a source is caught");
}

// ------------------------------------------------------------------ 4. agent files
// Antigravity (antigravity.google/docs/subagents, /skills, /rules, read 26 Dec 2026): agents need
// name and description; model is inherit, flash or pro; AGENTS.md is sent on every turn.
const front = file => Object.fromEntries((fs.readFileSync(file, "utf8").match(/^---\n([\s\S]*?)\n---\n/)?.[1] || "").split("\n").map(l => l.match(/^([\w-]+):\s*(.*)$/)).filter(Boolean).map(m => [m[1], m[2]]));
const ACTIVE = ["content-creator", "blog-auditor", "thumbnail-designer"];
for (const name of fs.readdirSync(".agents/agents")) {
  const f = front(`.agents/agents/${name}/agent.md`);
  ok(f.name === name && f.description?.length > 40, `agent ${name} has a name and description`);
  ok((f.subagent === "true") === ACTIVE.includes(name) && f.mainAgent === "false", `agent ${name} is ${ACTIVE.includes(name) ? "available" : "switched off"}`);
  if (ACTIVE.includes(name)) ok(["inherit", "flash", "pro"].includes(f.model), `agent ${name} has a valid model tier`);
}
const skills = fs.readdirSync(".agents/skills");
for (const s of skills) {
  const f = front(`.agents/skills/${s}/SKILL.md`);
  ok(f.name === s && f.description?.length > 40 && f.description.length <= 1024, `skill ${s} has a name and description`);
}
const LIMITS = { "AGENTS.md": 3500, ".agents/agents/content-creator/agent.md": 3500, ".agents/agents/blog-auditor/agent.md": 2500, ".agents/agents/thumbnail-designer/agent.md": 2000, ".agents/skills/publish-article/SKILL.md": 3000 };
for (const [f, max] of Object.entries(LIMITS)) ok(fs.statSync(f).size <= max, `${f} is at most ${max} bytes (every agent pays for it)`, fs.statSync(f).size);
const guide = ["AGENTS.md", ...ACTIVE.map(a => `.agents/agents/${a}/agent.md`), ...skills.map(s => `.agents/skills/${s}/SKILL.md`), "docs/agent-workflow.md"].map(f => fs.readFileSync(f, "utf8")).join("\n");
for (const [ref] of guide.matchAll(/\b(?:scripts|docs|tests)\/[\w./-]+\.(?:mjs|md)\b/g)) ok(fs.existsSync(ref), `${ref}, named in the agent files, exists`);

// sweep
ok(pastDeadlines("Work must be finished by **31 March 2026**.\nPassed on 17 December 2025.", TODAY).join() === "31 March 2026", "a passed last date is found, other dates are not");
{
  const r = await sweep({ today: "2027-04-02", fetcher: async u => ({ ok: !/rajkisan/.test(u), status: /rajkisan/.test(u) ? 404 : 200 }) });
  ok(r.checked === live.length, "the sweep looks at every published article");
  ok(r.flags.some(f => f.slug === "irrigation-pipeline-subsidy-rajasthan" && /gone \(HTTP 404\)/.test(f.why)), "the sweep reports a dead source", JSON.stringify(r.flags));
  ok(r.flags.some(f => f.slug === "irrigation-pipeline-subsidy-rajasthan" && /31 March 2027/.test(f.why)), "the sweep reports a passed last date");
  ok(r.flags.some(f => /last checked 2026-12-25/.test(f.why)), "the sweep reports a scheme not checked for 90 days");
}

// ------------------------------------------------------------------ 5. start -> audit -> submit
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-agent-test-"));
try {
  const git = (args, cwd) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const site = path.join(TMP, "site"), remote = path.join(TMP, "remote.git"), bin = path.join(TMP, "bin");
  fs.mkdirSync(site); fs.mkdirSync(bin);
  execFileSync("sh", ["-c", `git ls-files -co --exclude-standard -z | xargs -0 cp --parents -t "${site}/"`]);
  // Without the articles automation has really published: today's would use up the day's place, and
  // one on the same topic as the test article would stop it.
  for (const { file, author } of articlesHere().map(a => ({ file: a.file, author: JSON.parse(fs.readFileSync(a.file, "utf8")).author }))) {
    if (author === BOT_AUTHOR) fs.rmSync(path.join(site, file));
  }
  git(["init", "-q", "--bare", "-b", "main", remote], TMP);
  git(["init", "-q", "-b", "main"], site);
  for (const [k, v] of [["user.name", "test"], ["user.email", "test@example.com"], ["commit.gpgsign", "false"]]) git(["config", k, v], site);
  git(["add", "-A"], site); git(["commit", "-q", "-m", "site"], site);
  git(["remote", "add", "origin", remote], site); git(["push", "-q", "origin", "main"], site);
  if (fs.existsSync("node_modules")) fs.symlinkSync(path.resolve("node_modules"), path.join(site, "node_modules"));
  // A pretend gh that only writes down what it was asked.
  fs.writeFileSync(path.join(bin, "gh"), `#!/bin/sh\necho "$@" >> "${TMP}/gh.log"\ncase "$1 $2" in "pr create") echo https://github.com/x/y/pull/1;; *) exit 1;; esac\n`, { mode: 0o755 });
  const node = (...args) => {
    const r = spawnSync(process.execPath, args, { cwd: site, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GITHUB_STEP_SUMMARY: "" } });
    return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
  };

  // An article waiting on a branch that never reached main, like the tractor pins guide.
  git(["switch", "-q", "-c", "bot/tractor-spares-2026-12-25"], site);
  fs.writeFileSync(path.join(site, "content/blogs/tractor-linkage-pins-bolts-guide.json"), JSON.stringify({ title: "Tractor Linkage Pins, Linch Pins and High-Tensile Bolt Guide", slug: "tractor-linkage-pins-bolts-guide", category: "tractor-spares" }));
  git(["add", "-A"], site); git(["commit", "-q", "-m", "pins"], site); git(["push", "-q", "origin", "HEAD"], site); git(["switch", "-q", "main"], site);

  let r = node("scripts/agent/start.mjs", "tractor-spares");
  ok(r.code === 0 && /NOT on main: branch bot\/tractor-spares-2026-12-25/.test(r.out), "start shows an article stranded on another branch", r.out);
  r = node("scripts/agent/start.mjs", "tractor-spares", "--title", "Tractor Hitch Pins and Linch Pin Sizes", "--slug", "tractor-hitch-linch-pins");
  ok(r.code === 3 && /ALREADY WRITTEN/.test(r.out), "start refuses the same topic in other words", r.out);
  r = node("scripts/agent/start.mjs", "no-such-category");
  ok(r.code === 1 && /irrigation-solar-subsidies/.test(r.out), "start lists the valid categories");

  const slug = "drip-kit-subsidy-small-farms";
  r = node("scripts/agent/start.mjs", "irrigation-solar-subsidies", "--title", article.title, "--slug", slug);
  ok(r.code === 0 && /Branch: bot\/schemes-\d{4}-\d\d-\d\d$/m.test(r.out), "start makes the branch and the files", r.out);
  const branch = git(["branch", "--show-current"], site);
  ok(git(["rev-parse", "HEAD"], site) === git(["rev-parse", "origin/main"], site), "the branch starts from main");

  const file = path.join(site, `content/schemes/${slug}.json`), rec = path.join(site, `.agents/state/articles/${slug}.json`);
  const draft = JSON.parse(fs.readFileSync(file, "utf8"));
  const today = draft.date;
  const full = { ...draft, title_hi: article.title_hi, description: article.description, description_hi: article.description_hi, content: article.content, content_hi: article.content_hi.replace("15,000", "18,000"),
    image: "assets/images/schemes/irrigation-pipeline-subsidy-rajasthan.jpg", image_alt: "Drip pipe in a field", seo_title: article.seo_title, meta_description: article.meta_description, tags: ["Drip"], sources: [{ name: "Scheme page", url: URL1, checked: today }] };
  fs.writeFileSync(file, JSON.stringify(full, null, 2) + "\n");
  fs.writeFileSync(rec, JSON.stringify({ ...JSON.parse(fs.readFileSync(rec, "utf8")), facts }, null, 2) + "\n");
  // The source page, as if source.mjs had just read it.
  const cache = path.join(site, ".agents/tmp/sources");
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(path.join(cache, crypto.createHash("sha1").update(URL1).digest("hex") + ".txt"), htmlToText(page) + "\n" + "Scheme details. ".repeat(20));

  r = node("scripts/agent/audit.mjs", slug);
  ok(/18000/.test(r.out) && /OPEN THE PAGE AND CHECK \(0\)/.test(r.out), "the evidence sheet names the wrong Hindi amount and finds the quote", r.out);
  ok(node("scripts/agent/audit.mjs", slug, "--pass").code === 1, "an article with a wrong Hindi amount cannot be passed");
  r = node("scripts/agent/submit.mjs", slug);
  ok(r.code === 1 && /18000/.test(r.out) && /2 of 2 fixes left/.test(r.out), "submit stops it too, and counts", r.out);
  ok(!fs.existsSync(path.join(TMP, "gh.log")) && !git(["ls-remote", "origin", branch], site), "nothing is pushed when a check fails");

  fs.writeFileSync(file, JSON.stringify({ ...full, content_hi: article.content_hi }, null, 2) + "\n");
  r = node("scripts/agent/submit.mjs", slug);
  ok(r.code === 1 && /not passed by the auditor/.test(r.out), "a fixed article still needs the auditor", r.out);
  r = node("scripts/agent/audit.mjs", slug, "--pass");
  ok(r.code === 0 && /1 facts found on their pages/.test(r.out), "the auditor can pass the right article", r.out);
  r = node("scripts/agent/submit.mjs", slug);
  const log = fs.existsSync(path.join(TMP, "gh.log")) ? fs.readFileSync(path.join(TMP, "gh.log"), "utf8") : "";
  ok(r.code === 0 && /READY FOR THE OWNER/.test(r.out), "submit opens the pull request", r.out);
  ok(/pr create --base main/.test(log) && !/pr merge/.test(log), "to main, and never merges", log);
  ok(git(["diff", "--name-only", "origin/main...HEAD"], site).split("\n").every(f => f.startsWith(".agents/state/articles/") || f.startsWith("content/schemes/")), "only the article and its record are committed");
  r = node("scripts/agent/submit.mjs", slug);
  ok(r.code === 4 && /STOP/.test(r.out), "a fourth submission is refused", r.out);

  // The release script itself, with a pretend GitHub: switch off, switch on, second article the same day.
  const head = git(["rev-parse", "HEAD"], site);
  const prJson = JSON.stringify({ ...good, headRefName: branch, headRefOid: head, changedFiles: 2, files: [{ path: `content/schemes/${slug}.json` }, { path: `.agents/state/articles/${slug}.json` }] });
  const pretend = variable => fs.writeFileSync(path.join(bin, "gh"), `#!/bin/sh\necho "$@" >> "${TMP}/gh2.log"\ncase "$1 $2" in\n"variable get") echo ${variable};;\n"pr view") case "$*" in *mergeCommit*) echo '{"mergeCommit":{"oid":"abc"}}';; *) cat "${TMP}/pr.json";; esac;;\n"run list") echo '[{"databaseId":1}]';;\nesac\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(TMP, "pr.json"), prJson);
  const log2 = () => (fs.existsSync(path.join(TMP, "gh2.log")) ? fs.readFileSync(path.join(TMP, "gh2.log"), "utf8") : "");
  // No live website here: the check for the page is cut short by a fetch that always answers.
  fs.writeFileSync(path.join(TMP, "fetch.mjs"), "globalThis.fetch = async () => ({ ok: true });\n");
  const releaseRun = (...args) => node("--import", path.join(TMP, "fetch.mjs"), "scripts/release-pr.mjs", "7", ...args);
  pretend("false");
  r = releaseRun("--wait");
  ok(r.code === 2 && !/pr merge/.test(log2()), "with the switch off nothing is published", r.out);
  pretend("true");
  r = releaseRun("--wait");
  ok(r.code === 0 && /pr merge 7 --squash --delete-branch --match-head-commit/.test(log2()) && /LIVE: https:\/\/thekisanstore\.in\/schemes\/drip-kit/.test(r.out), "with the switch on a due article is published", r.out);
  ok(/Rebuild already running/.test(r.out) && !/workflow run/.test(log2()), "and the website is rebuilt once");
  fs.rmSync(path.join(TMP, "gh2.log"));
  git(["push", "-q", "origin", `${branch}:main`], site); // now it is on main
  r = releaseRun();
  ok(r.code === 5 && /WAITS FOR THE OWNER/.test(r.out) && /already has its schemes article/.test(r.out) && !/pr merge/.test(log2()), "the next one the same day waits for the owner", r.out);
  r = node("scripts/agent/due.mjs");
  ok(r.code === 0 && /DUE blog/.test(r.out) && /done schemes/.test(r.out) && /waiting: Tractor Linkage|DUE astawan/.test(r.out), "due.mjs counts what is on main", r.out);

  // A bot may not rewrite somebody else's published article.
  git(["switch", "-q", "main"], site); git(["switch", "-q", "-c", "bot/plumbing-2026-12-26"], site);
  const owned = path.join(site, "content/blogs/water-tank-size-buying-guide.json");
  fs.writeFileSync(owned, JSON.stringify({ ...JSON.parse(fs.readFileSync(owned, "utf8")), author: "the-kisan-store-desk" }, null, 2));
  git(["commit", "-qam", "overwrite"], site);
  r = node("scripts/ci/bot-guard.mjs", "--base", "main", "--head", "HEAD", "--branch", "bot/plumbing-2026-12-26");
  ok(r.code === 1 && /not written by the automation/.test(r.out), "the owner's published article cannot be overwritten", r.out);
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}

console.log(`Agent workflow: ${passed} passed, ${failed} failed.`);
if (failed) process.exitCode = 1;

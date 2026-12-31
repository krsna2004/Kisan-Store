// The article automation: what it lets through and what it stops.
//
//   1. article-audit.mjs and source-check.mjs: figures, names, units, Hindi, dates, sources, duplicates
//   2. the articles already on the website pass the English/Hindi comparison (no false alarms)
//   3. release-pr.mjs refuses unsafe merges
//   4. agent, skill and rule files are ones Antigravity can load, and stay small
//   5. start -> source -> submit in a throwaway clone with a pretend GitHub, two articles at the same moment
//
// Reads the repository and writes only to a temporary folder. No network.
// Usage: node tests/agent-workflow-test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  articleProblems, recordProblems, numbersMissingFrom, topicOverlap, closest, realDate, contentSha, comparable, articlesHere, DUPLICATE_AT
} from "../scripts/lib/article-audit.mjs";
import { SECTIONS } from "../scripts/lib/articles.mjs";
import { releaseProblems, articleUrls, autoProblems, checksRunning } from "../scripts/release-pr.mjs";
import { dueToday, nextCategory } from "../scripts/agent/due.mjs";
import { SCHEDULE, BOT_AUTHOR } from "../scripts/lib/bot-rules.mjs";
import { sourceProblems, sourceKind, sourcesProblem, strangeNames, schemeHolds, datesIn } from "../scripts/lib/source-check.mjs";
import { htmlToText, mainText, excerpt, openPages, publicUrl } from "../scripts/agent/source.mjs";
import { inspect } from "../scripts/agent/submit.mjs";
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

const figures = [{ n: "50", url: URL1, words: "assistance of 50% of cost" }, { n: "15000", url: URL1, words: "maximum rs. 15000 per farmer" }];
const raw = JSON.stringify(article);
const record = { figures, own: [], hold: [], check: { verdict: "pass", content_sha: contentSha(raw, { figures, own: [] }) } };
const signed = (art, r) => { const text = JSON.stringify(art), out = { ...record, ...r }; return recordProblems(art, text, { ...out, check: { verdict: "pass", content_sha: contentSha(text, out) } }); };
ok(recordProblems(article, raw, record).length === 0, "a full record has no problems", recordProblems(article, raw, record).join("; "));
has(recordProblems(article, raw, null), /no record file/, "an article without a record is caught");
has(recordProblems(article, raw + " ", record), /changed after it was compared/, "a change after the comparison is caught");
has(recordProblems(article, raw, { ...record, check: null }), /not compared with its source pages/, "an article that was never compared is caught");
has(signed(article, { figures: [figures[0], { ...figures[1], words: "maximum rs. 12000" }] }), /15000 is not in the words/, "evidence that does not hold the figure is caught");
has(signed({ ...article, content: article.content + " Apply in 15 days." }), /no page was found for: 15/, "a figure without evidence is caught");
has(signed(article, { figures: [figures[0], { ...figures[1], url: "https://other.example.com/" }] }), /not in the article's sources/, "evidence from an unlisted page is caught");

// The comparison with the pages. The scheme page is the myScheme one behind the article of 27 December 2026.
const row = (n, what, a, b, c, d) => `<tr><td>${n}</td><td><p>${what}</p></td><td>20 B.H.P. to more than 35 B.H.P.</td><td>50 percent of the price or maximum ₹${a}-₹${b}, whichever is less</td><td>40 percent of the price or maximum ₹${c}-₹${d}, whichever is less</td></tr>`;
const schemeHtml = `<html><head><title>Krishi Yantra</title><style>x</style></head><body><nav><a>Home 99</a></nav><main><h1>Krishi Yantra</h1><p>${"The Agriculture Department of the Rajasthan government gives a subsidy on farm machines bought from an authorized dealer. ".repeat(3)}</p>
<table><tr><th>S. No.</th><th>Machine</th><th>Horsepower</th><th>SC/ST/small/marginal and women farmers</th><th>Other category farmers</th></tr>
${row(1, "Seed drill", "15,000", "28,000", "12,000", "22,400")}${row(3, "Rotovator", "42,000", "50,400", "34,000", "40,300")}${row(6, "Chisel plow", "10,000", "20,000", "8,000", "16,000")}</table>
<p>Not have received a grant for the same type of agricultural implement in the last three years.</p><p>Aadhar Card, Caste certificate, Copy of tractor registration certificate.</p><p>Apply at the nearest e-Mitra centre or on Raj Kisan.</p>
<p>${"The grant is paid into the bank account of the farmer after the machine and its bill have been looked at by the department. ".repeat(6)}</p></main><footer>Call 1800</footer></body></html>`;
const pageText = mainText(schemeHtml);
ok(!/Home 99|Call 1800/.test(pageText), "menus and footers stay out of a brief");
ok(/3 \| Rotovator \| 20 B\.H\.P\. to more than 35 B\.H\.P\. \| 50 percent/.test(pageText), "a table row stays one line with its label", pageText.slice(0, 900));
ok(pageText.split("gives a subsidy on farm machines").length === 4 && mainText(schemeHtml.replace("</main>", `<p>${"The grant is paid into the bank account of the farmer after the machine and its bill have been looked at by the department. ".repeat(6)}</p></main>`)).length === pageText.length, "a page that prints itself twice is read once");
ok(excerpt(`start\n${"filler line\n".repeat(900)}the subsidy is 40 percent\n${"more\n".repeat(900)}`, 500, "subsidy").includes("40 percent"), "--find brings the right part of a long document");
const schemePages = [{ url: "https://www.myscheme.gov.in/schemes/ky", title: "Krishi Yantra", text: pageText }];
const yantra = {
  title: "Farm Machine Subsidy in Rajasthan", description: "Rajasthan pays part of the price of farm machines.",
  content: "Small, marginal, SC, ST and women farmers get 50% of the price, and other farmers get 40%. The limit is up to ₹50,400 for a rotavator and up to ₹28,000 for a seed drill.\n\n## Limits\n\n| Machine | 50% group | 40% group |\n|---|---|---|\n| Seed drill | ₹15,000 to ₹28,000 | ₹12,000 to ₹22,400 |\n| Rotavator | ₹42,000 to ₹50,400 | ₹34,000 to ₹40,300 |\n| Chisel plough | ₹10,000 to ₹20,000 | ₹8,000 to ₹16,000 |\n\n## Who can apply\n\nYou must not have had a grant for the same machine in the last 3 years.",
  content_hi: "छोटे, सीमांत, SC, ST और महिला किसानों को कीमत का 50% और बाकी किसानों को 40% मिलता है। रोटावेटर पर ₹50,400 और सीड ड्रिल पर ₹28,000 तक।\n\n## सीमा\n\n| मशीन | 50% समूह | 40% समूह |\n|---|---|---|\n| सीड ड्रिल | ₹15,000 से ₹28,000 | ₹12,000 से ₹22,400 |\n| रोटावेटर | ₹42,000 से ₹50,400 | ₹34,000 से ₹40,300 |\n| चिज़ल प्लाऊ | ₹10,000 से ₹20,000 | ₹8,000 से ₹16,000 |\n\n## कौन आवेदन करे\n\nपिछले 3 साल में उसी मशीन पर अनुदान न लिया हो।"
};
const compared = (change = {}, own = [], section = "schemes") => sourceProblems({ ...yantra, ...change }, schemePages, { section, own }).problems;
ok(sourceProblems(yantra, schemePages, { section: "schemes" }).figures.every(f => !numbersMissingFrom(f.n, f.words).length), "the evidence of every figure shows that figure, also far along a table row");
const both = f => ({ content: f(yantra.content), content_hi: f(yantra.content_hi) });
const swapLabels = s => { const l = s.split("\n"), at = l.map((x, i) => (/^\|.*₹/.test(x) ? i : -1)).filter(i => i >= 0), [i, j] = [at[0], at[2]], a = l[i].split("|"), b = l[j].split("|"); [a[1], b[1]] = [b[1], a[1]]; l[i] = a.join("|"); l[j] = b.join("|"); return l.join("\n"); };
const swapColumns = s => s.split("\n").map(l => (/^\|.*₹/.test(l) ? (c => [c[0], c[1], c[3], c[2], c[4]].join("|"))(l.split("|")) : l)).join("\n");
ok(compared().length === 0, "a right article agrees with its page", compared().join("; "));
has(compared(both(s => s.replaceAll("50,400", "54,000"))), /none of the pages: 54000/, "an amount that is not on the page is caught");
has(compared(both(swapLabels)), /belongs to something else/, "amounts given to the wrong machine are caught, in both languages alike");
has(compared(both(swapColumns)), /another order than on the page/, "two mixed-up columns are caught, in both languages alike");
has(compared({ content: yantra.content.replace("₹50,400 for a rotavator and up to ₹28,000 for a seed drill", "₹28,000 for a rotavator and up to ₹50,400 for a seed drill") }), /belongs to something else/, "swapped amounts in a sentence are caught");
has(compared(both(s => s.replace("last 3 years", "last 6 years").replace("पिछले 3 साल", "पिछले 6 साल"))), /6 year/, "a figure that is on the page with another meaning is caught by its unit");
has(compared({ content: yantra.content.replace("last 3 years", "last two years") }), /none of the pages.*2/, "a wrong figure written as a word is caught");
has(compared({ content_hi: yantra.content_hi.replace("₹12,000 से ₹22,400", "₹22,400 से ₹12,000") }), /table row “\| Seed drill/, "a slip in one Hindi row is caught");
has(compared({ content: yantra.content + " Apply on the Rajsamand Sewa portal." }), /names.*rajsamand/, "an invented name is caught");
has(compared({}, ["We think 45% is fair"]), /cannot have "own" lines/, "a scheme cannot lean on the store's own word");
has(compared({}, ["We think 45% is fair"], "blog"), /money and percentages need a page/, "nor a guide for money or rates");
ok(!compared({ content: yantra.content + " We are open from 7 in the morning.", content_hi: yantra.content_hi + " दुकान सुबह 7 बजे खुलती है।" }, ["The store opens at 7"], "blog").length, "the store's own hours need no page");
ok(strangeNames("Ask for it.\n\n## Pipes And Tanks\n\n- Use Teflon tape", [{ text: "tape" }]).join() === "teflon", "headings and first words are not taken for names");
const shop = [{ url: "https://www.pipe-seller.example.com/x", title: "", text: "Always check the rubber gasket under the lid before you close the filter bowl again and then tighten it by hand only." }];
has(sourceProblems({ ...yantra, content: "Always check the rubber gasket under the lid before you close the filter bowl again and then tighten it.", content_hi: "जाँचें" }, shop, { section: "blog" }).problems, /copied from pipe-seller/, "another site's sentence is caught");

ok(sourceKind("https://rajkisan.rajasthan.gov.in/x") === "official" && sourceKind("https://www.astralpipes.com/x") === "maker" && sourceKind("https://en.wikipedia.org/wiki/X") === "refused" && sourceKind("https://fakegov.in/x") === "other" && sourceKind("https://notastralpipes.com/") === "other", "pages are sorted by who speaks");
ok(sourcesProblem("schemes", ["https://a.gov.in/", "https://news.example.com/"]) && !sourcesProblem("schemes", ["https://a.gov.in/"]), "a scheme rests on official pages only");
ok(/myscheme/.test(sourcesProblem("schemes", ["https://www.myscheme.gov.in/schemes/ky", "https://a.gov.in/"])), "myScheme is not a source for a scheme");
{
  ok(datesIn("Posted On: 9 JUL 2026. 17 दिसम्बर 2026, Dec 2, 2026 and 2026-01-15, 31/12/2026; 45 days, 31 February 2026").sort().join() === "2026-01-15,2026-07-09,2026-12-02,2026-12-17,2026-12-31", "dates are read in the shapes government pages use", datesIn("Posted On: 9 JUL 2026. 17 दिसम्बर 2026, Dec 2, 2026 and 2026-01-15, 31/12/2026").join());
  const open = "Farmers can apply online until 31 March 2027.";
  const pages = [{ url: "https://a.gov.in/", text: `17 December 2026\n${open}` }, { url: "https://b.gov.in/", text: "Updated 26-03-2021\nRates" }];
  const holds = change => schemeHolds({ sources: pages.map(p => p.url), pages, openNow: open, today: TODAY, ...change });
  const now = { today: "2026-12-26" };
  ok(holds(now).length === 0, "two official pages, one recent, open by its own words: may publish", holds(now).join("; "));
  has(holds({ ...now, sources: ["https://a.gov.in/"] }), /fewer than two/, "one page waits");
  has(holds({ today: "2028-01-01" }), /last 180 days/, "old pages wait");
  has(holds({ ...now, openNow: "" }), /applications are open/, "no sentence about applying waits");
  has(holds({ ...now, openNow: "Farmers can apply online at any time they like." }), /applications are open/, "a sentence that is on no page waits");
  has(holds({ ...now, pages: [{ url: "https://a.gov.in/", text: "17 December 2026\nApplications are closed for now." }, pages[1]], openNow: "Applications are closed for now." }), /applications are open/, "closed is not open");
}
ok(sourcesProblem("blog", ["https://one-shop.example.com/a", "https://one-shop.example.com/b"]) && !sourcesProblem("blog", ["https://one.example.com/", "https://two.example.org/"]) && !sourcesProblem("blog", ["https://www.jaquar.com/x"]), "one unknown shop is not enough for a guide");
{
  const r = await openPages(["https://a.gov.in/", "https://www.quora.com/x", "https://b.gov.in/"], { read: async u => (u.includes("a.gov") ? { text: "Title\nBody" } : { problem: "HTTP 403" }) });
  ok(r.pages.length === 1 && r.pages[0].title === "Title" && r.unusable.length === 2, "closed and refused pages are named, the rest is used", JSON.stringify(r));
}
ok(inspect({ title: "x" }, { section: "blog", slug: "x", category: "plumbing", date: TODAY, pages: [] }).problems[0].startsWith("empty: title_hi"), "an unfinished draft is named as such");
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
  statusCheckRollup: [{ name: "guard", conclusion: "SUCCESS" }, { name: "preview", conclusion: "SKIPPED" }]
};
const release = change => releaseProblems({ ...good, ...change });
ok(release({}).length === 0, "a good pull request may be merged", release({}).join("; "));
has(release({ baseRefName: "automation/agent-pipeline" }), /not main/, "PR 30's mistake (wrong base) is refused");
has(release({ statusCheckRollup: [] }), /"guard" has not run/, "no checks at all is refused");
ok(!release({ statusCheckRollup: [good.statusCheckRollup[0]] }).length, "an article does not wait for the browser preview");
has(release({ statusCheckRollup: [good.statusCheckRollup[0], { name: "preview", conclusion: "FAILURE" }] }), /"preview" is failure/, "but a preview that failed still stops it");
has(release({ statusCheckRollup: [good.statusCheckRollup[0], { name: "preview", conclusion: "" }] }), /still running/, "a running check is refused");
has(release({ statusCheckRollup: [{ name: "guard", conclusion: "SKIPPED" }, good.statusCheckRollup[1]] }), /has not succeeded/, "a skipped check is refused");
has(release({ changedFiles: 2, files: [...good.files, { path: "scripts/ci/bot-guard.mjs" }] }), /may not change scripts/, "automation that edits its own checks is refused");
has(release({ changedFiles: 140 }), /file list/, "a file list that is cut short is refused");
has(release({ isCrossRepository: true }), /fork/, "a fork is refused");
has(release({ isDraft: true }), /draft/, "a draft is refused");
// The backup publisher on GitHub: main's copy decides, and only for article branches.
{
  const wf = fs.readFileSync(".github/workflows/publish-articles.yml", "utf8");
  const checkName = (fs.readFileSync(".github/workflows/bot-pr-check.yml", "utf8").match(/^name:\s*(.+)$/m) || [])[1];
  ok(wf.includes(`workflows: ["${checkName}"]`) && /types: \[completed\]/.test(wf), "the backup starts when the article check finishes", checkName);
  ok(["conclusion == 'success'", "event == 'pull_request'", "startsWith(github.event.workflow_run.head_branch, 'bot/')", "head_repository.full_name == github.repository", "vars.AUTO_PUBLISH_ENABLED == 'true'"].every(c => wf.includes(c)), "it runs only for a passed article check from this repository, with the owner's switch on");
  ok(/ref: main/.test(wf) && !/secrets\./.test(wf) && !/supervised-confirm/.test(wf) && /node scripts\/release-pr\.mjs \$numbers\n/.test(wf), "it runs main's release script with GitHub's own token and without the owner's yes");
  ok(/cancel-in-progress: false/.test(wf), "a second backup waits instead of cancelling the first");
}
ok(articleUrls(good.files)[0] === "https://thekisanstore.in/blog/tap-guide/", "the live address is worked out from the files");

// ------------------------------------------------------------------ 3b. publishing without the owner
{
  const file = `content/schemes/${article.slug}.json`;
  const pr = { ...good, headRefName: "bot/schemes-2026-12-26", files: [{ path: file }, { path: `.agents/state/articles/${article.slug}.json` }] };
  const auto = ({ art = article, rec = {}, live = [], isNew = true, today = TODAY, prChange = {} } = {}) => {
    const text = JSON.stringify(art), r = { ...record, ...rec };
    r.check = { ...r.check, content_sha: contentSha(text, r), ...(rec.check || {}) };
    return autoProblems({ ...pr, ...prChange }, { read: f => (f === file ? text : f.startsWith(".agents/") ? JSON.stringify(r) : null), isNew: () => isNew, live, today });
  };
  ok(auto().length === 0, "a due, compared article is published by the schedule", auto().join("; "));
  has(auto({ live: [{ section: "schemes", date: TODAY }] }), /already has its schemes article for today/, "a second scheme on one day waits");
  ok(!auto({ live: [{ section: "schemes", date: "2026-12-25" }, { section: "blog", date: TODAY }] }).length, "yesterday's scheme and today's guide do not block it");
  has(auto({ isNew: false }), /already published/, "a change to a published article waits");
  has(auto({ today: "2026-12-27" }), /not today/, "an old article waits");
  has(auto({ rec: { check: { verdict: "fail" } } }), /not compared/, "an article that did not pass the comparison waits");
  has(auto({ rec: { figures: [figures[0]] } }), /no page was found for: 15000/, "a figure without evidence waits");
  has(auto({ art: { ...article, category: "store-news" } }), /subject for the owner/, "store news waits");
  has(auto({ rec: { hold: ["it rests on fewer than two official pages"] } }), /waits for the owner: it rests/, "a held scheme waits");
  has(auto({ rec: { hold: undefined } }), /does not say that a scheme may publish/, "a scheme with no verdict waits");
  has(auto({ art: { ...article, status: "Draft" } }), /not a finished/, "a draft waits");
  has(auto({ prChange: { headRefName: "claude/redesign" } }), /only article pull requests/, "code is never published automatically");
  has(auto({ prChange: { files: [{ path: file }, { path: "content/schemes/two.json" }] } }), /2 articles/, "two articles at once wait");
  has(autoProblems(pr, { read: () => null, isNew: () => true, live: [], today: TODAY }), /cannot be read/, "a missing record waits");
  ok(checksRunning({ ...good, statusCheckRollup: [] }) && checksRunning({ ...good, statusCheckRollup: [{ name: "guard", conclusion: "" }] }) && !checksRunning(good), "it knows when checks are still running");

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
const ACTIVE = ["content-creator"];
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
const LIMITS = { "AGENTS.md": 3500, ".agents/agents/content-creator/agent.md": 3500, ".agents/skills/publish-article/SKILL.md": 1500, ".agents/skills/daily-publish/SKILL.md": 1500 };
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

// ------------------------------------------------------------------ 5. start -> source -> submit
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
  ok(r.code === 0 && /Pins.*waiting on another branch/.test(r.out), "start shows an article stranded on another branch", r.out);
  r = node("scripts/agent/start.mjs", "no-such-category");
  ok(r.code === 1 && /irrigation-solar-subsidies/.test(r.out), "start lists the valid categories");
  r = node("scripts/agent/source.mjs", "tractor-spares", "tractor-hitch-linch-pins", URL1);
  ok(r.code === 3 && /ALREADY WRITTEN/.test(r.out), "the same topic in other words is refused before any page is opened", r.out);

  // Two source pages, as if they had just been read. No network here.
  const cache = path.join(site, ".agents/tmp/sources");
  fs.mkdirSync(cache, { recursive: true });
  const cached = (url, text) => fs.writeFileSync(path.join(cache, crypto.createHash("sha1").update(url).digest("hex") + ".txt"), text);
  const URL2 = "https://www.jaquar.com/en/tap-care", URL3 = "https://one-shop.example.com/tap";
  cached(URL1, "Drip kit scheme\nAssistance of 50% of cost, maximum Rs. 15,000 per farmer\nTwo papers are needed: land record and Jan Aadhaar.\n" + "Scheme details. ".repeat(20));
  cached(URL2, "Tap care\nA tap that drips after closing usually has a worn washer. Close the valve first, open the tap, then change the washer.\n" + "Care notes. ".repeat(30));
  cached(URL3, "Tap shop\n" + "Buy taps. ".repeat(40));
  // A second official page, dated today, that says applications are open: without one a scheme waits.
  const URL4 = "https://www.example.nic.in/release", OPEN = "Farmers can apply online on the portal now.";
  cached(URL4, `Drip kit release\n${new Date().toISOString().slice(0, 10)}\n${OPEN}\n` + "Release notes. ".repeat(30));
  r = node("scripts/agent/source.mjs", "plumbing", "dripping-tap-washer-repair", URL3);
  ok(r.code === 2 && /NOT ENOUGH/.test(r.out), "one unknown shop page is not enough", r.out);
  r = node("scripts/agent/source.mjs", "irrigation-solar-subsidies", "drip-kit-subsidy-small-farms", "https://www.jaquar.com/en/tap-care");
  ok(r.code === 2 && /\.gov\.in/.test(r.out), "a scheme without an official page is refused", r.out);

  const slug = "drip-kit-subsidy-small-farms", slug2 = "dripping-tap-washer-repair";
  r = node("scripts/agent/source.mjs", "irrigation-solar-subsidies", slug, URL1, URL4);
  ok(r.code === 0 && /maximum Rs\. 15,000/.test(r.out), "the brief holds the page", r.out);
  ok(node("scripts/agent/source.mjs", "plumbing", slug2, URL2).code === 0, "the second brief is ready");
  const desk = s => path.join(site, ".agents/tmp/desk", s);
  const write = (s, draft) => fs.writeFileSync(path.join(desk(s), "article.json"), JSON.stringify(draft, null, 2));
  const draft = { ...Object.fromEntries(["title", "title_hi", "content", "content_hi", "image_alt"].map(k => [k, article[k]])), description: "Small farms get half the cost of a drip kit, up to a limit. See who can apply.", description_hi: article.description_hi, cover: "Drip kit subsidy", tags: ["Drip"], open_now: OPEN };
  const draft2 = { title: "Dripping Tap: How to Change the Washer", title_hi: "टपकता नल: वॉशर कैसे बदलें", description: "A tap that drips after closing usually needs a new washer. Here is how to change it.", description_hi: "बंद करने पर भी नल टपके तो अक्सर वॉशर बदलना होता है।",
    content: "A tap that still drips when closed mostly needs a new washer.\n\n## How to change it\n\n- Shut the valve.\n- Open the tap and let the water out.\n- Put in the new washer.", content_hi: "बंद करने पर भी नल टपके तो ज़्यादातर नया वॉशर चाहिए।\n\n## कैसे बदलें\n\n- वाल्व बंद करें।\n- नल खोलकर पानी निकाल दें।\n- नया वॉशर लगाएँ।", image_alt: "A tap with a new washer beside it", cover: "Fix a dripping tap", tags: ["Tap"], related_products: ["valve", "no-such-product"] };
  write(slug, { ...draft, content_hi: article.content_hi.replace("15,000", "18,000") });
  write(slug2, draft2);
  r = node("scripts/agent/submit.mjs", slug);
  ok(r.code === 1 && /18000/.test(r.out) && /no picture/.test(r.out) && /2 of 2 fixes left/.test(r.out), "a wrong Hindi amount and a missing picture are named together, and counted", r.out);
  ok(!fs.existsSync(path.join(TMP, "gh.log")) && !/drip-kit/.test(git(["ls-remote", "origin"], site)), "nothing is pushed when something is wrong");

  const sharp = (await import("sharp")).default;
  for (const s of [slug, slug2]) await sharp({ create: { width: 900, height: 1100, channels: 3, background: "#cfd8dc" } }).png().toFile(path.join(desk(s), "cover.png"));
  write(slug, draft);
  // Both are sent at the same moment, and GitHub refuses the first pull request once.
  fs.writeFileSync(path.join(bin, "gh"), `#!/bin/sh\necho "$@" >> "${TMP}/gh.log"\ncase "$1 $2" in "pr create") if mkdir "${TMP}/refused" 2>/dev/null; then echo "HTTP 502" >&2; exit 1; fi; case "$*" in *drip-kit*) echo https://github.com/x/y/pull/7;; *) echo https://github.com/x/y/pull/8;; esac;; *) exit 1;; esac\n`, { mode: 0o755 });
  const before = [git(["branch", "--show-current"], site), git(["rev-parse", "HEAD"], site)].join();
  const together = await Promise.all([slug, slug2].map(s => new Promise(done => {
    const p = spawn(process.execPath, ["scripts/agent/submit.mjs", s], { cwd: site, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
    let out = ""; p.stdout.on("data", d => out += d); p.stderr.on("data", d => out += d); p.on("close", code => done({ code, out }));
  })));
  ok(together.every(t => t.code === 0) && /SENT .*pull\/7/.test(together[0].out) && /SENT .*pull\/8/.test(together[1].out), "two articles are sent at the same moment", together.map(t => t.out).join(" || "));
  const log = fs.readFileSync(path.join(TMP, "gh.log"), "utf8");
  ok(/pr create --base main/.test(log) && !/pr merge/.test(log) && log.match(/pr create/g).length === 3, "to main, never merged, and a pull request GitHub refused is asked for again without using up a fix", log);
  ok([git(["branch", "--show-current"], site), git(["rev-parse", "HEAD"], site)].join() === before && git(["worktree", "list"], site).split("\n").length === 1, "the working copy stays where it was");
  git(["fetch", "-q", "origin"], site);
  const day = JSON.parse(fs.readFileSync(path.join(desk(slug), "brief.json"), "utf8")).date;
  const branch = `bot/schemes-${day}-${slug}`, branch2 = `bot/plumbing-${day}-${slug2}`;
  for (const [b, s, dir] of [[branch, slug, "schemes"], [branch2, slug2, "blogs"]]) {
    ok(git(["diff", "--name-only", `origin/main...origin/${b}`], site).split("\n").sort().join() === [`.agents/state/articles/${s}.json`, `assets/images/${dir === "blogs" ? "blog" : dir}/${s}.jpg`, `content/${dir}/${s}.json`].sort().join(), `${s}: only the article, its cover and its record are committed`);
  }
  const sent = JSON.parse(git(["show", `origin/${branch2}:content/blogs/${slug2}.json`], site));
  ok(sent.author === BOT_AUTHOR && sent.sources[0].url === URL2 && sent.sources[0].checked === day && sent.related_products.join() === "valve" && sent.seo_title.length <= 65, "the script fills in author, sources, links and search title", JSON.stringify(sent));
  const verdict = JSON.parse(git(["show", `origin/${branch}:.agents/state/articles/${slug}.json`], site));
  ok(Array.isArray(verdict.hold) && !verdict.hold.length, "a scheme with two official pages, one saying it is open, is not held", JSON.stringify(verdict.hold));
  // A change after sending goes on top of what was pushed.
  write(slug2, { ...draft2, description: draft2.description.replace("Here is", "This is") });
  r = node("scripts/agent/submit.mjs", slug2);
  ok(r.code === 0 && git(["fetch", "-q", "origin"], site) === "" && git(["rev-list", "--count", `origin/main..origin/${branch2}`], site) === "2", "a corrected article is added to its own pull request", r.out);
  write(slug2, { ...draft2, content: draft2.content.replace("mostly needs", "99 times needs") });
  for (let i = 0; i < 3; i++) r = node("scripts/agent/submit.mjs", slug2);
  ok(r.code === 4 && /STOP/.test(r.out), "after two fixes it stops", r.out);

  // The release script itself, with a pretend GitHub: switch off, switch on, one more the same day.
  const pr = (b, files) => JSON.stringify({ ...good, headRefName: b, headRefOid: git(["rev-parse", `origin/${b}`], site), changedFiles: files.length, files: files.map(f => ({ path: f })) });
  fs.writeFileSync(path.join(TMP, "pr7.json"), pr(branch, [`content/schemes/${slug}.json`, `.agents/state/articles/${slug}.json`]));
  fs.writeFileSync(path.join(TMP, "pr8.json"), pr(branch2, [`content/blogs/${slug2}.json`, `.agents/state/articles/${slug2}.json`]));
  const pretend = variable => fs.writeFileSync(path.join(bin, "gh"), `#!/bin/sh\necho "$@" >> "${TMP}/gh2.log"\ncase "$1 $2" in\n"variable get") echo ${variable};;\n"pr view") case "$*" in *mergeCommit*) echo '{"mergeCommit":{"oid":"abc"}}';; *) cat "${TMP}/pr$3.json";; esac;;\n"pr merge") if [ "$3" = 8 ] && mkdir "${TMP}/modified" 2>/dev/null; then echo "Base branch was modified" >&2; exit 1; fi;;\n"run list") echo '[{"databaseId":1}]';;\nesac\n`, { mode: 0o755 });
  const log2 = () => (fs.existsSync(path.join(TMP, "gh2.log")) ? fs.readFileSync(path.join(TMP, "gh2.log"), "utf8") : "");
  // No live website here: the check for the page is cut short by a fetch that always answers.
  fs.writeFileSync(path.join(TMP, "fetch.mjs"), "globalThis.fetch = async () => ({ ok: true });\n");
  const releaseRun = (...args) => { process.env.RELEASE_POLL_MS = "20"; return node("--import", path.join(TMP, "fetch.mjs"), "scripts/release-pr.mjs", ...args); };
  pretend("false");
  r = releaseRun("7", "8", "--wait");
  ok(r.code === 2 && !/pr merge/.test(log2()), "with the switch off nothing is published", r.out);
  pretend("true");
  r = releaseRun("7", "8", "--wait");
  ok(r.code === 0 && /pr merge 7 --squash --delete-branch --match-head-commit/.test(log2()) && /LIVE: https:\/\/thekisanstore\.in\/schemes\/drip-kit/.test(r.out) && /LIVE: https:\/\/thekisanstore\.in\/blog\/dripping-tap/.test(r.out), "with the switch on both due articles are published by one command", r.out);
  ok(log2().match(/pr merge 8/g).length === 2, "a merge GitHub refuses for a moment is asked for again", log2());
  ok(/Rebuild already running/.test(r.out) && !/workflow run/.test(log2()) && log2().match(/run list/g).length === 1, "and they share one wait for the website");
  fs.rmSync(path.join(TMP, "gh2.log"));
  git(["push", "-q", "origin", `origin/${branch}:refs/heads/main`], site); // the scheme is on main now
  r = releaseRun("7", "8");
  ok(/WAITS FOR THE OWNER: PR #7/.test(r.out) && /already has its schemes article/.test(r.out) && !/pr merge 7/.test(log2()) && /LIVE.*dripping-tap/.test(r.out) && r.code === 5, "one that must wait does not hold back the other", r.out);
  // The Antigravity run and the backup on GitHub may both reach the same pull request.
  fs.writeFileSync(path.join(TMP, "pr9.json"), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(TMP, "pr8.json"), "utf8")), state: "MERGED" }));
  fs.rmSync(path.join(TMP, "gh2.log"));
  r = releaseRun("9");
  ok(r.code === 0 && /already merged/.test(r.out) && !/pr merge/.test(log2()) && /LIVE.*dripping-tap/.test(r.out), "one merged already is not merged twice and is not called blocked", r.out);
  // GitHub's own token cannot read the switch, so on GitHub the workflow hands it over.
  fs.writeFileSync(path.join(bin, "gh"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const sw = env => spawnSync(process.execPath, ["--input-type=module", "-e", `import { readSwitch } from "${pathToFileURL(path.resolve("scripts/release-pr.mjs")).href}"; console.log(readSwitch());`],
    { encoding: "utf8", env: { PATH: `${bin}:${process.env.PATH}`, ...env } }).stdout.trim();
  ok(sw({ GITHUB_ACTIONS: "true", AUTO_PUBLISH_ENABLED: "true" }) === "true" && sw({ GITHUB_ACTIONS: "true", AUTO_PUBLISH_ENABLED: "false" }) === "false", "on GitHub the switch comes from the workflow");
  ok(sw({ AUTO_PUBLISH_ENABLED: "true" }) === "false", "anywhere else a switch typed into the environment counts for nothing");
  git(["fetch", "-q", "origin"], site);
  r = node("scripts/agent/due.mjs");
  ok(r.code === 0 && /done schemes/.test(r.out) && /done blog/.test(r.out) && /DUE [a-z-]+$/m.test(r.out) && !/DUE .*start\.mjs/.test(r.out), "due.mjs counts what is on main or waiting, and names a category", r.out);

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

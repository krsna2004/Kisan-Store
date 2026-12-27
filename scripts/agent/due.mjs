// What the schedule owes today (SCHEDULE in scripts/lib/bot-rules.mjs): one buying guide and
// one government scheme a day, one Astawan article a week. Safe to run any number of times:
// an article that is published or waiting in a pull request is not asked for twice.
//
//   node scripts/agent/due.mjs
//
// Prints one line for each article to write, with the category whose turn it is. Also makes
// sure the picture tool is there, once, so the writers do not install it at the same moment.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { SCHEDULE, BOT_AUTHOR, MAX_WAITING } from "../lib/bot-rules.mjs";
import { botArticlesAt, servedUntil, articlesOnOtherBranches, articlesHere, daysBetween, realDate } from "../lib/article-audit.mjs";
import { storeToday } from "../lib/content.mjs";
import { pathToFileURL } from "node:url";

/** The category with the oldest newest article; one never used comes first. */
export function nextCategory(categories, articles) {
  const last = c => articles.filter(a => a.category === c).map(a => String(a.date || "")).sort().pop() || "";
  return [...categories].sort((a, b) => last(a).localeCompare(last(b)) || categories.indexOf(a) - categories.indexOf(b))[0];
}

/** { due: [{ section, category }], done: [section], waiting: [article], stopped } */
export function dueToday({ live, waiting, all, today }) {
  const recent = waiting.filter(a => realDate(a.date) && daysBetween(a.date, today) < 7);
  const due = [], done = [];
  for (const [section, { everyDays, categories }] of Object.entries(SCHEDULE)) {
    if (servedUntil(live, section, everyDays, today) || servedUntil(recent, section, everyDays, today)) done.push(section);
    else due.push({ section, category: nextCategory(categories, [...all, ...waiting].filter(a => a.section === section)) });
  }
  return { due: recent.length >= MAX_WAITING ? [] : due, done, waiting: recent, stopped: recent.length >= MAX_WAITING };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  try { execFileSync("git", ["fetch", "--quiet", "--prune", "origin"], { stdio: "ignore" }); }
  catch { console.error("Cannot reach GitHub, so it is not certain what is published. Stop, and try later."); process.exit(1); }
  const today = storeToday();
  const waiting = articlesOnOtherBranches().filter(a => a.branch.startsWith("bot/"));
  const r = dueToday({ live: botArticlesAt("origin/main", BOT_AUTHOR), waiting, all: articlesHere(), today });
  console.log(`${today} (India)`);
  if (r.stopped) console.log(`STOP: ${r.waiting.length} automated articles from this week are still waiting. Write nothing new; tell the owner.`);
  for (const d of r.due) console.log(`DUE ${d.category}`);
  for (const s of r.done) console.log(`done ${s}`);
  for (const w of r.waiting) console.log(`waiting: ${w.title} (${w.branch})`);
  if (r.due.length && !fs.existsSync("node_modules/sharp")) {
    try { execFileSync("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], { stdio: "ignore" }); }
    catch { console.log("The picture tool could not be installed: run npm ci --ignore-scripts before writing."); }
  }
  if (!r.due.length && !r.stopped) console.log("Nothing to write.");
}

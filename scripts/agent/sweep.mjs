// The weekly look at every published article. Prints only what needs attention, so the
// cost stays the same however many articles there are. Changes no article.
//
//   node scripts/agent/sweep.mjs [--no-links] [--record]
//     --record   adds the date, count and flagged slugs to .agents/state/ledger.json
import fs from "node:fs";
import { SECTIONS } from "../lib/articles.mjs";
import { storeToday } from "../lib/content.mjs";
import { validate } from "../validate-content.mjs";
import { realDate, daysBetween, numbersMissingFrom } from "../lib/article-audit.mjs";
import { publicUrl } from "./source.mjs";

const LEDGER = ".agents/state/ledger.json";
const SCHEME_RECHECK_DAYS = 90;
const MONTHS = "january february march april may june july august september october november december".split(" ");

/** Dates like "31 March 2027" that are over, on lines that speak of a last date. */
export function pastDeadlines(text, today) {
  const out = [];
  for (const line of String(text || "").split("\n")) {
    if (!/deadline|last date|apply (?:by|before)|closes|until|finished by|valid (?:till|until)/i.test(line)) continue;
    for (const [all, d, m, y] of line.matchAll(/\b(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})\b/gi)) {
      const iso = `${y}-${String(MONTHS.indexOf(m.toLowerCase()) + 1).padStart(2, "0")}-${d.padStart(2, "0")}`;
      if (realDate(iso) && iso < today) out.push(all);
    }
  }
  return [...new Set(out)];
}

export async function linkState(url, fetcher = fetch) {
  if (!publicUrl(url)) return "not a public web address";
  try {
    const res = await fetcher(url, { redirect: "follow", signal: AbortSignal.timeout(25000), headers: { "user-agent": "Mozilla/5.0 (compatible; source-check)" } });
    await res.body?.cancel?.();
    if ([404, 410].includes(res.status)) return `gone (HTTP ${res.status})`;
    if (!res.ok) return `unclear (HTTP ${res.status}); open it in the browser`;
    return "";
  } catch {
    return "unclear (no answer); open it in the browser";
  }
}

export async function sweep({ today = storeToday(), links = true, fetcher = fetch } = {}) {
  const articles = Object.entries(SECTIONS).flatMap(([section, { dir }]) => fs.readdirSync(dir).filter(f => f.endsWith(".json"))
    .map(f => ({ section, ...JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")) }))).filter(a => a.status === "Published");
  const flags = [];
  const jobs = [];
  for (const a of articles) {
    const flag = why => flags.push({ slug: a.slug, why });
    for (const s of a.sources || []) {
      if (a.section === "schemes" && realDate(s.checked) && daysBetween(s.checked, today) > SCHEME_RECHECK_DAYS) flag(`source last checked ${s.checked}: ${s.url}`);
      if (links && s.url) jobs.push({ url: String(s.url).trim(), flag });
    }
    for (const d of pastDeadlines(a.content, today)) flag(`a last date in the text is over: ${d}`);
    if (a.content_hi) {
      const gap = [...new Set([...numbersMissingFrom(a.content, a.content_hi), ...numbersMissingFrom(a.content_hi, a.content)])];
      if (gap.length) flag(`English and Hindi figures differ: ${gap.join(", ")}`);
    }
  }
  const seen = new Map();
  while (jobs.length) {
    await Promise.all(jobs.splice(0, 8).map(async ({ url, flag }) => {
      if (!seen.has(url)) seen.set(url, linkState(url, fetcher));
      const state = await seen.get(url);
      if (state) flag(`source link ${state}: ${url}`);
    }));
  }
  const errors = validate().issues.filter(i => i.level === "ERROR").map(i => i.message);
  return { date: today, checked: articles.length, flags, errors };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const r = await sweep({ links: !args.includes("--no-links") });
  console.log(`Checked ${r.checked} published articles on ${r.date}. ${r.flags.length + r.errors.length} thing(s) to look at.`);
  for (const f of r.flags) console.log(`- ${f.slug}: ${f.why}`);
  for (const e of r.errors) console.log(`- ERROR ${e}`);
  if (args.includes("--record")) {
    const ledger = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, "utf8")) : { version: 1, entries: [], sweeps: [] };
    ledger.sweeps = [...(ledger.sweeps || []).filter(s => s.date !== r.date), { date: r.date, checked: r.checked, flagged: [...new Set(r.flags.map(f => f.slug))] }].slice(-26);
    fs.writeFileSync(LEDGER, JSON.stringify(ledger, null, 2) + "\n", "utf8");
  }
}

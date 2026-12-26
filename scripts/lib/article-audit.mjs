// Checks for automated (bot/*) articles that need no judgement, so no agent has to
// spend tokens on them. Used by scripts/ci/bot-guard.mjs (the pull request gate) and
// by scripts/agent/*.mjs.
//
// Every figure in an automated article can be traced:
//   figure in the Hindi text  = figure in the English text
//   figure in the English text -> a fact in .agents/state/articles/<slug>.json
//   figure in a fact           -> the exact words quoted from the source
//   quoted words               -> found on the source page (scripts/agent/audit.mjs)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { SECTIONS } from "./articles.mjs";
import { storeToday } from "./content.mjs";

export const RECORDS_DIR = ".agents/state/articles";
export const recordFile = slug => `${RECORDS_DIR}/${slug}.json`;
/** Pages checked longer ago than this must be checked again before publishing. */
export const MAX_SOURCE_AGE_DAYS = 14;
/** First submission + 2 fixes. After that a person takes over. */
export const MAX_SUBMISSIONS = 3;
/** Fact sources that are not web pages. */
export const OWN_SOURCES = ["store", "calculation"];

// ------------------------------------------------------------------ text
const DEVANAGARI_DIGITS = "०१२३४५६७८९";
const latinDigits = s => String(s ?? "").replace(/[०-९]/g, d => DEVANAGARI_DIGITS.indexOf(d));
const joinThousands = s => s.replace(/(\d),(?=\d{2,3}(?!\d))/g, "$1");
const NUMBER_WORDS = {
  1: ["one", "एक"], 2: ["two", "both", "दो", "दोनों"], 3: ["three", "तीन"], 4: ["four", "चार"], 5: ["five", "पाँच", "पांच"],
  6: ["six", "छह", "छः", "छ"], 7: ["seven", "सात"], 8: ["eight", "आठ"], 9: ["nine", "नौ"], 10: ["ten", "दस"],
  11: ["eleven", "ग्यारह"], 12: ["twelve", "dozen", "बारह", "दर्जन"], 100: ["hundred", "सौ"]
};

/** Text as a reader sees it: no link addresses, no list or step numbering, one kind of digit. */
const plain = s => joinThousands(latinDigits(s)
  .replace(/\]\([^)]*\)/g, "]")
  .replace(/https?:\/\/\S+/g, "")
  .replace(/^\s*\d+[.)]\s+/gm, "")
  .replace(/(?:\bstep|चरण|कदम)\s*\d+/gi, ""));

export const numbersIn = s => new Set((plain(s).match(/\d+(?:\.\d+)?/g) || []).map(n => String(Number(n))));

const hasNumber = (n, set, text) => set.has(n) ||
  (NUMBER_WORDS[n] || []).some(w => new RegExp(`(?<![\\p{L}\\p{M}])${w}(?![\\p{L}\\p{M}])`, "iu").test(text));

/** Numbers in `text` that `other` does not have, as digits or as a word. */
export function numbersMissingFrom(text, other) {
  const set = numbersIn(other), t = String(other ?? "");
  return [...numbersIn(text)].filter(n => !hasNumber(n, set, t));
}

/** For comparing a quote with a page: case, spacing, dashes, quote marks and digit style do not matter. */
export const comparable = s => joinThousands(latinDigits(String(s ?? "").normalize("NFKC")))
  .toLowerCase().replace(/[‐-―−]/g, "-").replace(/[“”„"'‘’`´]/g, "")
  .replace(/[\u200b-\u200d\ufeff\u00ad]/g, "").replace(/\s+/g, " ").trim();

const english = a => [a.title, a.description, a.content].join("\n");
const hindi = a => [a.title_hi, a.description_hi, a.content_hi].join("\n");
const count = (s, re) => (String(s || "").match(re) || []).length;

// ------------------------------------------------------------------ dates
/** True for a real calendar date (2026-02-30 is not one). */
export function realDate(value) {
  const v = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
export const daysBetween = (from, to) => Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);

/** Ties an audit to the exact article text and facts it looked at. */
export const contentSha = (raw, record) => crypto.createHash("sha256").update(raw).update(JSON.stringify(record?.facts || [])).digest("hex").slice(0, 16);

// ------------------------------------------------------------------ duplicates
const STOP = new Set(("a an the and or of for in on to with your you how what which is are vs best guide choose choosing right buying buy size sizes chart " +
  "rajasthan india kisan store difference differences between use uses from after complete new scheme yojana apply 2025 2026 2027 2028").split(" "));
const topicWords = a => new Set(`${a.title || ""} ${String(a.slug || "").replace(/-/g, " ")}`.toLowerCase()
  .replace(/[^a-z0-9.\s]/g, " ").split(/\s+/).map(w => w.replace(/^\.+|\.+$/g, "").replace(/s$/, "")).filter(w => w.length > 1 && !STOP.has(w)));

/** 0 to 1: the share of the shorter title's topic words found in the other title. */
export function topicOverlap(a, b) {
  const A = topicWords(a), B = topicWords(b);
  const smaller = Math.min(A.size, B.size);
  if (smaller < 2) return 0;
  return [...A].filter(w => B.has(w)).length / smaller;
}
export const DUPLICATE_AT = 0.6;

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 }).trim();
const sectionOfDir = dir => Object.keys(SECTIONS).find(k => SECTIONS[k].dir === dir);

/** Every article in the working copy, drafts included. */
export function articlesHere() {
  return Object.entries(SECTIONS).flatMap(([section, { dir }]) => (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
    .filter(f => f.endsWith(".json"))
    .map(f => {
      const a = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      return { section, file: `${dir}/${f}`, slug: a.slug, title: a.title, category: a.category, date: a.date, status: a.status };
    }));
}

/**
 * Articles written on other branches that never reached main. A topic can be finished
 * and waiting there while main shows nothing.
 */
export function articlesOnOtherBranches({ except = "" } = {}) {
  let refs;
  try {
    refs = git("for-each-ref", "--format=%(refname:short)", "refs/remotes/origin").split("\n")
      .filter(r => r && r !== "origin" && !["origin/HEAD", "origin/main", `origin/${except}`].includes(r));
    git("rev-parse", "--verify", "--quiet", "origin/main");
  } catch {
    return [];
  }
  const onMain = git("ls-tree", "-r", "--name-only", "origin/main", "--", ...Object.values(SECTIONS).map(s => s.dir)).split("\n").map(f => path.posix.basename(f, ".json"));
  const here = new Set([...articlesHere().map(a => a.slug), ...onMain]);
  const found = new Map();
  for (const ref of refs) {
    let files = "";
    try { files = git("diff", "--name-only", "--diff-filter=A", `origin/main...${ref}`, "--", ...Object.values(SECTIONS).map(s => s.dir)); } catch { continue; }
    for (const file of files.split("\n").filter(f => f.endsWith(".json"))) {
      try {
        const a = JSON.parse(git("show", `${ref}:${file}`));
        if (!a.slug || here.has(a.slug) || found.has(a.slug)) continue;
        found.set(a.slug, { section: sectionOfDir(path.posix.dirname(file)), file, slug: a.slug, title: a.title, category: a.category, date: a.date, branch: ref.replace(/^origin\//, "") });
      } catch { /* unreadable on that branch */ }
    }
  }
  return [...found.values()];
}

/** The closest existing articles, most similar first. */
export function closest(article, others, min = 0.3) {
  return others.filter(o => o.slug !== article.slug || (o.file && article.file && o.file !== article.file))
    .map(o => ({ ...o, overlap: o.slug === article.slug ? 1 : topicOverlap(article, o) }))
    .filter(o => o.overlap >= min).sort((x, y) => y.overlap - x.overlap);
}

// ------------------------------------------------------------------ the article
/** Problems in one automated article. Returns short messages; empty means fine. */
export function articleProblems(a, { section, others = [], today = storeToday(), file = "" }) {
  const out = [];
  const body = String(a.content || ""), bodyHi = String(a.content_hi || "");

  // Name of the store, always in full.
  const texts = JSON.stringify([a.title, a.description, body, a.seo_title, a.meta_description, a.image_alt]);
  if (/(?<!\bThe )\bKisan Store\b/i.test(texts)) out.push('write the store name in full: "The Kisan Store"');

  // Lengths the build checks refuse, said here first so a submission is not wasted on them.
  const meta = String(a.meta_description || a.description || "").trim();
  if (meta.length < 50) out.push(`meta_description is only ${meta.length} characters; write 50 to 160`);
  if (meta.length > 160) out.push(`meta_description is ${meta.length} characters; the limit is 160`);
  if (String(a.seo_title || "").length > 65) out.push(`seo_title is ${a.seo_title.length} characters; the limit is 65`);
  for (const k of ["title_hi", "description_hi", "image_alt"]) if (!String(a[k] || "").trim()) out.push(`${k} is empty`);

  // Hindi says the same as English.
  const hiOnly = numbersMissingFrom(hindi(a), english(a)), enOnly = numbersMissingFrom(english(a), hindi(a));
  if (hiOnly.length) out.push(`Hindi has figures the English does not: ${hiOnly.join(", ")}`);
  if (enOnly.length) out.push(`Hindi is missing figures from the English: ${enOnly.join(", ")}`);
  const letters = count(bodyHi, /\p{Script=Devanagari}/gu) + count(bodyHi, /[A-Za-z]/g);
  if (letters && count(bodyHi, /\p{Script=Devanagari}/gu) / letters < 0.6) out.push("content_hi is mostly not Hindi");
  for (const [what, re] of [["headings", /^#{2,} /gm], ["table rows", /^\|/gm]]) {
    if (count(body, re) !== count(bodyHi, re)) out.push(`English has ${count(body, re)} ${what}, Hindi has ${count(bodyHi, re)}`);
  }

  // Sources.
  const sources = (Array.isArray(a.sources) ? a.sources : []).filter(Boolean);
  if (section === "blog" && a.category !== "store-news" && !sources.length) out.push("a buying guide needs at least one source with a link and checked date");
  if (section === "astawan") {
    if (["Original report", "Interview or community update"].includes(a.content_type)) out.push(`"${a.content_type}" means someone was there; automation can only write "Information guide", "Official announcement or government scheme" or "Based on other sources"`);
    if (!sources.length) out.push("an automated Astawan article needs at least one source with a link and checked date");
  }
  for (const s of sources) {
    const name = String(s.name || s.url || "source").slice(0, 60);
    if (!/^https?:\/\/\S+$/.test(String(s.url || "").trim())) out.push(`source "${name}" has no web link`);
    if (!realDate(s.checked)) out.push(`source "${name}" has no real checked date (YYYY-MM-DD)`);
    else if (daysBetween(s.checked, today) < 0) out.push(`source "${name}" has a checked date in the future (${s.checked})`);
    else if (daysBetween(s.checked, today) > MAX_SOURCE_AGE_DAYS) out.push(`source "${name}" was checked ${daysBetween(s.checked, today)} days ago; open it again`);
  }

  // Related links are dropped silently by the build when they do not exist.
  const slugs = dir => new Set(fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(".json")).map(f => f.replace(/\.json$/, "")) : []);
  const own = new Set(others.filter(o => o.section === section && !o.branch).map(o => o.slug));
  for (const s of a.related_articles || []) if (!own.has(s)) out.push(`related article "${s}" does not exist in this section`);
  const products = slugs("content/products");
  for (const s of a.related_products || []) if (!products.has(s)) out.push(`related product "${s}" does not exist`);

  // Same topic already written.
  for (const d of closest({ ...a, file }, others, DUPLICATE_AT)) {
    out.push(`same topic as "${d.title}" (${d.branch ? `waiting on branch ${d.branch}` : d.file})`);
  }
  return out;
}

// ------------------------------------------------------------------ the record
/** Problems between an article and its record (.agents/state/articles/<slug>.json). */
export function recordProblems(a, raw, record, { requireAudit = true } = {}) {
  if (!record) return [`no record file ${recordFile(a.slug)} (start articles with scripts/agent/start.mjs)`];
  const out = [];
  const facts = Array.isArray(record.facts) ? record.facts : [];
  const urls = new Set((a.sources || []).map(s => String(s?.url || "").trim()));
  facts.forEach((f, i) => {
    const n = `fact ${i + 1}`;
    if (!String(f.claim || "").trim()) out.push(`${n} has no claim`);
    if (OWN_SOURCES.includes(f.source)) return;
    if (!urls.has(String(f.source || "").trim())) out.push(`${n}: its source is not in the article's sources (${String(f.source || "none").slice(0, 80)})`);
    if (comparable(f.quote).length < 8) out.push(`${n}: no quote from the source`);
    else {
      const gap = numbersMissingFrom(f.claim, f.quote);
      if (gap.length) out.push(`${n}: figures not in the quoted words: ${gap.join(", ")}`);
    }
  });
  for (const u of urls) if (u && !facts.some(f => String(f.source || "").trim() === u)) out.push(`source ${u.slice(0, 80)} supports no fact; use it or remove it`);
  const dates = [a.date, a.updated_date, ...(a.sources || []).map(s => s?.checked)].join(" ").replace(/-0?/g, " ");
  const loose = numbersMissingFrom(english(a), facts.map(f => `${f.claim} ${f.quote || ""}`).join("\n") + "\n" + dates);
  if (loose.length) out.push(`figures in the article with no fact behind them: ${loose.join(", ")}`);

  if (requireAudit) {
    const audit = record.audit;
    if (audit?.verdict !== "pass") out.push("not passed by the auditor yet (scripts/agent/audit.mjs <slug> --pass)");
    else if (audit.content_sha !== contentSha(raw, record)) out.push("changed after the audit; audit it again");
    else {
      const covered = new Set([...(audit.found || []), ...(audit.read_by_auditor || [])]);
      const open = facts.map((f, i) => i + 1).filter(n => !OWN_SOURCES.includes(facts[n - 1].source) && !covered.has(n));
      if (open.length) out.push(`facts not confirmed on their source page: ${open.join(", ")}`);
    }
  }
  return out;
}

export function readRecord(slug) {
  const file = recordFile(slug);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}
export function writeRecord(slug, record) {
  fs.mkdirSync(RECORDS_DIR, { recursive: true });
  fs.writeFileSync(recordFile(slug), JSON.stringify(record, null, 2) + "\n", "utf8");
}

/** Automated articles on a git revision: [{ section, slug, category, date }], newest first. */
export function botArticlesAt(rev, author = "the-kisan-store-desk") {
  return Object.entries(SECTIONS).flatMap(([section, { dir }]) => {
    let files = [];
    try { files = git("ls-tree", "--name-only", rev, `${dir}/`).split("\n").filter(f => f.endsWith(".json")); } catch { /* no such folder */ }
    return files.map(f => ({ section, ...JSON.parse(git("show", `${rev}:${f}`)) }));
  }).filter(a => a.author === author && a.status === "Published" && realDate(a.date))
    .map(({ section, slug, category, date }) => ({ section, slug, category, date })).sort((x, y) => y.date.localeCompare(x.date));
}

/** True when the last automated article of a section is recent enough that none is due. */
export const servedUntil = (articles, section, everyDays, today) => articles.some(a => a.section === section && daysBetween(a.date, today) < everyDays);

/** The article file for a slug, in any section. */
export function findArticle(slug) {
  for (const [section, { dir, urlPrefix }] of Object.entries(SECTIONS)) {
    const file = `${dir}/${slug}.json`;
    if (fs.existsSync(file)) {
      const raw = fs.readFileSync(file, "utf8");
      return { section, file, raw, article: JSON.parse(raw), url: `${urlPrefix}${slug}/` };
    }
  }
  return null;
}

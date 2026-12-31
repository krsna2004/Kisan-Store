// The one accuracy check of an automated article: plain code that compares the finished
// article with the pages it was written from. No model takes part, so it costs no tokens.
//
//   every figure in the article    -> is on a page the writer was given (or is the store's own)
//   every amount and percentage    -> stands on that page beside the thing the article ties it to
//   every name in the English text -> is on a page
//   the Hindi                      -> has the same figures, part by part and row by row
//
// Used by scripts/agent/submit.mjs. What it cannot see: a wrong statement that holds no
// figure and no name, and the same slip made in both languages with a figure that fits.
import { isOfficialGovUrl } from "./articles.mjs";
import { plain, numbersIn, numbersMissingFrom, hasNumber, tidy, comparable, realDate, daysBetween } from "./article-audit.mjs";

// ------------------------------------------------------------------ which pages count
/** Makers, standards bodies and public institutes. One page from these is enough for a guide. */
const MAKERS = new Set(`bis.org.in bee.gov.in icar.org.in rbi.org.in nabard.org sidbi.in
astralpipes.com finolexpipes.com supreme.co.in ashirvad.com princepipes.com apollopipes.com jaquar.com hindware.com cera-india.com
parryware.in kohler.co.in geberit.in geberit.com grohe.in kirloskarpumps.com crompton.co.in cripumps.com texmo.com shaktipumps.com havells.com
v-guard.com luminousindia.com exideindustries.com amaron.com sintexplastics.com vectus.in castrol.com iocl.com hpcllube.in hindustanpetroleum.com
bharatpetroleum.in gulfoilindia.com valvolinecummins.com shell.in mahindratractor.com swarajtractors.com sonalika.com deere.co.in deere.com
newholland.com masseyfergusonindia.com eicher.in kubota.com boschaftermarket.com bosch-professional.com mann-filter.com donaldson.com
fleetguard.com skf.com fischer.in hilti.in pidilite.com fevicol.in drfixit.co.in asianpaints.com bergerpaints.com ultratechcement.com tatasteel.com
taparia.com stanleytools.in jains.com netafimindia.com rainbird.com`.split(/\s+/));
/** Never a source: anyone can write there, or the page only sells. */
const REFUSED = /(^|\.)(wikipedia\.org|wikihow\.com|quora\.com|reddit\.com|medium\.com|blogspot\.com|wordpress\.com|facebook\.com|instagram\.com|youtube\.com|x\.com|twitter\.com|pinterest\.[a-z.]+|linkedin\.com|scribd\.com|slideshare\.net|amazon\.(in|com)|flipkart\.com|indiamart\.com|justdial\.com|meesho\.com|alibaba\.com|thekisanstore\.in)$/i;

/** Summaries that copy scheme rules and fall behind. Never a source for a scheme. */
const SUMMARIES = /(^|\.)myscheme\.gov\.in$/;

const hostOf = url => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; } };
/** "official", "maker", "other" or "refused". */
export function sourceKind(url) {
  const h = hostOf(url);
  if (!h || REFUSED.test(h)) return "refused";
  if (isOfficialGovUrl(url)) return "official";
  return /(^|\.)(ac|res|edu)\.in$/.test(h) || [...MAKERS].some(m => h === m || h.endsWith("." + m)) ? "maker" : "other";
}

/** Why these pages are not enough to write from; "" when they are. */
export function sourcesProblem(section, urls) {
  const kinds = urls.map(sourceKind);
  if (section === "schemes") {
    if (urls.some(u => SUMMARIES.test(hostOf(u)))) return "myscheme.gov.in is a summary that falls behind; use the pages of the scheme's own ministry or department, PIB or DIPR";
    return kinds.length && kinds.every(k => k === "official") ? "" : "a scheme rests only on .gov.in or .nic.in pages";
  }
  if (kinds.some(k => k === "official" || k === "maker")) return "";
  return new Set(urls.filter((u, i) => kinds[i] === "other").map(hostOf)).size >= 2 ? "" : "one official or manufacturer page is needed, or two other pages from different sites";
}

// ------------------------------------------------------------------ schemes: may one publish by itself?
// Scheme rules change and old government pages stay online. The figures of an old page agree
// with that page, so the comparison below cannot catch it. These rules look at the pages.
export const SCHEME_MAX_AGE_DAYS = 180;

const MONTHS = ["jan|जनवरी", "feb|फरवरी", "mar|मार्च", "apr|अप्रैल", "may|मई", "jun|जून", "jul|जुलाई", "aug|अगस्त", "sep|सितंबर|सितम्बर", "oct|अक्टूबर|अक्तूबर", "nov|नवंबर|नवम्बर", "dec|दिसंबर|दिसम्बर"];
const MONTH = `(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|${MONTHS.flatMap(m => m.split("|").slice(1)).join("|")})(?![a-z])\\.?`;
const monthNumber = word => MONTHS.findIndex(m => m.split("|").some(x => (/[a-z]/.test(x) ? word.startsWith(x) : word === x))) + 1;
const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Every full calendar date in a text, as YYYY-MM-DD. */
export function datesIn(text) {
  const s = tidy(text), out = [];
  for (const [, y, m, d] of s.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) out.push(iso(y, m, d));
  for (const [, d, m, y] of s.matchAll(/(?<!\d)(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?!\d)/g)) out.push(iso(y, m, d));
  for (const [, d, m, y] of s.matchAll(new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?[ -]+${MONTH}[, -]+(\\d{4})(?!\\d)`, "g"))) out.push(iso(y, monthNumber(m), d));
  for (const [, m, d, y] of s.matchAll(new RegExp(`(?<![a-z])${MONTH} +(\\d{1,2})(?:st|nd|rd|th)?,? +(\\d{4})(?!\\d)`, "g"))) out.push(iso(y, monthNumber(m), d));
  return [...new Set(out.filter(realDate))];
}

const APPLYING = /appl(?:y|ied|ication)|enrol|regist|आवेदन|पंजीकरण|बीमा/;
const CLOSED = /closed|paused|stopped|no new|discontinued|बंद|समाप्त|स्थगित/;

/**
 * Why a scheme article must wait for the owner; empty means the schedule may publish it.
 * sources: the article's source addresses. openNow: the page's own sentence that says
 * applications are open, as the writer copied it.
 */
export function schemeHolds({ sources = [], pages = [], openNow = "", today }) {
  const out = [];
  const used = pages.filter(p => sources.includes(p.url));
  if (new Set(used.map(p => p.url)).size < 2) out.push("it rests on fewer than two official pages");
  // The newest date a page shows that is not in the future.
  const recent = p => datesIn(p.text).some(d => d <= today && daysBetween(d, today) <= SCHEME_MAX_AGE_DAYS);
  if (!used.some(recent)) out.push(`none of its pages shows a date from the last ${SCHEME_MAX_AGE_DAYS} days`);
  const quote = comparable(openNow);
  const page = quote.length >= 20 && APPLYING.test(quote) && !CLOSED.test(quote) && used.find(p => comparable(p.text).includes(quote));
  const dates = datesIn(quote);
  if (!page) out.push("no sentence from its pages says that applications are open");
  else if (!recent(page)) out.push("the page that says applications are open is old or has no date");
  else if (dates.length && dates.every(d => d < today)) out.push("every date in the sentence about applications has passed");
  return out;
}

// ------------------------------------------------------------------ figures
const UNITS = "years?|months?|days?|hours?|hectares?|litres?|instal+ments?|percent|times";
const WORD_FIGURES = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90 };
/** "three years" -> "3 years", so a changed word is caught like a changed digit. */
const wordsToFigures = s => String(s).replace(new RegExp(`\\b(${Object.keys(WORD_FIGURES).join("|")})(?=[ -](?:${UNITS})\\b)`, "gi"), w => WORD_FIGURES[w.toLowerCase()]);

const flat = s => tidy(plain(s));
const linesOf = page => (page.lines ||= flat(wordsToFigures(page.text)).split("\n").map(l => l.trim()).filter(Boolean));
const holds = (line, n) => new RegExp(`(?<![\\d.])0*${n.replace(".", "\\.")}(?:\\.0+)?(?![\\d]|\\.\\d)`).test(line);

const GENERIC = new Set(("subsidy grant amount maximum minimum price cost value percent under scheme yojana farmer farmers farm available given gives government rajasthan india " +
  "with from this that these those they their them have been will would should about around between more less than into over each every other only also most when where which while such some many upto " +
  "receive receives provides provide providing get gets getting eligible applicant applicants payable paid pays limit limits total rate rates lower higher whichever support financial assistance benefit benefits " +
  "example usually often same need needs make makes using used uses kisan store astawan kumher bharatpur category categories general standard").split(" "));
const keyWords = s => [...new Set((tidy(s).match(/[a-z]{4,}/g) || []).filter(w => !GENERIC.has(w)))];
/** Same word, allowing for endings and one spelling slip (rotavator, rotovators). */
function alike(a, b) {
  if (a === b) return true;
  if (a.slice(0, 3) !== b.slice(0, 3)) return false;
  const x = a.slice(0, 6), y = b.slice(0, 6);
  let off = Math.abs(x.length - y.length);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) off++;
  return off <= 1;
}

/** The lines of the pages that hold a figure, each with a little of what is around it. */
function placesOf(n, pages) {
  const out = [];
  for (const page of pages) linesOf(page).forEach((line, i, all) => {
    if (!holds(line, n) && !hasNumber(n, new Set(), line)) return;
    const at = Math.max(0, line.search(new RegExp(`(?<![\\d.])${n.replace(".", "\\.")}(?!\\d)`)));
    const near = line.length > 500 ? line.slice(Math.max(0, at - 250), at + 250) : line;
    // The first row of a table says what its columns are. A short line is a cell or a list item:
    // the words that explain it stand just above or below.
    let head = "";
    if (line.includes(" | ")) for (let k = i - 1; k >= 0 && all[k].includes(" | "); k--) head = all[k];
    out.push({ url: page.url, words: line.slice(Math.max(0, at - 160), at + 60).trim(), around: near.length < 90 && !head ? [all[i - 2], all[i - 1], near, all[i + 1]].filter(Boolean).join(" ") : `${head} ${near}` });
  });
  return out;
}

const numbersInOrder = s => (s.match(/\d+(?:\.\d+)?/g) || []).map(n => String(Number(n)));
/** Amounts of money and percentages in a text, as plain numbers; each once, or all of them in order. */
export const strongFigures = (s, all = false) => { const found = [...flat(s).matchAll(/(?:₹|\brs\.?)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:%|percent\b|per cent\b|lakh\b|crore\b)/g)].map(m => String(Number(m[1] ?? m[2]))); return all ? found : [...new Set(found)]; };

/** Units that must follow the same figure on the page: "last 3 years" is not proved by any other 3. */
const UNIT_WORDS = { year: "years?|yrs?", month: "months?", day: "days?", hour: "hours?|hrs?", hectare: "hectares?|ha", litre: "litres?|liters?|l|ltr", mm: "mm", cm: "cm", inch: "inch(?:es)?", feet: "feet|ft|foot", metre: "met(?:re|er)s?|m", kg: "kgs?", hp: "hp|b\\.?h\\.?p", bar: "bar", bigha: "bighas?", acre: "acres?" };
export function wrongUnits(text, pages) {
  const all = pages.flatMap(linesOf).join("\n"), out = new Set();
  for (const [unit, re] of Object.entries(UNIT_WORDS)) {
    for (const [, found] of flat(wordsToFigures(text)).matchAll(new RegExp(`(?<![\\d.])(\\d+(?:\\.\\d+)?)[ -]?(?:${re})\\b`, "g"))) {
      const n = String(Number(found));
      if (!new RegExp(`(?<![\\d.])0*${n.replace(".", "\\.")}(?:\\.0+)?(?![\\d]|\\.\\d)[^\\n]{0,25}?(?<![a-z])(?:${re})(?![a-z])`).test(all)) out.add(`${n} ${unit}`);
    }
  }
  return [...out];
}

/** Pieces of the article that tie a figure to a thing: [{ what, about }]. */
function pieces(content) {
  const out = [];
  // Without the first row of a table, which names its columns.
  for (const raw of String(content || "").replace(/^\|.*\|\s*\n(?=\|[ :|-]+\|\s*$)/gm, "").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || /^\|[\s:|-]+\|$/.test(line)) continue;
    if (line.startsWith("|")) {
      const cells = line.replace(/^\||\|$/g, "").split("|").map(c => c.trim());
      out.push({ what: cells.slice(1).join(" "), about: cells[0], row: true });
    } else for (const sentence of line.split(/(?<=[.!?])\s+(?=[A-Z*₹\d])/)) {
      for (const clause of sentence.split(/[,;:](?=\s)|\s(?:and|while|but)\s/)) out.push({ what: clause, about: keyWords(clause).length ? clause : sentence });
    }
  }
  return out;
}

/**
 * Compares the English article with its pages.
 * own: sentences about the store itself or a sum, whose figures need no page (never money or a rate).
 * Returns { problems, figures: [{ n, url, words }] }; figures is the evidence kept in the record.
 */
export function compareWithPages(a, pages, { section, own = [] }) {
  const problems = [], figures = [];
  const text = wordsToFigures([a.title, a.description, a.content].join("\n"));
  const dates = String(a.date || "").replace(/-0?/g, " ");
  const mine = flat(own.join("\n"));
  const missing = [];
  for (const n of numbersIn(text)) {
    const places = placesOf(n, pages);
    if (places.length) figures.push({ n, url: places[0].url, words: places[0].words });
    else if (!numbersIn(mine).has(n) && !numbersIn(dates).has(n)) missing.push(n);
  }
  if (missing.length) problems.push(`figures that are on none of the pages: ${missing.join(", ")}`);
  const units = wrongUnits(text, [...pages, { text: own.join("\n") }]);
  if (units.length) problems.push(`on none of the pages in this unit: ${units.join(", ")}`);
  if (own.length && section === "schemes") problems.push("a scheme cannot have \"own\" lines; every figure comes from the official page");
  if (own.length > 4) problems.push("at most 4 \"own\" lines");
  const priced = strongFigures(own.join("\n"));
  if (priced.length) problems.push(`money and percentages need a page, not an "own" line: ${priced.join(", ")}`);

  for (const p of pieces(a.content)) for (const n of strongFigures(p.what)) {
    if (missing.includes(n)) continue;
    const about = keyWords(p.about);
    const places = placesOf(n, pages);
    if (!about.length || !places.length) continue;
    const fits = places.some(x => { const have = tidy(x.around).match(/[a-z]{4,}/g) || []; return about.some(w => have.some(h => alike(w, h))); });
    if (!fits) problems.push(`${n} in “${p.about.slice(0, 70)}”: on the page this figure belongs to something else (“${places[0].words.slice(0, 110)}”)`);
  }
  // A row whose amounts stand on one line of the page must keep their order, or two columns were mixed up.
  for (const p of pieces(a.content).filter(p => p.row)) {
    const seq = strongFigures(p.what, true);
    const lines = seq.length > 1 ? pages.flatMap(linesOf).filter(l => seq.every(n => holds(l, n))) : [];
    if (lines.length && !lines.some(l => { let at = 0; return numbersInOrder(l).forEach(n => { if (n === seq[at]) at++; }), at === seq.length; })) {
      problems.push(`row “${p.about}”: the amounts are in another order than on the page (“${lines[0].slice(0, 160)}”); keep the page's columns`);
    }
  }
  return { problems: [...new Set(problems)], figures };
}

// ------------------------------------------------------------------ names and copied text
const COMMON = new Set(("a an the in on at of for to by and but or if its it he she they we you your our this that these those his her their there here when where what who why how as is are was were be been has have had will would can could may might must should " +
  "not no yes from with after before during under over more most many some all any each every both new now then than also only such do never always check ask keep use make visit bring apply take choose clean call open " +
  "india indian indians hindi english rajasthan bharatpur deeg kumher nadbai astawan government state central district online offline official portal website scheme note tip step example important rabi kharif " +
  "january february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday crore lakh rupees kisan store " +
  "aadhaar aadhar jan bank passbook account otp sms pdf mitra faq guide farm farms").split(" "));
/** Names in the English text that are on none of the pages. */
export function strangeNames(text, pages, known = "") {
  const have = new Set(tidy(pages.map(p => `${p.title || ""} ${p.text}`).join(" ") + " " + known).match(/[a-z0-9]+/g) || []);
  const near = w => have.has(w) || have.has(w.replace(/s$/, "")) || have.has(w + "s") || (w.length > 6 && [...have].some(h => h.startsWith(w.slice(0, 6))));
  const out = new Set();
  // Headings and the first row of a table are labels in Title Case, not names.
  const body = String(text).replace(/\]\([^)]*\)/g, "]").replace(/^#+ .*$/gm, "").replace(/^\|.*\|\n(?=\|[ :|-]+\|$)/gm, "");
  for (const s of body.replace(/^[-*\d.\s]+/gm, "").split(/(?<=[.!?:])\s+|\n+|\|/)) {
    for (const m of s.replace(/[*#|_]/g, " ").matchAll(/(?<=[^\s:]\s+)[A-Z][A-Za-z'’&-]{2,}/g)) {
      for (const w of tidy(m[0]).match(/[a-z0-9]+/g) || []) if (w.length > 2 && !COMMON.has(w) && !near(w)) out.add(w);
    }
  }
  return [...out];
}

/** The longest run of words shared with a page: { words, text }. */
export function copied(text, page) {
  const a = tidy(text).match(/[\p{L}\p{M}\p{N}]+/gu) || [], b = tidy(page).match(/[\p{L}\p{M}\p{N}]+/gu) || [], at = new Map();
  b.forEach((w, i) => (at.has(w) ? at.get(w).push(i) : at.set(w, [i])));
  let best = 0, end = 0, prev = new Map();
  a.forEach((w, i) => {
    const now = new Map();
    for (const j of at.get(w) || []) { const n = (prev.get(j - 1) || 0) + 1; now.set(j, n); if (n > best) { best = n; end = i; } }
    prev = now;
  });
  return { words: best, text: a.slice(end - best + 1, end + 1).join(" ") };
}

// ------------------------------------------------------------------ the two languages
const parts = s => String(s || "").split(/^#{2,} /m);
const rows = s => String(s || "").split("\n").filter(l => /^\s*\|/.test(l) && !/^\s*\|[\s:|-]+\|\s*$/.test(l));
/** Figures that differ between the English and the Hindi of the same part or table row. */
export function languageGaps(a) {
  const out = [];
  const en = parts(a.content), hi = parts(a.content_hi);
  if (en.length === hi.length) en.forEach((p, i) => {
    const gap = [...new Set([...numbersMissingFrom(p, hi[i]), ...numbersMissingFrom(hi[i], p)])];
    if (gap.length) out.push(`“${i ? p.split("\n")[0].slice(0, 60) : "opening"}”: English and Hindi figures differ (${gap.join(", ")})`);
  });
  const er = rows(a.content), hr = rows(a.content_hi);
  if (er.length === hr.length) er.forEach((r, i) => {
    const x = (plain(r).match(/\d+(?:\.\d+)?/g) || []).join(), y = (plain(hr[i]).match(/\d+(?:\.\d+)?/g) || []).join();
    if (x !== y) out.push(`table row “${r.slice(0, 60)}”: English has ${x || "no figure"}, Hindi has ${y || "no figure"}`);
  });
  return out;
}

/** Everything wrong with an article compared with its pages, and the evidence. */
export function sourceProblems(a, pages, { section, own = [], known = "" }) {
  const { problems, figures } = compareWithPages(a, pages, { section, own });
  problems.push(...languageGaps(a));
  // The title is in Title Case, so its words cannot be told from names.
  const names = strangeNames([a.description, a.content].join("\n"), pages, `${known} ${own.join(" ")}`);
  if (names.length) problems.push(`names that are on none of the pages: ${names.slice(0, 8).join(", ")}`);
  // Official conditions may be repeated closely; anybody else's sentences may not.
  for (const p of pages) if (sourceKind(p.url) !== "official") {
    const c = copied(a.content, p.text);
    if (c.words > 14) problems.push(`copied from ${hostOf(p.url)}, say it in your own words: “${c.text.slice(0, 110)}”`);
  }
  return { problems, figures };
}

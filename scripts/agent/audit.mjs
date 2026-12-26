// The evidence sheet for the auditor: everything a script can prove about an article,
// and the short list only a reader can judge.
//
//   node scripts/agent/audit.mjs <slug>                    prints the sheet, changes nothing
//   node scripts/agent/audit.mjs <slug> --pass [--read 3,7]   records a pass; --read lists facts
//        the auditor opened and read on the source page because the script could not find them
import { articleProblems, recordProblems, articlesHere, articlesOnOtherBranches, findArticle, readRecord, writeRecord, comparable, contentSha, OWN_SOURCES } from "../lib/article-audit.mjs";
import { storeToday } from "../lib/content.mjs";
import { readSource } from "./source.mjs";

const NOT_ON_PAGE = "these words are NOT on the page";

/** For each fact: found on its page, own (store/calculation), or why it was not confirmed. */
export async function checkFacts(facts, read = readSource) {
  const pages = new Map();
  for (const url of new Set(facts.map(f => f.source).filter(s => s && !OWN_SOURCES.includes(s)))) pages.set(url, read(url));
  return Promise.all(facts.map(async (f, i) => {
    if (OWN_SOURCES.includes(f.source)) return { n: i + 1, state: "own", ...f };
    if (!f.source) return { n: i + 1, state: "open", why: "no source", ...f };
    const { text, problem } = await pages.get(f.source);
    if (problem) return { n: i + 1, state: "open", why: problem, ...f };
    return comparable(text).includes(comparable(f.quote)) && comparable(f.quote).length >= 8
      ? { n: i + 1, state: "found", ...f }
      : { n: i + 1, state: "open", why: NOT_ON_PAGE, ...f };
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const slug = args.find(a => !a.startsWith("--"));
  const found = slug && findArticle(slug);
  if (!found) { console.error("Usage: node scripts/agent/audit.mjs <slug> [--pass [--read 3,7]]"); process.exit(1); }
  const { article, raw, section, file } = found;
  const record = readRecord(slug);
  const others = [...articlesHere(), ...articlesOnOtherBranches({ except: record?.branch })].filter(o => o.file !== file || o.branch);
  const problems = [...articleProblems(article, { section, others, file }), ...recordProblems(article, raw, record, { requireAudit: false })];
  const facts = await checkFacts(record?.facts || []);
  const open = facts.filter(f => f.state === "open"), own = facts.filter(f => f.state === "own");
  const show = f => `${f.n}. ${f.claim}${f.quote ? `\n   "${f.quote}"` : ""}${f.why ? `\n   ${f.why}: ${f.source}` : f.state === "own" ? `\n   (${f.source})` : ""}`;

  if (args.includes("--pass")) {
    const at = args.indexOf("--read");
    const read = at >= 0 ? String(args[at + 1] || "").split(",").map(Number).filter(Boolean) : [];
    const left = open.filter(f => !read.includes(f.n));
    if (problems.length || left.length) {
      console.error(`NOT PASSED\n${[...problems.map(p => `- ${p}`), ...left.map(f => `- fact ${f.n} is not confirmed (${f.why}); open the page, then add it to --read`)].join("\n")}`);
      process.exit(1);
    }
    record.audit = { verdict: "pass", date: storeToday(), content_sha: contentSha(raw, record), found: facts.filter(f => f.state === "found").map(f => f.n), read_by_auditor: open.map(f => f.n),
      // The page opened and the words were missing. The owner looks at these before publishing.
      disputed: open.filter(f => f.why === NOT_ON_PAGE).map(f => f.n) };
    writeRecord(slug, record);
    console.log(`PASSED: ${slug}. ${facts.length - open.length - own.length} facts found on their pages, ${open.length} read by the auditor, ${own.length} from the store or a calculation.`);
  } else {
    console.log(`${file}
FIX (${problems.length}):\n${problems.map(p => `- ${p}`).join("\n") || "- none"}
OPEN THE PAGE AND CHECK (${open.length}):\n${open.map(show).join("\n") || "- none"}
YOUR JUDGEMENT, no web source (${own.length}):\n${own.map(show).join("\n") || "- none"}
WORDS FOUND ON THE PAGE; check only that the claim follows (${facts.length - open.length - own.length}):\n${facts.filter(f => f.state === "found").map(show).join("\n") || "- none"}`);
  }
}

// Sends one finished article: compares it with its source pages, makes the cover, runs the
// website's checks, pushes and opens the pull request to main. Never merges.
//
//   node scripts/agent/submit.mjs <slug>
//
// Reads .agents/tmp/desk/<slug>/: brief.json (from source.mjs), article.json and cover.* (from
// the writer). The commit is made in a separate worktree, so several articles can be sent at
// the same moment and nobody's branch is switched.
//
// The first try and two fixes are allowed (MAX_SUBMISSIONS). Only a try that finds a problem
// in the article counts; a push or a pull request that fails does not.
//
// Exit codes: 0 pull request ready, 1 fix the listed problems, 2 sending failed, run it again, 4 stop.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import { SECTIONS, isOfficialGovUrl } from "../lib/articles.mjs";
import { storeToday } from "../lib/content.mjs";
import { articleProblems, articlesHere, articlesOnOtherBranches, closest, comparable, contentSha, recordFile, MAX_SUBMISSIONS } from "../lib/article-audit.mjs";
import { sourceProblems, schemeHolds } from "../lib/source-check.mjs";
import { pastDeadlines } from "./sweep.mjs";
import { DESK } from "./source.mjs";

const TEXT = ["title", "title_hi", "description", "description_hi", "content", "content_hi", "image_alt"];
const list = v => (Array.isArray(v) ? v : []).map(x => String(x).trim()).filter(Boolean);

/** The article file as the website wants it, from what the writer wrote and the brief. */
export function compose(draft, brief, { others = [], evidence = [] } = {}) {
  const { section, category, slug, pages } = brief;
  const t = k => String(draft[k] || "").trim();
  // A page with a figure in the article, or with the sentence that says applications are open.
  const open = section === "schemes" ? comparable(t("open_now")) : "";
  const used = pages.filter(p => evidence.some(f => f.url === p.url) || (open.length >= 20 && comparable(p.text).includes(open)));
  const title = t("title"), seo = t("seo_title") || (title.length <= 45 ? `${title} | The Kisan Store` : title.length <= 65 ? title : title.slice(0, 66).replace(/[\s:,|-]+\S*$/, ""));
  return {
    title, title_hi: t("title_hi"), slug, category,
    ...(section === "astawan" ? { content_type: pages.every(p => isOfficialGovUrl(p.url)) ? "Official announcement or government scheme" : "Based on other sources" } : {}),
    description: t("description"), description_hi: t("description_hi"),
    image: `assets/images/${section}/${slug}.jpg`, image_alt: t("image_alt"),
    content: t("content"), content_hi: t("content_hi"),
    author: "the-kisan-store-desk", date: brief.date, status: "Published", featured: false,
    tags: list(draft.tags).slice(0, 6),
    related_articles: closest({ title, slug }, others.filter(o => o.section === section && !o.branch && o.status === "Published"), 0.1).slice(0, 3).map(a => a.slug),
    related_products: list(draft.related_products).filter(p => fs.existsSync(`content/products/${p}.json`)).slice(0, 3),
    seo_title: seo, meta_description: t("meta_description") || t("description"),
    sources: (used.length ? used : pages).map(p => ({ name: p.title || new URL(p.url).hostname, url: p.url, checked: brief.date }))
  };
}

/** Everything wrong with a draft, and the finished article with its evidence. */
export function inspect(draft, brief, { others = [], known = "" } = {}) {
  const gaps = TEXT.filter(k => !String(draft[k] || "").trim());
  if (gaps.length) return { problems: [`empty: ${gaps.join(", ")}`] };
  const own = list(draft.own);
  const first = sourceProblems({ ...draft, date: brief.date }, brief.pages, { section: brief.section, own, known });
  const article = compose(draft, brief, { others, evidence: first.figures });
  const file = `${SECTIONS[brief.section].dir}/${brief.slug}.json`;
  const problems = [...first.problems, ...articleProblems(article, { section: brief.section, others, file })];
  const over = pastDeadlines(article.content, storeToday());
  if (over.length) problems.push(`a last date that is over: ${over.join(", ")}. Write about something still open`);
  const hold = brief.section === "schemes" ? schemeHolds({ sources: article.sources.map(s => s.url), pages: brief.pages, openNow: draft.open_now, today: brief.date }) : [];
  return { problems: [...new Set(problems)], article, file, figures: first.figures, own, hold };
}

function main() {
  const slug = String(process.argv[2] || ""), dir = path.join(DESK, slug);
  const stop = (message, code = 1) => { console.error(message); process.exit(code); };
  const read = f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  if (!/^[a-z0-9-]+$/.test(slug) || !fs.existsSync(path.join(dir, "brief.json"))) stop("Usage: node scripts/agent/submit.mjs <slug>   (after scripts/agent/source.mjs made its brief)");
  const brief = read("brief.json");
  const state = fs.existsSync(path.join(dir, "state.json")) ? read("state.json") : { tries: 0 };
  const save = () => fs.writeFileSync(path.join(dir, "state.json"), JSON.stringify(state));
  if (state.tries >= MAX_SUBMISSIONS) stop(`STOP: ${MAX_SUBMISSIONS} tries used. Drop this article and say why.`, 4);
  const refuse = problems => {
    state.tries++; save();
    const left = MAX_SUBMISSIONS - state.tries;
    stop(`NOT SENT\n${problems.map(p => `- ${p}`).join("\n")}\n${left ? `Mend only these and run it again. ${left} of ${MAX_SUBMISSIONS - 1} fixes left.` : "STOP: no fixes left. Drop this article and say why."}`, left ? 1 : 4);
  };

  if (!fs.existsSync("node_modules/sharp")) stop("The picture tool is missing. Run: npm ci --ignore-scripts    then this command again.", 2);

  let draft;
  try { draft = read("article.json"); } catch (e) { refuse([`article.json cannot be read: ${e.message}`]); }
  const cover = ["png", "jpg", "jpeg", "webp"].map(x => path.resolve(dir, `cover.${x}`)).find(f => fs.existsSync(f));
  const others = [...articlesHere(), ...articlesOnOtherBranches({ except: state.branch })].filter(o => o.slug !== slug || o.branch);
  const settings = fs.readFileSync("content/settings/business.json", "utf8") + fs.readdirSync("content/products").join(" ");
  const { problems, article, file, figures, own, hold } = inspect(draft, brief, { others, known: settings });
  if (!cover) problems.push(`no picture: save it as ${dir}/cover.png, .jpg or .webp`);
  if (problems.length) refuse(problems);

  const record = { slug, section: brief.section, category: brief.category, date: brief.date, figures, own, ...(brief.section === "schemes" ? { hold } : {}) };
  const raw = JSON.stringify(article, null, 2) + "\n";
  record.check = { verdict: "pass", date: storeToday(), content_sha: contentSha(raw, record) };

  // A worktree of its own, from main, or from what was already pushed for this article.
  const git = (args, cwd = process.cwd()) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const branch = state.branch || `bot/${brief.section === "blog" ? brief.category : brief.section}-${brief.date}-${slug}`;
  const tree = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-article-"));
  let failed = null, url = "";
  try {
    git(["worktree", "add", "--quiet", "--force", "--detach", tree, state.pushed || "origin/main"]);
    if (fs.existsSync("node_modules")) fs.symlinkSync(path.resolve("node_modules"), path.join(tree, "node_modules"));
    const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(tree, f)), { recursive: true }); fs.writeFileSync(path.join(tree, f), text); };
    put(file, raw);
    put(recordFile(slug), JSON.stringify(record, null, 2) + "\n");
    const kicker = brief.category.replace(/-/g, " ");
    const made = spawnSync(process.execPath, ["scripts/thumbnails/compose-thumbnail.mjs", "--headline", String(draft.cover || article.title.split(":")[0]).trim(), "--kicker", kicker, "--artwork", cover, "--out", article.image], { cwd: tree, encoding: "utf8" });
    if (made.status !== 0) failed = [`cover: ${((made.stderr || "").match(/^.*(?:failed|Error).*$/m)?.[0] || made.stderr || "").trim().slice(0, 300)}`];
    if (!failed) {
      git(["add", "--", file, recordFile(slug), article.image], tree);
      if (git(["status", "--porcelain", "--untracked-files=no"], tree)) git(["commit", "--quiet", "-m", `bot(${brief.category}): ${article.title}`], tree);
      const guard = spawnSync(process.execPath, ["scripts/ci/bot-guard.mjs", "--base", "origin/main", "--head", "HEAD", "--branch", branch], { cwd: tree, encoding: "utf8" });
      if (guard.status !== 0) failed = [(guard.stderr || guard.stdout || "the website's checks failed").trim().slice(0, 2000)];
    }
    if (!failed) {
      const again = (what, run) => { for (let i = 1; ; i++) try { return run(); } catch (e) { if (i >= 3) throw new Error(`${what}: ${String(e.stderr || e.message).trim().slice(0, 400)}`); spawnSync("sleep", [String(i * 2)]); } };
      const head = git(["rev-parse", "HEAD"], tree);
      again("push", () => git(["push", "--quiet", "origin", `HEAD:refs/heads/${branch}`], tree));
      Object.assign(state, { branch, pushed: head }); save();
      url = again("pull request", () => openPullRequest({ branch, brief, article, figures, own, hold }));
    }
  } catch (e) {
    console.error(`The article is fine, but sending failed. Run the same command again.\n${e.message}`);
    process.exitCode = 2;
  } finally {
    // Only the temporary worktree made above.
    try { git(["worktree", "remove", "--force", tree]); } catch { fs.rmSync(tree, { recursive: true, force: true }); }
  }
  if (failed) refuse(failed);
  if (url) console.log(`SENT ${url} (${article.title})`);
  if (url && hold?.length) console.log(`WAITS FOR THE OWNER, do not change it to get past this: ${hold.join("; ")}`);
}

function openPullRequest({ branch, brief, article, figures, own, hold = [] }) {
  const gh = args => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const cell = s => String(s).replace(/\|/g, "\\|").replace(/\s+/g, " ");
  const body = `${article.description}
${hold.length ? `\n**Waits for the owner's yes:** ${hold.join("; ")}.\n` : ""}
**Page:** \`${SECTIONS[brief.section].urlPrefix}${article.slug}/\`
**Sources:** ${article.sources.map(s => `<${s.url}>`).join(", ")}

Every figure was found by script on the source pages:

| Figure | Words on the page |
|---:|---|
${figures.map(f => `| ${f.n} | ${cell(f.words)} |`).join("\n") || "| none | |"}
${own.length ? `\nThe store's own knowledge, or a sum:\n${own.map(o => `- ${cell(o)}`).join("\n")}\n` : ""}
Published by \`scripts/release-pr.mjs\`: with the owner's yes, or by the schedule when \`AUTO_PUBLISH_ENABLED\` is \`true\`.`;
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kisan-pr-")), "body.md");
  fs.writeFileSync(tmp, body);
  try {
    let url = "";
    try { url = gh(["pr", "view", branch, "--json", "url,state", "--jq", 'select(.state=="OPEN").url']); } catch { /* none yet */ }
    if (url) gh(["pr", "edit", branch, "--body-file", tmp]);
    else url = gh(["pr", "create", "--base", "main", "--head", branch, "--title", `bot(${brief.category}): ${article.title}`, "--body-file", tmp]);
    return url;
  } finally { fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); }
}

if (import.meta.url === `file://${process.argv[1]}`) main();

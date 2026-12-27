// Deterministic PR gate for Kisan-Store (run by .github/workflows/bot-pr-check.yml and locally).
//
// Usage:
//   node scripts/ci/bot-guard.mjs [--base <ref>] [--head <ref>] [--branch <head_ref>]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { hindiStatus } from "../lib/article-page.mjs";
import { isOfficialGovUrl, hasCheckedDate, SECTIONS } from "../lib/articles.mjs";
import { articleProblems, recordProblems, articlesHere, articlesOnOtherBranches, readRecord } from "../lib/article-audit.mjs";
import { ALLOWED_BOT_FILE_RE, BOT_BRANCH_RE } from "../lib/bot-rules.mjs";

const DANGEROUS_MARKUP_RE = /<\s*(script|iframe|object|embed|svg|style)\b|javascript\s*:|data\s*:\s*text\/html|\bon(?:error|load|click|mouseover|focus)\s*=/i;
const SECRET_RE = /\b(?:sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|sb_secret_[A-Za-z0-9_-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;
const SHORTENER_RE = /^https?:\/\/(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|cutt\.ly|rb\.gy|shorturl\.at)\//i;
const MAX_COVER_BYTES = 100 * 1024;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const k = argv[i].slice(2);
      args[k] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    }
  }
  return args;
}

const sh = (cmd, args, cwd = process.cwd()) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const errors = [];
const fail = msg => errors.push(msg);

/** True when the version on the base branch is an automated article (or its cover). */
function botWroteBefore(base, file) {
  const slug = path.basename(file).replace(/\.(json|jpg)$/, "");
  const at = sh("git", ["merge-base", base, "HEAD"]).trim();
  return Object.values(SECTIONS).some(({ dir }) => {
    try { return JSON.parse(sh("git", ["show", `${at}:${dir}/${slug}.json`])).author === "the-kisan-store-desk"; } catch { return false; }
  });
}

async function checkBotDiff({ base, head, branch }) {
  if (!BOT_BRANCH_RE.test(branch)) {
    fail(`Bot branch name "${branch}" does not match required pattern ${BOT_BRANCH_RE}`);
  }
  let diffOut = "";
  try {
    diffOut = sh("git", ["diff", "--name-status", `${base}...${head}`]).trim();
  } catch (e) {
    fail(`Could not compute git diff ${base}...${head}: ${e.stderr || e.message}`);
    return;
  }
  if (!diffOut) {
    console.log("bot-guard: no changed files between base and head.");
    return;
  }
  const hasSharp = fs.existsSync(path.resolve("node_modules/sharp"));
  const sharp = hasSharp ? (await import("sharp")).default : null;

  const others = [...articlesHere(), ...articlesOnOtherBranches({ except: branch })];

  for (const line of diffOut.split("\n")) {
    const parts = line.split("\t");
    const status = parts[0];
    const file = parts[parts.length - 1];
    if (status.startsWith("D")) {
      fail(`Bot PRs may not delete files: ${file}`);
      continue;
    }
    if (status.startsWith("R")) {
      fail(`Bot PRs may not rename existing files: ${parts[1]} -> ${file}`);
      continue;
    }
    if (!ALLOWED_BOT_FILE_RE.test(file)) {
      fail(`Disallowed file path for bot/* PR: ${file}`);
      continue;
    }
    if (/\.(png|raw\.\w+|svg|html|js|mjs|css|ya?ml)$/i.test(file)) {
      fail(`Disallowed file extension for bot/* PR: ${file}`);
      continue;
    }
    if (!fs.existsSync(file)) continue;
    // Published work belongs to the owner: a bot may add articles, or correct one that
    // was written by the automation, but never overwrite anyone else's.
    if (status.startsWith("M") && /^content\/|^assets\//.test(file) && !botWroteBefore(base, file)) {
      fail(`${file}: already published and not written by the automation. Bot PRs may not change it.`);
      continue;
    }

    if (file.endsWith(".jpg")) {
      const size = fs.statSync(file).size;
      if (size >= MAX_COVER_BYTES) {
        fail(`${file}: ${(size / 1024).toFixed(1)} KB exceeds 100 KB limit.`);
      }
      if (sharp) {
        try {
          const meta = await sharp(file).metadata();
          if (meta.format !== "jpeg") fail(`${file}: format is "${meta.format}", expected "jpeg".`);
          if (meta.width !== 1200 || meta.height !== 675) {
            fail(`${file}: dimensions are ${meta.width}x${meta.height}, expected 1200x675.`);
          }
        } catch (e) {
          fail(`${file}: failed image inspection (${e.message}).`);
        }
      }
    }

    if (file.startsWith("content/") && file.endsWith(".json")) {
      const raw = fs.readFileSync(file, "utf8");
      if (SECRET_RE.test(raw)) fail(`${file}: potential secret/token detected.`);
      if (DANGEROUS_MARKUP_RE.test(raw)) fail(`${file}: disallowed HTML/script/URI pattern detected.`);
      let data;
      try {
        data = JSON.parse(raw);
      } catch (e) {
        fail(`${file}: invalid JSON (${e.message}).`);
        continue;
      }
      const expectedName = `${data.slug}.json`;
      if (path.basename(file) !== expectedName) {
        fail(`${file}: filename must match slug ("${expectedName}").`);
      }
      if (data.author !== "the-kisan-store-desk") {
        fail(`${file}: automated drafts must set "author": "the-kisan-store-desk" (got ${JSON.stringify(data.author)}).`);
      }
      if (!String(data.title_hi || "").trim() || !String(data.description_hi || "").trim()) {
        fail(`${file}: missing Hindi title_hi or description_hi.`);
      }
      if (hindiStatus(data) !== "complete") {
        fail(`${file}: Hindi content_hi is missing or shorter than 25% of English body (got "${hindiStatus(data)}").`);
      }
      if (String(data.seo_title || "").length > 65) {
        fail(`${file}: seo_title exceeds 65 characters (${data.seo_title.length}).`);
      }
      if (String(data.meta_description || "").length > 160) {
        fail(`${file}: meta_description exceeds 160 characters (${data.meta_description.length}).`);
      }
      for (const s of Array.isArray(data.sources) ? data.sources : []) {
        const u = String(s?.url || "").trim();
        if (u && SHORTENER_RE.test(u)) fail(`${file}: URL shortener disallowed (${u}).`);
        if (file.startsWith("content/schemes/")) {
          if (!isOfficialGovUrl(u)) fail(`${file}: scheme source URL must be .gov.in/.nic.in (${u}).`);
          if (!hasCheckedDate(s)) fail(`${file}: scheme source missing checked date YYYY-MM-DD (${u}).`);
        }
      }
      if (file.startsWith("content/schemes/") && !(Array.isArray(data.sources) && data.sources.length)) {
        fail(`${file}: government scheme must include at least one official .gov.in/.nic.in source.`);
      }
      const section = Object.keys(SECTIONS).find(k => file.startsWith(SECTIONS[k].dir + "/"));
      const rest = others.filter(o => o.file !== file || o.branch);
      for (const p of articleProblems(data, { section, others: rest, file })) fail(`${file}: ${p}`);
      try {
        for (const p of recordProblems(data, raw, readRecord(data.slug))) fail(`${file}: ${p}`);
      } catch (e) {
        fail(`${file}: its record cannot be read (${e.message}).`);
      }
    }

    if (file.startsWith(".agents/state/")) {
      const raw = fs.readFileSync(file, "utf8");
      if (SECRET_RE.test(raw)) fail(`${file}: potential secret/token detected.`);
    }
  }
}

async function checkBuildAndTestsInTempCopy() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-bot-guard-"));
  try {
    sh("sh", ["-c", `git ls-files -co --exclude-standard -z | xargs -0 cp --parents -t "${tmp}/"`]);
    if (fs.existsSync(path.resolve("node_modules"))) {
      fs.symlinkSync(path.resolve("node_modules"), path.join(tmp, "node_modules"));
    }
    const steps = [
      ["build", ["scripts/build.mjs"]],
      ["validate-content", ["scripts/validate-content.mjs", "--strict"]],
      ["article-seo-check", ["tests/article-seo-check.mjs"]],
      ["advanced-seo-test", ["tests/advanced-seo-test.mjs"]],
      ["markdown-test", ["tests/markdown-test.mjs"]],
      ["cms-config-check", ["tests/cms-config-check.mjs"]],
      ["check-cms-coverage", ["scripts/check-cms-coverage.mjs"]]
    ];
    const run = ([label, args]) => new Promise(done => execFile(process.execPath, args, { cwd: tmp, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }, (e, stdout, stderr) => {
      if (!e) console.log(`PASS  ${label}: ${stdout.trim().split("\n").pop() || "ok"}`);
      else fail(`${label} failed:\n${(stdout + "\n" + (stderr || e.message)).trim().slice(0, 1200)}`);
      done();
    }));
    // The build writes the pages the other checks only read, so those run side by side.
    await run(steps[0]);
    await Promise.all(steps.slice(1).map(run));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const branch = String(args.branch || sh("git", ["rev-parse", "--abbrev-ref", "HEAD"])).trim();
  const base = String(args.base || "origin/main").trim();
  const head = String(args.head || "HEAD").trim();
  const autoPublish = String(process.env.AUTO_PUBLISH_ENABLED || "false").trim();

  console.log(`bot-guard: branch=${branch} base=${base} AUTO_PUBLISH_ENABLED=${autoPublish}`);
  if (branch.startsWith("bot/")) {
    await checkBotDiff({ base, head, branch });
  } else {
    console.log("bot-guard: non-bot branch — skipping bot/* file allow-list, running full throwaway build & checks.");
  }
  await checkBuildAndTestsInTempCopy();

  if (errors.length) {
    console.error(`\nbot-guard FAILED with ${errors.length} issue(s):`);
    for (const err of errors) console.error("  - " + err);
    process.exit(1);
  }
  console.log("\nbot-guard PASSED all deterministic checks.");
}

main().catch(err => {
  console.error("bot-guard error:", err);
  process.exit(1);
});

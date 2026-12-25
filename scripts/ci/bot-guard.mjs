// Deterministic PR gate for Kisan-Store (run by .github/workflows/bot-pr-check.yml and locally).
//
// Usage:
//   node scripts/ci/bot-guard.mjs [--base <ref>] [--head <ref>] [--branch <head_ref>]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { hindiStatus } from "../lib/article-page.mjs";
import { isOfficialGovUrl, hasCheckedDate } from "../lib/articles.mjs";

const BOT_BRANCH_RE = /^bot\/(buying-guides|plumbing|sanitaryware|hardware|borewell-irrigation|engine-oil-lubricants|tractor-spares|home-improvement|store-news|schemes|astawan)-\d{4}-\d{2}-\d{2}(?:-[a-z0-9-]+)?$/;
const ALLOWED_BOT_FILE_RE = /^(?:content\/(?:blogs|schemes|astawan)\/[a-z0-9]+(?:-[a-z0-9]+)*\.json|assets\/images\/(?:blog|schemes|astawan)\/[a-z0-9]+(?:-[a-z0-9]+)*\.jpg|\.agents\/state\/.+)$/;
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
    }

    if (file.startsWith(".agents/state/")) {
      const raw = fs.readFileSync(file, "utf8");
      if (SECRET_RE.test(raw)) fail(`${file}: potential secret/token detected.`);
    }
  }
}

function checkBuildAndTestsInTempCopy() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-bot-guard-"));
  try {
    sh("sh", ["-c", `git ls-files -co --exclude-standard -z | xargs -0 -I{} cp --parents "{}" "${tmp}/"`]);
    if (fs.existsSync(path.resolve("node_modules"))) {
      fs.symlinkSync(path.resolve("node_modules"), path.join(tmp, "node_modules"));
    }
    const steps = [
      ["build", ["scripts/build.mjs"]],
      ["validate-content", ["scripts/validate-content.mjs", "--strict"]],
      ["article-seo-check", ["tests/article-seo-check.mjs"]],
      ["markdown-test", ["tests/markdown-test.mjs"]],
      ["cms-config-check", ["tests/cms-config-check.mjs"]],
      ["check-cms-coverage", ["scripts/check-cms-coverage.mjs"]]
    ];
    for (const [label, args] of steps) {
      try {
        const out = sh(process.execPath, args, tmp);
        const last = out.trim().split("\n").pop() || "ok";
        console.log(`PASS  ${label}: ${last}`);
      } catch (e) {
        fail(`${label} failed:\n${((e.stdout || "") + "\n" + (e.stderr || e.message)).trim().slice(0, 1200)}`);
      }
    }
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
  checkBuildAndTestsInTempCopy();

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

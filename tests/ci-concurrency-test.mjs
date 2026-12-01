// End-to-end test of the workflow's build-and-commit script
// (scripts/ci/commit-generated.sh) against a throwaway local Git remote.
//
// Pages CMS saves are simulated as commits pushed by a second clone. To make the
// race deterministic, a pre-push hook in the "CI" clone pushes CMS commits at
// the exact moment the build tries to push, so the build's push is rejected and
// must recover.
//
// Nothing here touches the real repository or GitHub.
// Usage: node tests/ci-concurrency-test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const SRC = process.cwd();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-ci-test-"));
const REMOTE = path.join(TMP, "remote.git");
const results = [];

const sh = (cmd, args, cwd, env = {}) =>
  execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } });
const git = (cwd, ...args) => sh("git", args, cwd).trim();
const ident = ["-c", "user.name=Pages CMS (test)", "-c", "user.email=cms@test.local"];

function check(name, fn) {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(n => name.startsWith(n + "."))) return;
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: error.message });
    console.log(`FAIL  ${name}\n      ${error.message.split("\n").join("\n      ")}`);
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// --- seed a remote with the current working tree (including uncommitted Phase 1 work)
function seed() {
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(TMP, { recursive: true });
  sh("git", ["init", "-q", "--bare", "-b", "main", REMOTE], TMP);
  const seedDir = path.join(TMP, "seed");
  fs.mkdirSync(seedDir);
  sh("sh", ["-c", `cd "${SRC}" && git ls-files -co --exclude-standard -z | xargs -0 -I{} cp --parents "{}" "${seedDir}/"`], SRC);
  git(seedDir, "init", "-q", "-b", "main");
  git(seedDir, "add", "-A");
  git(seedDir, ...ident, "commit", "-q", "-m", "seed");
  git(seedDir, "remote", "add", "origin", REMOTE);
  git(seedDir, "push", "-q", "origin", "main");
}
function clone(name) {
  const dir = path.join(TMP, name);
  fs.rmSync(dir, { recursive: true, force: true });
  sh("git", ["clone", "-q", REMOTE, dir], TMP);
  return dir;
}
function cmsEdit(dir, message, mutate) {
  git(dir, "pull", "-q", "--rebase", "origin", "main");
  mutate(dir);
  git(dir, "add", "-A");
  git(dir, ...ident, "commit", "-q", "-m", message);
  git(dir, "push", "-q", "origin", "main");
}
function runCI(dir, { hook } = {}) {
  if (hook) {
    const hookFile = path.join(dir, ".git", "hooks", "pre-push");
    fs.writeFileSync(hookFile, hook, { mode: 0o755 });
  }
  try {
    const out = sh("bash", ["scripts/ci/commit-generated.sh", "main"], dir, { ALLOW_LOCAL_CI_SCRIPT: "1", ATTEMPTS: "4" });
    return { code: 0, out };
  } catch (error) {
    return { code: error.status, out: (error.stdout || "") + (error.stderr || "") };
  }
}
const remoteFile = (file) => git(clone("inspect"), "show", `HEAD:${file}`);
const remoteLog = () => git(clone("inspect-log"), "log", "--format=%s", "-n", "20").split("\n");
// Simulates editing products in Pages CMS: one file per product in content/products/.
// fn receives the products in catalogue order; removing one deletes its file.
const editProducts = (dir, fn) => {
  const folder = path.join(dir, "content/products");
  const list = fs.readdirSync(folder).filter(f => f.endsWith(".json"))
    .map(f => ({ ...JSON.parse(fs.readFileSync(path.join(folder, f), "utf8")), _file: f }))
    .sort((a, b) => (a.sort_order ?? 1e9) - (b.sort_order ?? 1e9));
  const before = new Set(list.map(p => p._file));
  fn(list);
  for (const p of list) {
    const { _file, ...data } = p;
    fs.writeFileSync(path.join(folder, _file), JSON.stringify(data, null, 2) + "\n");
    before.delete(_file);
  }
  for (const removed of before) fs.rmSync(path.join(folder, removed));
};
// A fresh build of the final remote content must produce exactly what is committed.
function assertRemoteConsistent() {
  const dir = clone("verify");
  sh("node", ["scripts/build.mjs"], dir);
  const diff = git(dir, "status", "--porcelain");
  assert(!diff, `committed generated files do not match the committed content:\n${diff}`);
}

// ------------------------------------------------------------------ scenarios
seed();

check("1. No content change: build commits nothing", () => {
  const before = git(clone("a"), "rev-parse", "HEAD");
  const r = runCI(clone("ci1"));
  assert(r.code === 0, r.out);
  assert(/No generated changes to commit/.test(r.out), "expected no commit:\n" + r.out);
  assert(git(clone("b"), "rev-parse", "HEAD") === before, "remote changed");
});

check("2. CMS edit, then build: generated files follow the edit", () => {
  cmsEdit(clone("cms"), "Update content/products (via Pages CMS)", d =>
    editProducts(d, list => { list[0].description = "TEST-EDIT-ONE valve description."; }));
  const r = runCI(clone("ci2"));
  assert(r.code === 0, r.out);
  assert(remoteFile("content/products-index.json").includes("TEST-EDIT-ONE"), "products-index.json not rebuilt");
  assert(remoteFile("products/valve/index.html").includes("TEST-EDIT-ONE"), "product page not rebuilt");
  assertRemoteConsistent();
});

check("3. CMS edit saved while the build is pushing: edit kept, build redone", () => {
  const cms = clone("cms3");
  const hook = `#!/bin/sh
# Simulate a Pages CMS save landing during the build (first push only).
M="$(cd "$(dirname "$0")" && pwd)/raced"; unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX
[ -f "$M" ] && exit 0
touch "$M"
cd "${cms}" && git pull -q --rebase origin main && \\
node -e 'const f="content/products/high-pressure-shower.json";const p=JSON.parse(require("fs").readFileSync(f));p.description="TEST-RACE-EDIT shower";require("fs").writeFileSync(f,JSON.stringify(p,null,2)+"\\n")' && \\
git add -A && git -c "user.name=Pages CMS test" -c user.email=cms@test.local commit -q -m "Update content/products (via Pages CMS)" && git push -q origin main
status=$?
[ $status -ne 0 ] && echo "TEST HOOK FAILED ($status)" >&2
exit 0
`;
  const ci = clone("ci3");
  // Give the build something to commit so it reaches the push.
  cmsEdit(clone("cms3b"), "Update content/products (via Pages CMS)", d =>
    editProducts(d, list => { list[2].description = "TEST-BEFORE-RACE tank"; }));
  git(ci, "pull", "-q", "origin", "main");
  const r = runCI(ci, { hook });
  assert(r.code === 0, r.out);
  assert(/Push rejected/.test(r.out), "the race was not exercised:\n" + r.out);
  const index = remoteFile("content/products-index.json");
  assert(index.includes("TEST-RACE-EDIT") && index.includes("TEST-BEFORE-RACE"), `an edit is missing from the generated index (race edit: ${index.includes("TEST-RACE-EDIT")}, earlier edit: ${index.includes("TEST-BEFORE-RACE")})`);
  const source = remoteFile("content/products.json");
  assert(source.includes("TEST-RACE-EDIT") && source.includes("TEST-BEFORE-RACE") && source.includes("TEST-EDIT-ONE"), "a CMS edit was lost");
  assert(remoteLog()[0] === "Build content indexes and product pages", "generated commit is not on top");
  assertRemoteConsistent();
});

check("4. Two CMS saves while the build is pushing: both kept", () => {
  const cms = clone("cms4");
  const hook = `#!/bin/sh
M="$(cd "$(dirname "$0")" && pwd)/races"; unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX
n=$(cat "$M" 2>/dev/null || echo 0)
[ "$n" -ge 2 ] && exit 0
echo $((n+1)) > "$M"
cd "${cms}" && git pull -q --rebase origin main && \\
echo "{\\"title\\":\\"Race article $n\\",\\"slug\\":\\"race-article-$n\\",\\"description\\":\\"d\\",\\"date\\":\\"2026-12-0$((n+1))\\",\\"status\\":\\"Published\\",\\"content\\":\\"Body $n\\"}" > content/blogs/race-$n.json && \\
git add -A && git -c "user.name=Pages CMS test" -c user.email=cms@test.local commit -q -m "Create content/blogs/race-$n.json (via Pages CMS)" && git push -q origin main
exit 0
`;
  cmsEdit(clone("cms4b"), "Update content/products (via Pages CMS)", d =>
    editProducts(d, list => { list[3].description = "TEST-FOUR fasteners"; }));
  const r = runCI(clone("ci4"), { hook });
  assert(r.code === 0, r.out);
  assert((r.out.match(/Push rejected/g) || []).length === 2, "expected two rejected pushes:\n" + r.out);
  const sitemap = remoteFile("sitemap.xml");
  assert(sitemap.includes("/blog/race-article-0/") && sitemap.includes("/blog/race-article-1/"), "a racing article is missing from the sitemap");
  for (const n of [0, 1]) assert(remoteFile(`blog/race-article-${n}/index.html`).includes(`Race article ${n}`), `article page blog/race-article-${n}/ was not committed`);
  assert(remoteFile("content/blog-index.json").includes("race-article-1"), "blog index missing the second article");
  assertRemoteConsistent();
});

check("5. Invalid JSON saved: build fails, nothing is pushed", () => {
  cmsEdit(clone("cms5"), "Update content/blogs/race-0.json (via Pages CMS)", d =>
    fs.writeFileSync(path.join(d, "content/blogs/race-0.json"), "{ broken"));
  const before = git(clone("x5"), "rev-parse", "HEAD");
  const r = runCI(clone("ci5"));
  assert(r.code !== 0, "build should fail");
  assert(/race-0\.json is not valid JSON/.test(r.out), "error does not name the file:\n" + r.out);
  assert(git(clone("y5"), "rev-parse", "HEAD") === before, "something was pushed");
  cmsEdit(clone("cms5b"), "Delete content/blogs/race-0.json (via Pages CMS)", d =>
    fs.rmSync(path.join(d, "content/blogs/race-0.json")));
});

check("6. Product deleted in CMS: page reported as stale, not deleted; sitemap updated", () => {
  cmsEdit(clone("cms6"), "Update content/products (via Pages CMS)", d =>
    editProducts(d, list => { list.splice(list.findIndex(p => p.name === "Water Tank"), 1); }));
  const r = runCI(clone("ci6"));
  assert(r.code === 0, r.out);
  assert(/STALE PAGE: \/products\/water-tank\//.test(r.out), "stale page not reported:\n" + r.out);
  const dir = clone("x6");
  assert(fs.existsSync(path.join(dir, "products/water-tank/index.html")), "stale page was deleted");
  assert(!remoteFile("sitemap.xml").includes("/products/water-tank/"), "deleted product still in sitemap");
  assertRemoteConsistent();
});

check("7. All products removed in CMS: build succeeds, pages kept and reported", () => {
  cmsEdit(clone("cms7"), "Delete content/products (via Pages CMS)", d => editProducts(d, list => list.splice(0)));
  const r = runCI(clone("ci7"));
  assert(r.code === 0, "build failed on an empty products file:\n" + r.out);
  assert(remoteFile("content/products.json").trim() === "[]", "products.json should be an empty list");
  assert((r.out.match(/STALE PAGE: \/products\//g) || []).length === 9, "expected 9 stale product pages");
  assert(fs.existsSync(path.join(clone("y7"), "products/valve/index.html")), "product page deleted");
  assert(!remoteFile("sitemap.xml").includes("/products/"), "sitemap still lists products");
});

check("8. A build that changes a non-generated file commits nothing", () => {
  const dir = clone("ci8");
  // Simulate a faulty generator: it rewrites a CMS content file.
  const gen = path.join(dir, "scripts/build-brands-index.mjs");
  fs.appendFileSync(gen, '\nfs.appendFile("content/updates/diwali-shop-timing.json", " ", () => {});\n');
  git(dir, "add", "-A");
  git(dir, ...ident, "commit", "-q", "-m", "faulty generator");
  git(dir, "push", "-q", "origin", "main");
  const before = git(clone("x8"), "rev-parse", "HEAD");
  const r = runCI(clone("ci8b"));
  assert(r.code !== 0, "expected failure");
  assert(/must never change/.test(r.out) && /diwali-shop-timing\.json/.test(r.out), r.out);
  assert(git(clone("y8"), "rev-parse", "HEAD") === before, "something was pushed");
  // Remove the faulty generator again so later scenarios start clean.
  const fix = clone("fix8");
  git(fix, "revert", "--no-edit", "HEAD");
  git(fix, "push", "-q", "origin", "main");
});

check("10. Business Information saved in CMS: every page and script is rebuilt and committed", () => {
  cmsEdit(clone("cms10"), "Update content/settings/business.json (via Pages CMS)", d => {
    const f = path.join(d, "content/settings/business.json");
    const b = JSON.parse(fs.readFileSync(f, "utf8"));
    b.phone = "+919876543210";
    b.whatsapp = "919876543210";
    fs.writeFileSync(f, JSON.stringify(b, null, 2) + "\n");
  });
  const r = runCI(clone("ci10"));
  assert(r.code === 0, r.out);
  for (const file of ["index.html", "contact.html", "privacy.html", "products.html", "products/index.html", "astawan/index.html", "contact.js", "customer-popup.js", "home.js", "products-catalog.js", "trade-partners.js"]) {
    const text = remoteFile(file);
    assert(!text.includes("9667540112"), `${file} still has the old number after the CMS edit`);
  }
  assert(remoteFile("index.html").includes('"telephone": "+919876543210"'), "structured data not updated");
  assertRemoteConsistent();
});

check("9. Refuses to run outside CI (protects a working copy)", () => {
  let code = 0;
  try { sh("bash", ["scripts/ci/commit-generated.sh", "main"], clone("ci9"), { ALLOW_LOCAL_CI_SCRIPT: "", GITHUB_ACTIONS: "" }); }
  catch (error) { code = error.status; }
  assert(code === 2, `expected exit 2, got ${code}`);
});

fs.rmSync(TMP, { recursive: true, force: true });
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

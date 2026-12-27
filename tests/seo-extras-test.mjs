// Phase 8 tests, each on the real build in a throwaway copy:
// - every kind of content ERROR stops the build and changes no generated file;
// - the new warnings (large image, product without description);
// - sitemap images, robots.txt and llms.txt follow the settings and content.
//
// Usage: node tests/seo-extras-test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { GENERATED_PATHS } from "../scripts/lib/generated-paths.mjs";

const SRC = process.cwd();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-seo-extras-test-"));
const results = [];
const test = (name, fn) => {
  try { fn(); results.push(true); console.log(`PASS  ${name}`); }
  catch (error) { results.push(false); console.log(`FAIL  ${name}\n      ${String(error.message).split("\n").join("\n      ")}`); }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
function copy() {
  const dir = fs.mkdtempSync(path.join(TMP, "site-"));
  sh("sh", ["-c", `git ls-files -co --exclude-standard -z | xargs -0 -I{} cp --parents "{}" "${dir}/"`], SRC);
  return dir;
}
const read = (dir, f) => fs.readFileSync(path.join(dir, f), "utf8");
const json = (dir, f) => JSON.parse(read(dir, f));
const writeJson = (dir, f, data) => fs.writeFileSync(path.join(dir, f), JSON.stringify(data, null, 2) + "\n");
const build = dir => sh("node", ["scripts/build.mjs"], dir);
/** Contents of every generated file, to prove a failed build changed nothing. */
function generated(dir) {
  const files = [];
  for (const g of GENERATED_PATHS) {
    const p = path.join(dir, g);
    if (!fs.existsSync(p)) continue;
    if (fs.statSync(p).isDirectory()) for (const f of fs.readdirSync(p, { recursive: true })) { const q = path.join(p, f); if (fs.statSync(q).isFile()) files.push(q); }
    else files.push(p);
  }
  return files.sort().map(f => f + "\0" + fs.readFileSync(f, "utf8")).join("\0");
}

// ---------------------------------------------------------------------------
const ERRORS = [
  ["a product image file that does not exist", dir => { const f = "content/products/valve.json"; writeJson(dir, f, { ...json(dir, f), image: "assets/images/missing-photo.webp" }); }, /Product "Valve" uses an image that does not exist/],
  ["a guide cover image that does not exist", dir => { const f = "content/blogs/how-to-choose-the-right-plumbing-path.json"; writeJson(dir, f, { ...json(dir, f), image: "assets/images/missing-cover.webp" }); }, /uses a cover image that does not exist/],
  ["a gallery photo that does not exist", dir => { const f = fs.readdirSync(path.join(dir, "content/media")).find(x => x.endsWith(".json")); writeJson(dir, `content/media/${f}`, { ...json(dir, `content/media/${f}`), status: "Published", image: "assets/images/missing-gallery.webp" }); }, /Gallery item .* uses an image that does not exist/],
  ["a brand logo that does not exist", dir => { const f = "content/brands/astral.json"; writeJson(dir, f, { ...json(dir, f), logo: "assets/brands/missing-logo.png" }); }, /uses a logo that does not exist/],
  ["an empty Pages CMS list file", dir => fs.writeFileSync(path.join(dir, "content/homepage-promotions.json"), ""), /is empty, so Pages CMS cannot open/],
  ["invalid JSON in a product", dir => fs.writeFileSync(path.join(dir, "content/products/valve.json"), "{ broken"), /not valid JSON|Unexpected token|JSON/]
];
for (const [what, change, message] of ERRORS) {
  test(`The build stops on ${what} and changes nothing`, () => {
    const dir = copy();
    const before = generated(dir);
    change(dir);
    let code = 0, out = "";
    try { build(dir); } catch (error) { code = error.status; out = (error.stdout || "") + (error.stderr || ""); }
    assert(code !== 0, "build did not stop");
    assert(message.test(out), `message not shown:\n${out.slice(0, 800)}`);
    assert(generated(dir) === before, "generated files changed");
  });
}

test("Large images and products without a description are reported as warnings (the build continues)", () => {
  const dir = copy();
  const big = "assets/images/test-large-photo.jpg";
  fs.writeFileSync(path.join(dir, big), Buffer.alloc(1024 * 1024 + 10));
  const f = "content/products/fasteners.json";
  writeJson(dir, f, { ...json(dir, f), image: big, description: "" });
  build(dir);
  const report = sh("node", ["scripts/validate-content.mjs"], dir);
  assert(/WARNING: Product "Fasteners" uses a large image \(1\.0 MB\)/.test(report), "large image not reported:\n" + report);
  assert(/WARNING: Product "Fasteners" has no description/.test(report), "missing description not reported");
});

test("Sitemap lists each page's photo; drafts and hidden pages are never listed", () => {
  const dir = copy();
  const f = "content/blogs/how-to-choose-the-right-plumbing-path.json";
  writeJson(dir, f, { ...json(dir, f), status: "Draft" });
  build(dir);
  const sitemap = read(dir, "sitemap.xml");
  assert(/<loc>https:\/\/thekisanstore\.in\/products\/valve\/<\/loc>(?:<xhtml:link\s[^>]*\/>)*<image:image><image:loc>https:\/\/thekisanstore\.in\/assets\/images\/[^<]+<\/image:loc>(?:<image:title>[^<]*<\/image:title>)?<\/image:image>/.test(sitemap), "product image missing");
  assert(!sitemap.includes("choose-right-plumbing-path"), "draft in sitemap");
  assert(!read(dir, "llms.txt").includes("choose-right-plumbing-path"), "draft in llms.txt");
  assert(!read(dir, "llms-full.txt").includes("choose-right-plumbing-path"), "draft in llms-full.txt");
  assert(!read(dir, "feed.xml").includes("choose-right-plumbing-path"), "draft in feed.xml");
  for (const hidden of ["admin-reviews.html", "blog-post.html"]) assert(!sitemap.includes(hidden), `${hidden} in sitemap`);
});

test("robots.txt and llms.txt follow Business Information and content", () => {
  const dir = copy();
  assert(read(dir, "robots.txt") === read(SRC, "robots.txt"), "robots.txt not stable");
  const b = json(dir, "content/settings/business.json");
  b.phone = "+919876543210"; b.whatsapp = "919876543210";
  writeJson(dir, "content/settings/business.json", b);
  const p = "content/products/valve.json";
  writeJson(dir, p, { ...json(dir, p), description: "## Heading\n\nA **test** valve description." });
  build(dir);
  const llms = read(dir, "llms.txt");
  assert(llms.includes("- Phone: +91 98765 43210") && llms.includes("https://wa.me/919876543210"), "llms.txt store details not updated");
  assert(llms.includes("(https://thekisanstore.in/products/valve/): A test valve description."), "product description not plain text");
  assert(read(dir, "robots.txt") === "# The Kisan Store – https://thekisanstore.in\nUser-agent: *\nAllow: /\n\nSitemap: https://thekisanstore.in/sitemap.xml\n", "robots.txt changed");
});

fs.rmSync(TMP, { recursive: true, force: true });
const failed = results.filter(x => !x).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

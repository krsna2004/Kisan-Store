// Tests for the Pages CMS product catalogue (content/products/, categories/, brands/).
// Every scenario runs in a throwaway copy of the repository.
//
// Usage: node tests/catalogue-test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { check as roundTrip } from "../scripts/migrate/catalogue.mjs";
import { confirmedPrice } from "../scripts/lib/product-data.mjs";

const SRC = process.cwd();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-catalogue-test-"));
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
const writeJson = (dir, f, data) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), JSON.stringify(data, null, 2) + "\n"); };
const build = dir => sh("node", ["scripts/build.mjs"], dir);
const jsonld = html => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(m => JSON.parse(m[1]));

// ---------------------------------------------------------------------------
test("Adding a category, a brand and a product in the CMS creates the page, catalogue and search entries", () => {
  const dir = copy();
  writeJson(dir, "content/categories/test-category.json", { name: "Test Category", name_hi: "टेस्ट श्रेणी", slug: "test-category" });
  writeJson(dir, "content/brands/test-brand.json", { name: "Test Brand", slug: "test-brand", show_in_carousel: true });
  writeJson(dir, "content/products/test-product.json", {
    name: "Test Product", category: "test-category", brand: "test-brand", available: true,
    description: "A test product.", name_hi: "टेस्ट उत्पाद", slug: "test-product", status: "Published"
  });
  build(dir);
  const page = read(dir, "products/test-product/index.html");
  assert(page.includes('<h1 data-en="Test Product" data-hi="टेस्ट उत्पाद">Test Product</h1>'), "page heading missing");
  assert(page.includes('<p class="product-brand">Brand: <strong>Test Brand</strong></p>'), "brand line missing");
  const product = json(dir, "content/products.json").find(p => p.slug === "test-product");
  assert(product && product.category === "Test Category" && product.category_hi === "टेस्ट श्रेणी" && product.brand === "Test Brand", "products.json entry wrong: " + JSON.stringify(product));
  const indexEntry = JSON.parse(read(dir, "content/products-index.json")).find(p => p.slug === "test-product");
  assert(indexEntry && indexEntry.category === "Test Category" && indexEntry.brand === "Test Brand", "catalogue/search index entry missing");
  assert(read(dir, "sitemap.xml").includes("/products/test-product/"), "sitemap missing the product");
  // The new product goes after the numbered ones; the existing order is kept.
  const names = json(dir, "content/products.json").map(p => p.name);
  assert(names[0] === "Valve" && names.at(-1) === "Test Product", "catalogue order changed: " + names.join(", "));
  // A brand with no logo is not added to the logo carousel.
  assert(!json(dir, "content/brands.json").some(b => b.name === "Test Brand"), "brand without logo appeared in the carousel");
});

test("Renaming a brand or category updates every product that uses it", () => {
  const dir = copy();
  const brand = json(dir, "content/brands/tirupati.json"); brand.name = "Tirupati Renamed"; writeJson(dir, "content/brands/tirupati.json", brand);
  const cat = json(dir, "content/categories/plumbing.json"); cat.name = "Plumbing Renamed"; writeJson(dir, "content/categories/plumbing.json", cat);
  // Every published product filed under this category must show the new name.
  const using = fs.readdirSync(path.join(dir, "content/products")).filter(f => f.endsWith(".json"))
    .map(f => json(dir, `content/products/${f}`)).filter(p => p.category === "plumbing" && p.status !== "Draft").length;
  assert(using >= 2, "fixture: needs at least two Plumbing products, found " + using);
  build(dir);
  const products = json(dir, "content/products.json");
  assert(products.find(p => p.slug === "water-hose-pipes").brand === "Tirupati Renamed", "brand not renamed");
  assert(products.filter(p => p.category === "Plumbing Renamed").length === using, `category not renamed on all ${using} products`);
  assert(read(dir, "products/water-hose-pipes/index.html").includes("Brand: <strong>Tirupati Renamed</strong>"), "product page brand not renamed");
  assert(json(dir, "content/brands.json").some(b => b.name === "Tirupati Renamed"), "carousel label not renamed");
});

test("A product set to Draft disappears from the catalogue and sitemap; its page is reported, not deleted", () => {
  const dir = copy();
  const p = json(dir, "content/products/water-tank.json"); p.status = "Draft"; writeJson(dir, "content/products/water-tank.json", p);
  const out = build(dir);
  assert(!json(dir, "content/products.json").some(x => x.slug === "water-tank"), "draft still in products.json");
  assert(!read(dir, "sitemap.xml").includes("/products/water-tank/"), "draft still in sitemap");
  assert(/STALE PAGE: \/products\/water-tank\//.test(out), "stale page not reported");
  assert(fs.existsSync(path.join(dir, "products/water-tank/index.html")), "page was deleted");
});

test("A product pointing to a deleted category or brand stops the build with a plain message and changes nothing", () => {
  const dir = copy();
  fs.rmSync(path.join(dir, "content/categories/plumbing.json"));
  const before = read(dir, "content/products.json");
  let out = "", code = 0;
  try { build(dir); } catch (error) { code = error.status; out = (error.stdout || "") + (error.stderr || ""); }
  assert(code !== 0, "build should fail");
  assert(/Product "Valve" uses the category "plumbing", which does not exist/.test(out), "message missing:\n" + out);
  assert(read(dir, "content/products.json") === before, "products.json changed");
});

test("Specifications and price: table, structured data and Offer only with a price", () => {
  const dir = copy();
  const p = json(dir, "content/products/laal-ghoda-diesel-engine-oil-20w-40-1-litre.json");
  delete p.price; // start without a price, whatever the owner has entered
  p.specifications = [{ label: "Pack size", value: "1 litre", label_hi: "पैक", value_hi: "1 लीटर" }, { label: "Grade", value: "20W-40" }];
  writeJson(dir, "content/products/laal-ghoda-diesel-engine-oil-20w-40-1-litre.json", p);
  build(dir);
  let html = read(dir, "products/laal-ghoda-diesel-engine-oil-20w-40-1-litre/index.html");
  assert(html.includes('<tr><th scope="row">Pack size</th><td>1 litre</td></tr>'), "English table row missing");
  assert(html.includes('<tr><th scope="row">पैक</th><td>1 लीटर</td></tr>'), "Hindi table row missing");
  assert(html.includes('<tr><th scope="row">Grade</th><td>20W-40</td></tr>'), "row without Hindi should fall back to English");
  let product = jsonld(html).find(d => d["@type"] === "Product");
  assert(product.additionalProperty?.length === 2, "additionalProperty missing");
  assert(!product.offers, "Offer present without a price");
  p.price = 249;
  writeJson(dir, "content/products/laal-ghoda-diesel-engine-oil-20w-40-1-litre.json", p);
  build(dir);
  html = read(dir, "products/laal-ghoda-diesel-engine-oil-20w-40-1-litre/index.html");
  product = jsonld(html).find(d => d["@type"] === "Product");
  // "Show as Available" is a display toggle, not stock: no availability without a Stock Status.
  assert(product.offers?.price === "249.00" && product.offers.priceCurrency === "INR" && !("availability" in product.offers), "Offer wrong: " + JSON.stringify(product.offers));
  assert(html.includes('<p class="product-price">₹249</p>'), "price not shown on the page");
  p.stock_status = "In stock";
  writeJson(dir, "content/products/laal-ghoda-diesel-engine-oil-20w-40-1-litre.json", p);
  build(dir);
  product = jsonld(read(dir, "products/laal-ghoda-diesel-engine-oil-20w-40-1-litre/index.html")).find(d => d["@type"] === "Product");
  assert(product.offers?.availability === "https://schema.org/InStock", "Stock Status not published: " + JSON.stringify(product.offers));
});

test("Every product page has one <h1>, a BreadcrumbList and no made-up SKU or Offer", () => {
  for (const file of fs.readdirSync(path.join(SRC, "content/products")).filter(f => f.endsWith(".json"))) {
    const slug = file.replace(/\.json$/, "");
    const html = read(SRC, `products/${slug}/index.html`);
    assert((html.match(/<h1\b/g) || []).length === 1, `${slug}: not exactly one <h1>`);
    const data = jsonld(html);
    const product = data.find(d => d["@type"] === "Product");
    assert(data.some(d => d["@type"] === "BreadcrumbList"), `${slug}: BreadcrumbList missing`);
    // An Offer appears exactly when the owner entered a price, with that price.
    const price = confirmedPrice(json(SRC, `content/products/${file}`));
    assert(price === null ? !product.offers : product.offers?.price === price.toFixed(2), `${slug}: Offer does not match the price in Pages CMS (${price}): ${JSON.stringify(product.offers)}`);
    assert(!product.sku, `${slug}: SKU present but no SKU was entered`);
    assert(html.includes('<meta property="og:type" content="website">'), `${slug}: og:type`);
  }
});

test("Migration round trip with edge cases (missing slug, empty fields, Hindi, special characters, spaced brand)", () => {
  const dir = fs.mkdtempSync(path.join(TMP, "fixture-"));
  writeJson(dir, "content/products.json", [
    { name: "Pipe & Fitting <1\">", category: "Plumbing", available: true, image: "assets/images/a.jpg", description: "Line 1\n\n**Bold** & 'quote'", name_hi: "पाइप और फिटिंग", category_hi: "प्लंबिंग", description_hi: "" },
    { name: "Tap", category: "Sanitary", available: false, brand: "  Jaquar  ", category_hi: "सैनिटरी", slug: "tap-1", seo_title: "", search_keywords: [] },
    { name: "Hammer", category: "Tools", available: true, category_hi: "औज़ार", slug: "hammer", sku: "HM-1" }
  ]);
  writeJson(dir, "content/brands.json", [{ name: "Astral Pipes", image: "astral-pipes.png" }]);
  const { diffs, regenerated } = roundTrip(dir);
  // Empty values ("" and []) are not written back: the website treats them like missing values.
  const allowed = d => /description_hi: ""|seo_title: ""|search_keywords: \[\]/.test(d);
  const unexpected = diffs.filter(d => !allowed(d));
  assert(!unexpected.length, "unexpected differences:\n" + unexpected.join("\n"));
  assert(regenerated[0].slug === "pipe-fitting-1", "missing slug not frozen to the derived value: " + regenerated[0].slug);
  assert(regenerated[0].name === 'Pipe & Fitting <1">' && regenerated[0].description === "Line 1\n\n**Bold** & 'quote'", "special characters changed");
  assert(regenerated[1].brand === "Jaquar" && regenerated[1].available === false, "spaced brand or false availability wrong");
});

// Checks the lists as the migration seeded them (commit 6cc9bd2). Later edits made
// by the owner in Pages CMS are the owner's data and are not checked here.
test("Every seeded category and brand name, Hindi name and logo existed in the repository before Phase 3 (3c95858)", () => {
  const SEED = "6cc9bd2";
  const files = sh("git", ["ls-tree", "-r", "--name-only", "3c95858"], SRC).split("\n");
  const corpus = files.filter(f => /\.(json|yml|html|js|mjs)$/.test(f)).map(f => sh("git", ["show", `3c95858:${f}`], SRC)).join("\n");
  const missing = [];
  for (const folder of ["content/categories", "content/brands"]) {
    for (const file of sh("git", ["ls-tree", "--name-only", `${SEED}:${folder}`], SRC).split("\n").filter(f => f.endsWith(".json"))) {
      const entry = JSON.parse(sh("git", ["show", `${SEED}:${folder}/${file}`], SRC));
      for (const key of ["name", "name_hi"]) if (entry[key] && !corpus.includes(entry[key])) missing.push(`${folder}/${file} ${key}: ${entry[key]}`);
      if (entry.logo && !files.includes(entry.logo)) missing.push(`${folder}/${file} logo: ${entry.logo}`);
    }
  }
  assert(!missing.length, "not found in the baseline:\n" + missing.join("\n"));
});

fs.rmSync(TMP, { recursive: true, force: true });
const failed = results.filter(x => !x).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

// Product discovery outputs: the OpenAI ChatGPT feed adapter, the product page
// structured data, the sitemap and the Pages CMS product lifecycle.
//
// Part 1 tests the adapter and the shared product rules directly (fast).
// Part 2 runs the real build in throwaway copies of the repository, the way a
// Pages CMS save followed by the GitHub workflow would.
//
// Usage: node tests/product-discovery-test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { buildOpenAiFeed, toCsv, HEADERS } from "../scripts/integrations/openai-product-feed.mjs";
import { confirmedPrice, stockStatus, invalidStockStatus, productImageUrl } from "../scripts/lib/product-data.mjs";

const SRC = process.cwd();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-discovery-test-"));
const results = [];
const test = (name, fn) => {
  try { fn(); results.push(true); console.log(`PASS  ${name}`); }
  catch (error) { results.push(false); console.log(`FAIL  ${name}\n      ${String(error.message).split("\n").join("\n      ")}`); }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const eq = (a, b, msg) => assert(JSON.stringify(a) === JSON.stringify(b), `${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);

// ---------------------------------------------------------------- helpers
const SETTINGS = { name: "The Kisan Store", siteUrl: "https://thekisanstore.in", country: "IN" };
const IMAGE = "assets/images/1000088404.jpg"; // exists in the repository
const base = over => ({
  name: "Test Valve", slug: "test-valve", category: "Plumbing", available: true,
  image: IMAGE, description: "A brass ball valve.", brand: "Tirupati", price: 450, ...over
});
const feed = (products, opts = {}) => buildOpenAiFeed(products, SETTINGS, { root: SRC, confirmedCountries: ["IN"], ...opts });
const entry = (f, slug) => f.products.find(p => p.slug === slug);
const row = (f, id) => f.rows.find(r => r.item_id === id);
const hasReason = (e, text) => e.reasons.some(r => r.includes(text));

/** Minimal RFC 4180 parser, to prove the CSV round-trips. */
function parseCsv(text) {
  const rows = []; let rowCells = []; let cell = ""; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { rowCells.push(cell); cell = ""; }
    else if (c === "\n") { rowCells.push(cell); rows.push(rowCells); rowCells = []; cell = ""; }
    else cell += c;
  }
  if (cell || rowCells.length) { rowCells.push(cell); rows.push(rowCells); }
  return rows;
}

// ---------------------------------------------------------------- part 1: adapter
console.log("Part 1: feed adapter and shared product rules");

test("1. Product without a price: kept out of the OpenAI feed only, with a reason; never ₹0", () => {
  for (const price of [undefined, null, "", 0, "0", -5, "abc", "  "]) {
    const p = base({ price });
    assert(confirmedPrice(p) === null, `price ${JSON.stringify(price)} was treated as a price`);
    const f = feed([p]);
    eq(f.rows.length, 0, `price ${JSON.stringify(price)} produced a row`);
    assert(hasReason(entry(f, "test-valve"), "no confirmed price"), "reason missing for " + JSON.stringify(price));
  }
});

test("2. Product with an actual price: exact amount and INR", () => {
  eq(row(feed([base({ price: 1250 })]), "test-valve").price, "1250.00 INR", "number price");
  eq(row(feed([base({ price: "99.5" })]), "test-valve").price, "99.50 INR", "string price");
  eq(row(feed([base({ price: 0.75 })]), "test-valve").price, "0.75 INR", "small price");
});

test("3. Product without a brand: excluded from the OpenAI feed with a reason; no brand invented", () => {
  for (const brand of [undefined, "", "   "]) {
    const f = feed([base({ brand })]);
    eq(f.rows.length, 0, "row exported without brand");
    assert(hasReason(entry(f, "test-valve"), "no brand"), "brand reason missing");
  }
});

test("4. Product with a brand: brand passed through unchanged", () => {
  eq(row(feed([base({ brand: "Astral" })]), "test-valve").brand, "Astral", "brand");
});

test("5. Product without an image (or with a missing file): excluded with a reason", () => {
  assert(hasReason(entry(feed([base({ image: "" })]), "test-valve"), "no product photo"), "no-photo reason");
  assert(hasReason(entry(feed([base({ image: "assets/images/does-not-exist.jpg" })]), "test-valve"), "not a public image file"), "missing-file reason");
});

test("6. Product with an image: absolute, encoded HTTPS URL", () => {
  eq(row(feed([base()]), "test-valve").image_url, "https://thekisanstore.in/assets/images/1000088404.jpg", "image URL");
  eq(productImageUrl(SETTINGS.siteUrl, "/assets/images/my photo,1.jpg"), "https://thekisanstore.in/assets/images/my%20photo%2C1.jpg", "encoding");
  eq(productImageUrl(SETTINGS.siteUrl, "https://cdn.example.com/a.jpg"), "https://cdn.example.com/a.jpg", "remote URL kept");
  eq(productImageUrl(SETTINGS.siteUrl, ""), "", "empty");
});

test("9. Unknown inventory: 'unknown', and the 'Show as Available' toggle is never read as stock", () => {
  eq(row(feed([base({ available: true })]), "test-valve").availability, "unknown", "available:true");
  eq(row(feed([base({ available: false })]), "test-valve").availability, "unknown", "available:false");
  eq(row(feed([base({ stock_status: "Unknown" })]), "test-valve").availability, "unknown", "Unknown");
  eq(row(feed([base({ stock_status: "On request" })]), "test-valve").availability, "unknown", "On request");
  const bad = base({ stock_status: "Lots" });
  assert(invalidStockStatus(bad) && stockStatus(bad) === null, "invalid stock status accepted");
  eq(row(feed([bad]), "test-valve").availability, "unknown", "invalid value");
});

test("10. Valid Stock Status: mapped to the OpenAI value", () => {
  eq(row(feed([base({ stock_status: "In stock" })]), "test-valve").availability, "in_stock", "In stock");
  eq(row(feed([base({ stock_status: "Out of stock", available: true })]), "test-valve").availability, "out_of_stock", "Out of stock");
  eq(row(feed([base({ stock_status: "Pre-order" })]), "test-valve").availability, "pre_order", "Pre-order");
});

test("11. Hindi and English descriptions: English in the feed, Hindi text survives UTF-8 CSV", () => {
  const p = base({ name_hi: "वाल्व", description: "Ball valve — **brass**, for पानी lines.", description_hi: "पीतल का बॉल वाल्व।" });
  const f = feed([p]);
  const r = row(f, "test-valve");
  eq(r.description, "Ball valve — brass, for पानी lines.", "plain-text English description");
  const csv = toCsv(f.rows);
  assert(!csv.startsWith("\uFEFF"), "CSV starts with a byte-order mark");
  const parsed = parseCsv(csv);
  eq(parsed[0], HEADERS, "header");
  eq(parsed[1][HEADERS.indexOf("description")], r.description, "round trip");
});

test("12. Special characters, quotes, commas and line breaks round-trip through the CSV", () => {
  const description = 'Size 1/2", 3/4" & 1"; fits "standard" taps, pipes, and <fittings>.\n\nSecond paragraph, 100% brass.';
  const f = feed([base({ name: 'Valve, "Heavy" 1/2"', description })]);
  const parsed = parseCsv(toCsv(f.rows));
  eq(parsed.length, 2, "row count");
  eq(parsed[1].length, HEADERS.length, "column count");
  eq(parsed[1][HEADERS.indexOf("title")], 'Valve, "Heavy" 1/2"', "title");
  eq(parsed[1][HEADERS.indexOf("description")], 'Size 1/2", 3/4" & 1"; fits "standard" taps, pipes, and .  Second paragraph, 100% brass.'.replace(/\s+/g, " "), "description");
  eq(JSON.parse(parsed[1][HEADERS.indexOf("target_countries")]), ["IN"], "JSON array cell");
});

test("Market gate: India is exported only when confirmed; the store country and currency are never changed", () => {
  const off = buildOpenAiFeed([base()], SETTINGS, { root: SRC, confirmedCountries: ["US"] });
  assert(!off.enabled && off.rows.length === 0, "rows exported for an unconfirmed market");
  eq(entry(off, "test-valve").status, "ready (market not enabled)", "status");
  eq([off.country, off.currency], ["IN", "INR"], "country/currency");
  const def = buildOpenAiFeed([base()], SETTINGS, { root: SRC });
  assert(def.enabled && def.rows.length === 1, "India is not enabled by default");
  const on = feed([base()]);
  eq([row(on, "test-valve").store_country, row(on, "test-valve").target_countries], ["IN", '["IN"]'], "geo fields");
});

test("Stable, unique item IDs (URL slug; adding a SKU later does not change it)", () => {
  eq(row(feed([base({ sku: "TK-001" })]), "test-valve").item_id, "test-valve", "SKU changed the ID");
  const f = feed([base(), base({ name: "Other" })]);
  eq(f.rows.length, 1, "duplicate exported");
  assert(hasReason(f.products[1], "already used"), "duplicate reason");
});

test("Deterministic output: same catalogue, identical feed", () => {
  const a = toCsv(feed([base(), base({ slug: "b", name: "B" })]).rows);
  const b = toCsv(feed([base(), base({ slug: "b", name: "B" })]).rows);
  eq(a, b, "outputs differ");
});

// ---------------------------------------------------------------- part 2: real build
console.log("\nPart 2: full build in throwaway copies (Pages CMS edits)");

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
const jsonld = html => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(m => JSON.parse(m[1]));
const productLd = (dir, slug) => jsonld(read(dir, `products/${slug}/index.html`)).find(x => x["@type"] === "Product");
const report = dir => json(dir, "feeds/chatgpt-products-report.json");
const reportEntry = (dir, slug) => report(dir).products.find(p => p.slug === slug);
const cmsProduct = over => ({
  name: "Test Tap", name_hi: "टेस्ट नल", category: "plumbing", brand: "tirupati", image: IMAGE, image_alt: "A tap",
  available: true, description: "Chrome-plated brass tap, 1/2\", with a ceramic disc.", description_hi: "क्रोम प्लेटेड पीतल का नल।",
  status: "Published", slug: "test-tap", ...over
});

const dir = copy();

test("13. Adding a product in Pages CMS: page, Product/Offer structured data, sitemap, products.json and feed report", () => {
  writeJson(dir, "content/products/test-tap.json", cmsProduct({ price: 1250, stock_status: "In stock", sku: "TAP-12" }));
  build(dir);
  const ld = productLd(dir, "test-tap");
  eq(ld.offers && [ld.offers.price, ld.offers.priceCurrency, ld.offers.availability], ["1250.00", "INR", "https://schema.org/InStock"], "Offer");
  eq(ld.brand, { "@type": "Brand", name: "Tirupati" }, "brand");
  eq([ld.sku, ld.url, ld.image], ["TAP-12", "https://thekisanstore.in/products/test-tap/", ["https://thekisanstore.in/assets/images/1000088404.jpg"]], "sku/url/image");
  assert(read(dir, "products/test-tap/index.html").includes('<link rel="canonical" href="https://thekisanstore.in/products/test-tap/">'), "canonical");
  assert(read(dir, "sitemap.xml").includes("<loc>https://thekisanstore.in/products/test-tap/</loc>"), "sitemap");
  eq(json(dir, "content/products.json").find(p => p.slug === "test-tap").stock_status, "In stock", "products.json stock_status");
  eq(reportEntry(dir, "test-tap").status, "exported", "feed status");
  const check = sh("node", ["tests/cms-config-check.mjs"], dir);
  assert(!/problem|FAIL/i.test(check.split("\n").filter(l => /test-tap/.test(l)).join("\n")), "CMS config check complains about the new product:\n" + check);
});

test("14a. Editing in Pages CMS: removing the price removes the Offer and adds the reason; no ₹0 anywhere", () => {
  writeJson(dir, "content/products/test-tap.json", cmsProduct({ price: 0, stock_status: "In stock" }));
  build(dir);
  const html = read(dir, "products/test-tap/index.html");
  const ld = productLd(dir, "test-tap");
  assert(!("offers" in ld), "Offer published without a real price");
  assert(!html.includes("₹0"), "₹0 shown on the page");
  assert(reportEntry(dir, "test-tap").reasons.some(r => r.includes("no confirmed price")), "feed reason");
});

test("14b. Editing in Pages CMS: adding a price later updates the page and the feed automatically", () => {
  writeJson(dir, "content/products/test-tap.json", cmsProduct({ price: 999 }));
  build(dir);
  const ld = productLd(dir, "test-tap");
  eq(ld.offers.price, "999.00", "Offer price");
  assert(!("availability" in ld.offers), "availability guessed from 'Show as Available'");
  eq(reportEntry(dir, "test-tap").status, "exported", "feed status");
});

test("7/8. Visible (Published) vs hidden (Draft): drafts get no page, sitemap, search, llms.txt or feed entry", () => {
  writeJson(dir, "content/products/test-draft.json", cmsProduct({ name: "Secret Draft", slug: "test-draft", status: "Draft", price: 10 }));
  build(dir);
  assert(!fs.existsSync(path.join(dir, "products/test-draft")), "draft page generated");
  for (const f of ["sitemap.xml", "llms.txt", "content/products.json", "content/products-index.json", "feeds/chatgpt-products-report.json", "feeds/chatgpt-products.csv"]) {
    assert(!read(dir, f).includes("test-draft") && !read(dir, f).includes("Secret Draft"), `draft exposed in ${f}`);
  }
  assert(read(dir, "sitemap.xml").includes("/products/test-tap/"), "published product missing from sitemap");
});

test("Product without a brand or price: valid Product structured data with no Offer and no brand", () => {
  const ld = productLd(dir, "valve");
  eq(Object.keys(ld).sort(), ["@context", "@id", "@type", "category", "description", "image", "inLanguage", "isPartOf", "name", "url"], "keys");
  assert(/^https:\/\//.test(ld.image[0]), "image not absolute HTTPS");
});

test("A second build with unchanged content changes nothing (no commit noise, no loop)", () => {
  const hash = () => sh("sh", ["-c", "find products feeds content/products.json content/products-index.json content/product-pages sitemap.xml llms.txt robots.txt content/reports -type f -print0 | sort -z | xargs -0 sha256sum"], dir);
  const before = hash();
  build(dir);
  eq(crypto.createHash("sha256").update(hash()).digest("hex"), crypto.createHash("sha256").update(before).digest("hex"), "generated files changed");
});

test("15. Deleting a product in Pages CMS: removed from products.json, sitemap, search and feed; page reported as stale", () => {
  fs.unlinkSync(path.join(dir, "content/products/test-tap.json"));
  build(dir);
  for (const f of ["sitemap.xml", "content/products.json", "content/products-index.json", "feeds/chatgpt-products-report.json", "llms.txt"]) {
    assert(!read(dir, f).includes("test-tap"), `deleted product still in ${f}`);
  }
  const health = json(dir, "content/reports/health.json");
  assert(JSON.stringify(health.stale_pages || []).includes("test-tap"), "stale page not reported: " + JSON.stringify(health.stale_pages));
});

const passed = results.filter(Boolean).length;
console.log(`\n${passed} passed, ${results.length - passed} failed`);
fs.rmSync(TMP, { recursive: true, force: true });
process.exitCode = passed === results.length ? 0 : 1;

// One-time migration of the product catalogue to Pages CMS collections.
//
//   node scripts/migrate/catalogue.mjs --forward   content/products.json -> content/products/, categories/, brands/
//   node scripts/migrate/catalogue.mjs --reverse   content/products/ (+ categories, brands) -> content/products.json
//   node scripts/migrate/catalogue.mjs --check     forward + reverse in a temporary folder; compare with the original
//
// Forward never deletes or changes content/products.json, images or logos. It refuses
// to run if content/products/ already exists (use --force to overwrite the collection
// folders only, never anything else).
//
// Seed data comes only from the repository:
//   - categories: the 7 English and 7 Hindi values of the old "Category" dropdowns in .pages.yml
//   - brands: content/brands.json (logo carousel) and the brand text of each product
//   - decision (owner, Phase 3): the "Astral Pipes" logo and the product brand "Astral"
//     are one brand, named "Astral"
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { readJsonFile, productSlug, slugify } from "../lib/content.mjs";

const ROOT = process.cwd();
const CATEGORY_SEED = [
  ["Hardware", "हार्डवेयर"], ["Sanitary", "सैनिटरी"], ["Plumbing", "प्लंबिंग"], ["Electrical", "इलेक्ट्रिकल"],
  ["Paint", "पेंट"], ["Tools", "औज़ार"], ["Other", "अन्य"]
];
const BRAND_RENAMES = { "Astral Pipes": "Astral" }; // owner decision, Phase 3

const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
};

export function forward(root = ROOT, { force = false } = {}) {
  const at = p => path.join(root, p);
  if (fs.existsSync(at("content/products")) && !force) {
    throw new Error("content/products/ already exists. The migration has already run (use --force to rewrite the collection folders).");
  }
  const products = readJsonFile(at("content/products.json"), { emptyValue: [] });
  const logos = fs.existsSync(at("content/brands.json")) ? readJsonFile(at("content/brands.json"), { emptyValue: [] }) : [];

  // Categories
  const categoryByName = new Map();
  for (const [name, nameHi] of CATEGORY_SEED) {
    const slug = slugify(name);
    categoryByName.set(name, slug);
    write(at(`content/categories/${slug}.json`), { name, name_hi: nameHi, slug });
  }
  for (const p of products) {
    const name = String(p.category || "").trim();
    if (!name) continue;
    if (!categoryByName.has(name)) throw new Error(`Product "${p.name}" has category "${name}", which is not one of the existing categories. Stopping.`);
    const expectedHi = CATEGORY_SEED.find(([n]) => n === name)[1];
    if (p.category_hi && p.category_hi !== expectedHi) throw new Error(`Product "${p.name}" has Hindi category "${p.category_hi}" but "${name}" is "${expectedHi}" elsewhere. Stopping.`);
  }

  // Brands: logo brands first, then brand text used by products.
  const brandBySlug = new Map();
  for (const logo of logos) {
    const name = BRAND_RENAMES[logo.name] || logo.name;
    const slug = slugify(name);
    brandBySlug.set(slug, { name, slug, logo: `assets/brands/${logo.image}`, show_in_carousel: true });
  }
  for (const p of products) {
    const name = String(p.brand || "").trim();
    if (!name) continue;
    const slug = slugify(name);
    if (!brandBySlug.has(slug)) brandBySlug.set(slug, { name, slug, show_in_carousel: false });
  }
  for (const brand of brandBySlug.values()) write(at(`content/brands/${brand.slug}.json`), brand);

  // Products: one file each, slug frozen, category/brand by slug, everything else verbatim.
  const seen = new Set();
  products.forEach((p, i) => {
    const slug = productSlug(p);
    if (!slug || seen.has(slug)) throw new Error(`Product "${p.name}" has an empty or duplicate slug "${slug}". Stopping.`);
    seen.add(slug);
    const entry = {
      name: p.name,
      category: p.category ? categoryByName.get(String(p.category).trim()) : undefined,
      brand: p.brand && String(p.brand).trim() ? slugify(String(p.brand).trim()) : undefined,
      ...Object.fromEntries(Object.entries(p).filter(([k]) => !["name", "category", "category_hi", "brand", "slug"].includes(k))),
      slug,
      sort_order: i + 1,
      status: "Published"
    };
    for (const k of Object.keys(entry)) if (entry[k] === undefined) delete entry[k];
    write(at(`content/products/${slug}.json`), entry);
  });
  return { products: products.length, categories: CATEGORY_SEED.length, brands: brandBySlug.size };
}

export function reverse(root = ROOT) {
  execFileSync(process.execPath, [path.join(ROOT, "scripts/build-products-json.mjs")], { cwd: root, stdio: "pipe" });
}

/** Differences between two products.json arrays, ignoring the documented normalisations. */
export function compareProducts(original, regenerated) {
  const diffs = [];
  if (original.length !== regenerated.length) diffs.push(`product count ${original.length} -> ${regenerated.length}`);
  original.forEach((o, i) => {
    const r = regenerated[i] || {};
    if (r.name !== o.name) diffs.push(`#${i + 1}: order or name differs ("${o.name}" -> "${r.name}")`);
    for (const [key, value] of Object.entries(o)) {
      let expected = value;
      if (key === "brand" && typeof value === "string") expected = BRAND_RENAMES[value.trim()] || value.trim(); // documented: trimmed brand text
      if (key === "slug" && !String(value || "").trim()) continue;
      if (JSON.stringify(r[key]) !== JSON.stringify(expected)) diffs.push(`"${o.name}".${key}: ${JSON.stringify(value)} -> ${JSON.stringify(r[key])}`);
    }
    if (r.slug !== productSlug(o)) diffs.push(`"${o.name}".slug: URL would change from ${productSlug(o)} to ${r.slug}`);
  });
  return diffs;
}

export function check(root = ROOT) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-catalogue-check-"));
  try {
    for (const p of ["content/products.json", "content/brands.json"]) {
      if (fs.existsSync(path.join(root, p))) { fs.mkdirSync(path.join(tmp, "content"), { recursive: true }); fs.copyFileSync(path.join(root, p), path.join(tmp, p)); }
    }
    const original = readJsonFile(path.join(tmp, "content/products.json"), { emptyValue: [] });
    const summary = forward(tmp);
    reverse(tmp);
    const regenerated = readJsonFile(path.join(tmp, "content/products.json"), { emptyValue: [] });
    return { summary, diffs: compareProducts(original, regenerated), regenerated };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const mode = process.argv[2];
  try {
    if (mode === "--forward") {
      const pre = check();
      if (pre.diffs.length) throw new Error("Round-trip check failed, nothing migrated:\n  " + pre.diffs.join("\n  "));
      const s = forward(ROOT, { force: process.argv.includes("--force") });
      console.log(`Migrated ${s.products} products, ${s.categories} categories, ${s.brands} brands. content/products.json was not changed.`);
    } else if (mode === "--reverse") {
      reverse(ROOT);
      console.log("Rebuilt content/products.json from the collection.");
    } else if (mode === "--check") {
      const { summary, diffs } = check();
      console.log(`Round trip of ${summary.products} products: ${diffs.length ? diffs.length + " difference(s)" : "identical (apart from documented normalisations)"}`);
      for (const d of diffs) console.log("  " + d);
      process.exitCode = diffs.length ? 1 : 0;
    } else {
      console.log("Usage: node scripts/migrate/catalogue.mjs --check | --forward [--force] | --reverse");
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

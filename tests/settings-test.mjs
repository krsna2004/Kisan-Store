// Tests for content/settings/business.json and content/settings/seo.json.
//
// 1. Provenance: every seeded value existed, word for word, in the repository at
//    the Phase 0 baseline (nothing invented).
// 2. Propagation: in a throwaway copy, change every business detail, rebuild,
//    and check that the old values are gone from every page and script and the
//    new ones appear where expected.
// 3. Invalid settings stop the build with a clear message and change nothing.
// 4. A second build changes nothing (idempotent).
//
// Usage: node tests/settings-test.mjs [--baseline 3c95858]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const BASELINE = args.includes("--baseline") ? args[args.indexOf("--baseline") + 1] : "3c95858";
const SRC = process.cwd();
const results = [];
const check = (name, fn) => {
  try { fn(); results.push(true); console.log(`PASS  ${name}`); }
  catch (error) { results.push(false); console.log(`FAIL  ${name}\n      ${String(error.message).split("\n").join("\n      ")}`); }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const sh = (cmd, argv, cwd, env = {}) => execFileSync(cmd, argv, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } });

function leaves(obj, prefix = "") {
  if (Array.isArray(obj)) return obj.flatMap((v, i) => leaves(v, `${prefix}[${i}]`));
  if (obj && typeof obj === "object") return Object.entries(obj).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
  return [[prefix, obj]];
}

// ------------------------------------------------------------------ 1. provenance
check(`Every seeded settings value exists verbatim in the baseline repository (${BASELINE})`, () => {
  const baselineFiles = sh("git", ["ls-tree", "-r", "--name-only", BASELINE], SRC).split("\n")
    .filter(f => /\.(html|js|mjs|json)$/.test(f) && !f.startsWith("tests/"));
  const corpus = baselineFiles.map(f => sh("git", ["show", `${BASELINE}:${f}`], SRC)).join("\n")
    .replace(/&amp;/g, "&").replace(/\\u0026/g, "&");
  const missing = [];
  for (const file of ["content/settings/business.json", "content/settings/seo.json"]) {
    // The file as it was first added: later edits by the owner are not compared.
    const added = sh("git", ["log", "--diff-filter=A", "--format=%H", "--", file], SRC).trim().split("\n").pop();
    for (const [key, value] of leaves(JSON.parse(sh("git", ["show", `${added}:${file}`], SRC)))) {
      if (value === "" || value === null) continue;
      if (!corpus.includes(String(value))) missing.push(`${file}: ${key} = ${JSON.stringify(value)}`);
    }
  }
  assert(!missing.length, "values not found in the baseline:\n" + missing.join("\n"));
});

// ------------------------------------------------------------------ helpers for 2-4
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-settings-test-"));
function freshCopy() {
  const dir = path.join(TMP, `copy-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  fs.mkdirSync(dir);
  sh("sh", ["-c", `git ls-files -co --exclude-standard -z | xargs -0 -I{} cp --parents "{}" "${dir}/"`], SRC);
  return dir;
}
function siteFiles(dir) {
  const out = [];
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if ([".git", "tests", "docs", "scripts", "content", "assets", ".github"].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(html|js)$/.test(e.name)) out.push(p);
    }
  };
  walk(dir);
  return out;
}
const grepFiles = (files, needle) => files.filter(f => fs.readFileSync(f, "utf8").includes(needle));
const rel = (dir, files) => files.map(f => path.relative(dir, f));

// ------------------------------------------------------------------ 2. propagation
check("Changing Business Information updates every page, generated page, script and structured data", () => {
  const dir = freshCopy();
  const file = path.join(dir, "content/settings/business.json");
  const b = JSON.parse(fs.readFileSync(file, "utf8"));
  Object.assign(b, {
    name: "Test Store Name",
    phone: "+919876543210",
    whatsapp: "919876543211",
    email: "test-store@example.org",
    map_url: "https://maps.app.goo.gl/TestMapLink123",
    social: { instagram: "https://www.instagram.com/test.store/", youtube: "https://www.youtube.com/@teststore" }
  });
  b.address.street = "Test Road 7";
  b.address.street_hi = "टेस्ट रोड 7";
  Object.assign(b.opening_hours, {
    opens: "08:00", closes: "18:00",
    short_en: "Open daily · 8 AM–6 PM", short_hi: "हर दिन खुला · सुबह 8 से शाम 6 बजे",
    long_en: "Every day, 8:00 AM–6:00 PM", long_hi: "हर दिन, सुबह 8 बजे से शाम 6 बजे तक",
    time_en: "8:00 AM–6:00 PM", time_hi: "सुबह 8 बजे से शाम 6 बजे तक"
  });
  fs.writeFileSync(file, JSON.stringify(b, null, 2) + "\n");
  // Every product now has its own SEO title; clear Valve's in this copy so the
  // automatic "Product Name | Store Name" title is still tested.
  const valveFile = path.join(dir, "content/products/valve.json");
  const valve = JSON.parse(fs.readFileSync(valveFile, "utf8"));
  delete valve.seo_title;
  fs.writeFileSync(valveFile, JSON.stringify(valve, null, 2) + "\n");
  sh("node", ["scripts/build.mjs"], dir);
  const files = siteFiles(dir);

  // Old values must be gone from every page and script.
  const gone = {
    "old phone digits 9667540112": "9667540112",
    "old email": "thekisanstore.in@gmail.com",
    "old map link": "wCw8dX34yxGYktPF6",
    "old Instagram link": "instagram.com/thekisanstore.in",
    "old YouTube link": "youtube.com/@thekisanstore\"",
    "old street in managed places": ">RJ SH 44, Kumher–Nadbai Road<",
    "old short hours": "Open daily · 7 AM–7 PM",
    "old full hours": "Every day, 7:00 AM–7:00 PM",
    "old site name in og:site_name": 'og:site_name" content="The Kisan Store"'
  };
  const leftovers = Object.entries(gone).map(([label, needle]) => [label, rel(dir, grepFiles(files, needle))]).filter(([, f]) => f.length);
  assert(!leftovers.length, "old values still present:\n" + leftovers.map(([l, f]) => `${l}: ${f.join(", ")}`).join("\n"));

  // New values must appear where expected.
  const read = f => fs.readFileSync(path.join(dir, f), "utf8");
  const expectIn = (f, needle) => assert(read(f).includes(needle), `${f} does not contain ${needle}`);
  for (const page of ["index.html", "contact.html", "blog.html", "products/valve/index.html", "astawan/mustard-sowing-delay-astawan-farmers/index.html"]) {
    expectIn(page, "+91 98765 43210");                 // header drawer and footer
    expectIn(page, 'href="tel:+919876543210"');
    expectIn(page, "Open daily · 8 AM–6 PM");
    expectIn(page, "Test Road 7");
    expectIn(page, "© <span id=\"year\">");
  }
  expectIn("contact.html", ">test-store@example.org<");
  expectIn("contact.html", "https://maps.app.goo.gl/TestMapLink123");
  expectIn("contact.html", "Every day, 8:00 AM–6:00 PM");
  expectIn("index.html", '"telephone": "+919876543210"');
  expectIn("index.html", '"opens": "08:00"');
  expectIn("index.html", '"name": "Test Store Name"');
  expectIn("index.html", 'href="https://wa.me/919876543211?text=Namaste');   // WhatsApp message kept
  expectIn("products.html", "https://wa.me/919876543211?text=");
  expectIn("products/valve/index.html", "https://wa.me/919876543211?text=");
  expectIn("products/valve/index.html", "<title>Valve | Test Store Name</title>");
  // Product pages have no Offer (and so no seller) unless a price is entered (Phase 3).
  expectIn("products/valve/index.html", '<meta property="og:site_name" content="Test Store Name">');
  expectIn("astawan/mustard-sowing-delay-astawan-farmers/index.html", '"publisher":{"@type":"Organization","@id":"https://thekisanstore.in/#store","name":"Test Store Name"');
  expectIn("products-catalog.js", 'const WHATSAPP_NUMBER = "919876543211"');
  expectIn("trade-partners.js", 'const WHATSAPP_NUMBER = "919876543211"');
  expectIn("home.js", '"https://wa.me/919876543211"');
  expectIn("contact.js", "+91 98765 43210");
  expectIn("customer-popup.js", "+91 98765 43210");

  // A second build with the same settings changes nothing.
  const snapshot = files.map(f => fs.readFileSync(f, "utf8")).join("\0");
  sh("node", ["scripts/build.mjs"], dir);
  assert(snapshot === siteFiles(dir).map(f => fs.readFileSync(f, "utf8")).join("\0"), "second build changed files");
});

check("A changed PIN code is updated in managed places and reported where it is written in page text", () => {
  const dir = freshCopy();
  const file = path.join(dir, "content/settings/business.json");
  const b = JSON.parse(fs.readFileSync(file, "utf8"));
  b.address.postal_code = "321999";
  fs.writeFileSync(file, JSON.stringify(b, null, 2) + "\n");
  // A PIN written into a CMS text (here the homepage location text) cannot be updated automatically.
  const homeFile = path.join(dir, "content/settings/homepage.json");
  const home = JSON.parse(fs.readFileSync(homeFile, "utf8"));
  home.location.text += " Astawan, Rajasthan 321201.";
  fs.writeFileSync(homeFile, JSON.stringify(home, null, 2) + "\n");
  sh("node", ["scripts/build.mjs"], dir);
  const footer = fs.readFileSync(path.join(dir, "contact.html"), "utf8").match(/<footer[\s\S]*<\/footer>/)[0];
  assert(footer.includes("Rajasthan 321999") && !footer.includes("321201"), "footer PIN not updated");
  const report = sh("node", ["scripts/validate-content.mjs"], dir);
  assert(/WARNING: Homepage settings \(Pages CMS\) contains the PIN code "321201"[^\n]*Update it in Pages CMS\./.test(report), "PIN written in the homepage text not reported:\n" + report);
  assert(/WARNING: index\.html contains the PIN code "321201"/.test(report), "PIN on the built homepage not reported:\n" + report);
});

// ------------------------------------------------------------------ 3. invalid settings
check("Invalid settings stop the build with a clear message and change no page", () => {
  const dir = freshCopy();
  const file = path.join(dir, "content/settings/business.json");
  const b = JSON.parse(fs.readFileSync(file, "utf8"));
  b.phone = "96675 40112";
  b.opening_hours.opens = "7am";
  fs.writeFileSync(file, JSON.stringify(b, null, 2) + "\n");
  const before = siteFiles(dir).map(f => fs.readFileSync(f, "utf8")).join("\0");
  let out = "", code = 0;
  try { sh("node", ["scripts/build.mjs"], dir); } catch (error) { code = error.status; out = (error.stdout || "") + (error.stderr || ""); }
  assert(code !== 0, "build should fail");
  assert(/Phone number "96675 40112" must look like \+919667540112/.test(out), "phone message missing:\n" + out);
  assert(/"opens" time "7am" must be in 24-hour form/.test(out), "hours message missing:\n" + out);
  assert(before === siteFiles(dir).map(f => fs.readFileSync(f, "utf8")).join("\0"), "pages changed despite invalid settings");
});

fs.rmSync(TMP, { recursive: true, force: true });
const failed = results.filter(x => !x).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

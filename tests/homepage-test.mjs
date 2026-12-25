// Tests for the Pages CMS "Homepage" and "Page Titles & Descriptions" entries
// (Phase 6). Every scenario runs the real build in a throwaway copy and checks the
// generated pages; the last one also checks home.js in a browser.
//
// Usage: node tests/homepage-test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadPlaywright } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";

const SRC = process.cwd();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-homepage-test-"));
const BEFORE = "aa05110"; // last commit before the homepage migration
const results = [];
const test = async (name, fn) => {
  try { await fn(); results.push(true); console.log(`PASS  ${name}`); }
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
const editHome = (dir, fn) => { const h = json(dir, "content/settings/homepage.json"); fn(h); writeJson(dir, "content/settings/homepage.json", h); };
const build = dir => sh("node", ["scripts/build.mjs"], dir);
const buildFails = dir => {
  try { build(dir); } catch (error) { return { code: error.status, out: (error.stdout || "") + (error.stderr || "") }; }
  return { code: 0, out: "" };
};
const between = (html, name) => (html.match(new RegExp(`<!-- kisan:${name} -->([\\s\\S]*?)<!-- /kisan:${name} -->`)) || [])[1];
const dateFrom = days => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
await test("Migration on the pre-migration pages: text, links and head tags unchanged; reproduces the committed settings", async () => {
  const wt = path.join(TMP, "before");
  sh("git", ["worktree", "add", "--detach", "-f", wt, BEFORE], SRC);
  // The migration as it ran (f4b15c6): today's script also knows pages added later.
  const then = path.join(TMP, "migration");
  sh("git", ["worktree", "add", "--detach", "-f", then, "f4b15c6"], SRC);
  try {
    const { check: migrationCheck, forward } = await import(path.join(then, "scripts/migrate/homepage.mjs"));
    const diffs = migrationCheck(wt);
    assert(!diffs.length, diffs.join("\n"));
    forward(wt);
    for (const f of ["content/settings/homepage.json", "content/settings/pages.json"]) {
      const committed = sh("git", ["show", `f4b15c6:${f}`], SRC);
      assert(read(wt, f) === committed, `${f}: migration output differs from the committed file`);
    }
  } finally {
    for (const dir of [wt, then]) sh("git", ["worktree", "remove", "--force", dir], SRC);
  }
});

await test("Changing homepage texts (English and Hindi) changes the built homepage; empty Hindi shows English", () => {
  const dir = copy();
  editHome(dir, h => {
    h.hero.heading = "Test Heading & More"; h.hero.heading_hi = "परीक्षण शीर्षक";
    h.cta.button = "Ask Us"; h.cta.button_hi = "";
    h.hero.button_link = "contact.html";
    h.hero.photo_alt = "Test photo description";
  });
  build(dir);
  const html = read(dir, "index.html");
  assert(html.includes('<h1 data-kisan-home="hero.heading" data-en="Test Heading &amp; More" data-hi="परीक्षण शीर्षक">Test Heading &amp; More</h1>'), "hero heading not applied");
  // The arrow is a sprite icon beside the CMS text (docs/design.md › Icons), so a language switch cannot remove it.
  assert(/<span data-kisan-home="cta.button" data-en="Ask Us"\s*data-hi="Ask Us">Ask Us<\/span><svg class="icon icon-arrow" aria-hidden="true" focusable="false"><use href="\/assets\/icons\/sprite.svg#i-arrow-right"><\/use><\/svg>/.test(html), "button label / arrow / Hindi fallback wrong");
  assert(/<a class="button button-primary" data-kisan-home-href="hero.button_link" href="contact.html"/.test(html), "hero button link not applied");
  assert(html.includes('alt="Test photo description"'), "photo description not applied");
});

await test("Homepage SEO and share fields set <title>, description, Open Graph and X/Twitter tags", () => {
  const dir = copy();
  editHome(dir, h => {
    h.seo.title = "Test Title"; h.seo.description = "Test description of the store.";
    h.seo.share_title = ""; h.seo.share_description = "Share text";
    h.seo.share_image = "assets/images/share-partners.jpg"; h.seo.share_image_alt = "Test alt";
  });
  build(dir);
  const html = read(dir, "index.html");
  for (const tag of ["<title>Test Title</title>", '<meta name="description" content="Test description of the store.">',
    '<meta property="og:title" content="Test Title">', '<meta property="og:description" content="Share text">',
    '<meta name="twitter:title" content="Test Title">', '<meta name="twitter:description" content="Share text">',
    '<meta property="og:image" content="https://thekisanstore.in/assets/images/share-partners.jpg">',
    '<meta name="twitter:image" content="https://thekisanstore.in/assets/images/share-partners.jpg">',
    '<meta property="og:image:alt" content="Test alt">']) assert(html.includes(tag), "missing: " + tag);
  assert(html.includes('<link rel="canonical" href="https://thekisanstore.in/">'), "canonical changed");
});

await test("Page Titles & Descriptions change each page's head (and the /products/ and /blog/ copies)", () => {
  const dir = copy();
  const pages = json(dir, "content/settings/pages.json");
  pages.gallery.title = "Gallery | The Kisan Store"; pages.gallery.share_title = "";
  pages.products.description = "Test products description.";
  pages.blog.share_title = "Guides to share";
  writeJson(dir, "content/settings/pages.json", pages);
  build(dir);
  const media = read(dir, "media.html");
  assert(media.includes("<title>Gallery | The Kisan Store</title>") && media.includes('<meta property="og:title" content="Gallery | The Kisan Store">'), "gallery title not applied");
  for (const f of ["products.html", "products/index.html"]) assert(read(dir, f).includes('<meta name="description" content="Test products description.">'), `${f}: description not applied`);
  for (const f of ["blog.html", "blog/index.html"]) assert(read(dir, f).includes('<meta property="og:title" content="Guides to share">'), `${f}: share title not applied`);
});

// Carousel settings used below: a category outside the default first carousel
// (Plumbing) and a featured product from another category (Fasteners, Hardware).
// The expected names come from the catalogue, so editing products keeps the test valid.
const catalogue = json(SRC, "content/products.json").filter(p => p.available);
const plumbingNames = catalogue.filter(p => p.category === "Plumbing").map(p => p.name);
const otherHardware = catalogue.find(p => p.category === "Hardware" && p.slug !== "fasteners");

await test("Carousel categories and featured products change the pre-rendered carousels; featured first", () => {
  assert(plumbingNames.length && otherHardware, "fixture: needs available Plumbing products and a second Hardware product");
  const dir = copy();
  editHome(dir, h => {
    h.products.carousel_1_categories = ["plumbing"];
    h.products.carousel_1_featured = ["fasteners"];
  });
  build(dir);
  const html = read(dir, "index.html");
  assert(/id="hardware-carousel"[^>]*data-categories='\[&quot;Plumbing&quot;\]' data-featured='\[&quot;fasteners&quot;\]'/.test(html), "data attributes not written");
  const names = [...between(html, "home-carousel-1").matchAll(/<h4>(?:<a [^>]*>)?([^<]*)(?:<\/a>)?<\/h4>/g)].map(m => m[1]);
  assert(names[0] === "Fasteners" && plumbingNames.every(n => names.includes(n)) && !names.includes(otherHardware.name), "carousel 1 products: " + names.join(", "));
});

await test("With no featured items the carousels are automatic, as before (categories and newest 8 guides)", () => {
  const html = read(SRC, "index.html");
  const c1 = [...between(html, "home-carousel-1").matchAll(/<h4>(?:<a [^>]*>)?([^<]*)(?:<\/a>)?<\/h4>/g)].map(m => m[1]);
  const c2 = [...between(html, "home-carousel-2").matchAll(/<h4>(?:<a [^>]*>)?([^<]*)(?:<\/a>)?<\/h4>/g)].map(m => m[1]);
  const products = json(SRC, "content/products.json").filter(p => p.available);
  const want1 = products.filter(p => /hardware|tools?|paint/i.test(p.category)).map(p => p.name);
  const want2 = products.filter(p => /plumb|sanitary/i.test(p.category)).map(p => p.name);
  assert(JSON.stringify(c1) === JSON.stringify(want1), `carousel 1 ${c1} expected ${want1}`);
  assert(JSON.stringify(c2) === JSON.stringify(want2), `carousel 2 ${c2} expected ${want2}`);
  const guides = [...between(html, "home-guides").matchAll(/href="(\/blog\/[^"]+)"/g)].map(m => m[1]);
  const newest = json(SRC, "content/blog-index.json").slice(0, 8).map(p => p.url);
  assert(JSON.stringify(guides) === JSON.stringify(newest), `guides ${guides} expected ${newest}`);
});

await test("A featured guide is shown first; the rest stay newest first", () => {
  const dir = copy();
  editHome(dir, h => { h.guides.featured = ["choose-right-plumbing-path"]; });
  build(dir);
  const guides = [...between(read(dir, "index.html"), "home-guides").matchAll(/href="(\/blog\/[^"]+)"/g)].map(m => m[1]);
  assert(guides[0] === "/blog/choose-right-plumbing-path/" && guides.length === Math.min(8, json(dir, "content/blog-index.json").length) && new Set(guides).size === guides.length, "guides: " + guides.join(", "));
});

await test("A deleted featured product or an empty required English text stops the build and changes nothing", () => {
  for (const [fn, message] of [
    [h => { h.products.carousel_2_featured = ["no-such-product"]; }, /features the product "no-such-product", which no longer exists/],
    [h => { h.hero.heading = "  "; }, /Main heading \(H1\): the English text is empty/],
    [h => { h.hero.button_link = "https://example.com/"; }, /main button link "https:\/\/example.com\/" is not one of the site pages/]
  ]) {
    const dir = copy();
    const before = read(dir, "index.html");
    editHome(dir, fn);
    const { code, out } = buildFails(dir);
    assert(code !== 0 && message.test(out), `build did not stop with ${message}:\n${out.slice(0, 500)}`);
    assert(read(dir, "index.html") === before, "index.html changed");
  }
});

await test("Announcement banner: only when switched on and a featured update has not expired", () => {
  const dir = copy();
  const update = { title: "Test Holiday", slug: "test-holiday", message: "Closed on Sunday.", date: dateFrom(0), featured: true, status: "Published", expiry_date: dateFrom(3), title_hi: "छुट्टी", message_hi: "रविवार को बंद।" };
  writeJson(dir, "content/updates/test-holiday.json", update);
  build(dir);
  assert(!read(dir, "index.html").includes("home-announcement\""), "banner shown while switched off");
  editHome(dir, h => { h.announcement.show = true; });
  build(dir);
  const banner = between(read(dir, "index.html"), "home-announcement");
  assert(banner.includes(`data-expiry="${dateFrom(3)}"`) && banner.includes('data-en="Test Holiday: Closed on Sunday."') && banner.includes('data-hi="छुट्टी: रविवार को बंद।"'), "banner wrong: " + banner);
  writeJson(dir, "content/updates/test-holiday.json", { ...update, expiry_date: dateFrom(-1) });
  const out = build(dir);
  assert(between(read(dir, "index.html"), "home-announcement") === "", "expired update still shown");
  assert(/Announcement Banner is switched on, but no published Store Update/.test(sh("node", ["scripts/validate-content.mjs"], dir)), "no warning for an empty banner");
  editHome(dir, h => { h.announcement.text = "Own text"; h.announcement.text_hi = ""; });
  writeJson(dir, "content/updates/test-holiday.json", { ...update, featured: true });
  build(dir);
  const own = between(read(dir, "index.html"), "home-announcement");
  assert(own.includes('data-en="Own text" data-hi="Own text"'), "own banner text not used: " + own);
});

await test("In the browser: carousels follow the settings after JavaScript runs; an expired banner is hidden; arrows survive a language switch", async () => {
  const dir = copy();
  editHome(dir, h => {
    h.products.carousel_1_categories = ["plumbing"]; h.products.carousel_1_featured = ["fasteners"];
    h.announcement.show = true;
  });
  writeJson(dir, "content/updates/test-holiday.json", { title: "Test Holiday", slug: "test-holiday", message: "Closed.", date: dateFrom(0), featured: true, status: "Published", expiry_date: dateFrom(2) });
  build(dir);
  // Simulate a visitor after the expiry date, before the next daily rebuild.
  const page = read(dir, "index.html").replace(`data-expiry="${dateFrom(2)}"`, `data-expiry="${dateFrom(-1)}"`);
  fs.writeFileSync(path.join(dir, "index.html"), page);
  const server = await startServer({ root: dir });
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
    await ctx.addInitScript(() => { try { sessionStorage.setItem("kisan-store-enquiry-popup-seen", "1"); } catch (_) {} });
    const p = await ctx.newPage();
    await p.goto(server.origin + "/", { waitUntil: "networkidle" });
    assert(await p.$eval("#home-announcement", e => e.hidden), "expired banner visible");
    const names = await p.$$eval("#hardware-carousel h4", n => n.map(x => x.textContent));
    assert(names[0] === "Fasteners" && names.includes(plumbingNames[0]), "carousel after JavaScript: " + names.join(", "));
    await p.click("#langBtn");
    await p.waitForTimeout(200);
    // Arrows and WhatsApp marks are icons beside the CMS texts (or, in the index rows, inside a round arrow span).
    const arrows = await p.$$eval('[data-kisan-home] + span[aria-hidden="true"], [data-kisan-home] + svg.icon, svg.icon + [data-kisan-home]', n => n.filter(e => e.getClientRects().length).length);
    assert(arrows >= 10, `only ${arrows} arrows visible in Hindi`);
    const featured = JSON.parse(read(dir, "content/products.json")).find(x => x.slug === "fasteners");
    const hiName = await p.$eval("#hardware-carousel h4", e => e.textContent);
    assert(hiName === (featured.name_hi || featured.name), `Hindi carousel shows "${hiName}"`);
  } finally {
    await browser.close();
    server.close();
  }
});

fs.rmSync(TMP, { recursive: true, force: true });
const failed = results.filter(x => !x).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

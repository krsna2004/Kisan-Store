// Bugs found in the December 2026 check stay fixed. Every scenario runs the real
// pages in a browser; other websites are blocked or simulated, never contacted.
//
// Usage: node tests/regressions-test.mjs [--only <part of a test name>]
import fs from "node:fs";
import { loadPlaywright } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";
import { storeToday } from "../scripts/lib/content.mjs";

const { chromium } = loadPlaywright();
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : "";
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const server = await startServer({ root: process.cwd() });
const browser = await chromium.launch();
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** Opens a page. routes: { "url part": handler }; language: "en" | "hi". */
async function open(path, { routes = {}, popup = false, time, phone = false } = {}) {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 } });
  if (!popup) await context.addInitScript(() => sessionStorage.setItem("kisan-store-enquiry-popup-seen", "1"));
  await context.route("**/*", route => {
    const url = route.request().url();
    const key = Object.keys(routes).find(part => url.includes(part));
    if (key) return routes[key](route);
    return url.startsWith(server.origin) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
  if (time) await page.clock.setFixedTime(time);
  await page.goto(server.origin + path, { waitUntil: "load" });
  return page;
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const setLanguage = (page, lang) => page.evaluate(async l => { if (document.documentElement.lang !== l) document.getElementById("langBtn").click(); }, lang);

test("Expiry dates follow the date at the store (India), not UTC", async () => {
  assert(storeToday(Date.UTC(2026, 11, 22, 18, 29)) === "2026-12-22", "one minute before midnight in India");
  assert(storeToday(Date.UTC(2026, 11, 22, 18, 30)) === "2026-12-23", "midnight in India");
  const update = expiry_date => ({ title: `Until ${expiry_date}`, message: "m", date: "2026-12-01", status: "Published", expiry_date });
  const page = await open("/updates.html", {
    time: new Date("2026-12-22T20:00:00Z"), // 01:30 on 23 December at the store
    routes: { "updates-index.json": r => r.fulfill({ json: [update("2026-12-22"), update("2026-12-23")] }) }
  });
  await page.waitForSelector(".latest-update-card");
  const text = await page.innerText("main");
  assert(text.includes("Until 2026-12-23") && !text.includes("Until 2026-12-22"), "expired update still shown: " + text.slice(0, 300));
});

test("Switching language while a list is loading never shows an empty result", async () => {
  for (const [path, index, area, wrong] of [
    ["/products.html", "products-index.json", "#cms-products-grid", /ऑनलाइन सूची में|कोई उत्पाद/],
    ["/blog.html", "blog-index.json", "#blogList", /कोई लेख/],
    ["/updates.html", "updates-index.json", "#latestUpdate", /कोई नया अपडेट/]
  ]) {
    let release;
    const held = new Promise(resolve => { release = resolve; });
    const page = await open(path, { routes: { [index]: async r => { await held; await r.abort(); } } });
    await setLanguage(page, "hi");
    await wait(100);
    assert(!wrong.test(await page.innerText(area) + (await page.locator("main [role=status], main [aria-live]").allInnerTexts()).join(" ")), `${path}: says "nothing found" while loading`);
    release();
    await wait(300);
    await setLanguage(page, "en"); await setLanguage(page, "hi");
    assert(!wrong.test(await page.innerText(area) + (await page.locator("main [role=status], main [aria-live]").allInnerTexts()).join(" ")), `${path}: says "nothing found" after a failed load`);
    if (path !== "/updates.html") assert(await page.locator(`${area} article, #featuredBlog article`).count() > 0, `${path}: the cards that came with the page were removed`);
    assert(!page.errors.length, page.errors.join());
    await page.context().close();
  }
});

test("Reviews: the newest filter wins, also while an older request is still running", async () => {
  const page = await open("/reviews.html", { routes: { "/rest/v1/reviews": async r => {
    const url = new URL(r.request().url());
    const rating = (url.searchParams.get("rating") || "").replace("eq.", "");
    if (!rating) await wait(700); // the unfiltered list answers last
    await r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: url.searchParams.get("select") === "rating" ? [{ rating: 5 }] : [{ customer_name: rating ? `Only ${rating}` : "Everyone", rating: Number(rating) || 5, review_text: "Sample review text.", created_at: "2026-12-01T00:00:00Z" }] });
  } } });
  await page.click("#reviews-filter-trigger");
  await page.click('.custom-filter-option[data-value="4"]');
  await wait(1200);
  const names = await page.locator("#reviews-page-grid .review-card-name").allInnerTexts();
  assert(names.join() === "Only 4", "shown: " + names.join());
  assert(await page.getAttribute("#reviews-page-grid", "aria-busy") === "false", "still marked as loading");
  await page.focus("#reviews-filter-trigger");
  await page.keyboard.press("Enter");
  assert(await page.isVisible("#reviews-filter-menu"), "Enter does not open the filter");
  await page.focus("#reviews-filter-trigger");
  await page.keyboard.press("Enter");
  assert(!(await page.isVisible("#reviews-filter-menu")), "Enter does not close the filter");
});

test("Astawan: Escape moves the focus only when the topic list was open", async () => {
  const page = await open("/astawan/");
  await page.focus("#astawanSearch");
  await page.keyboard.press("Escape");
  assert(await page.evaluate(() => document.activeElement.id) === "astawanSearch", "Escape took the focus away from the search box");
  await page.click("#astawanCategoryTrigger");
  await page.keyboard.press("Escape");
  assert(await page.evaluate(() => document.activeElement.id) === "astawanCategoryTrigger", "focus not returned to the topic button");
});

test("The enquiry pop-up waits while a visitor is writing a review", async () => {
  const page = await open("/reviews.html", { popup: true });
  await page.fill("#customer-review-form [name=customer_name]", "Test");
  await wait(11000);
  assert(!(await page.isVisible("#ks-customer-dialog")), "pop-up interrupted the review");
  await page.fill("#customer-review-form [name=customer_name]", "");
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForSelector("#ks-customer-dialog", { state: "visible", timeout: 6000 });
});

test("Photo viewer: named dialog in both languages, keyboard stays inside, focus returns", async () => {
  const page = await open("/media.html?album=store-images");
  await page.waitForSelector("#mediaGallery [data-gallery-image-index]");
  await setLanguage(page, "hi");
  await page.click("#mediaGallery [data-gallery-image-index]");
  const viewer = page.locator("#mediaLightbox");
  assert(await viewer.getAttribute("role") === "dialog" && await viewer.getAttribute("aria-modal") === "true", "not a dialog");
  assert(await viewer.getAttribute("aria-label") === "फोटो पूरी स्क्रीन पर", "no Hindi name");
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press(i % 2 ? "Shift+Tab" : "Tab");
    assert(await page.evaluate(() => document.getElementById("mediaLightbox").contains(document.activeElement)), "keyboard left the viewer");
  }
  await page.keyboard.press("Escape");
  await page.waitForSelector("#mediaLightbox", { state: "hidden" });
  assert(await page.evaluate(() => document.activeElement.matches("[data-gallery-image-index]")), "focus not returned to the photo");
});

test("Homepage in Hindi: guide titles, categories, WhatsApp message and counts are Hindi", async () => {
  const guide = JSON.parse(fs.readFileSync("content/blog-index.json", "utf8")).find(p => p.title_hi && p.category_hi);
  const page = await open("/");
  await setLanguage(page, "hi");
  await wait(400);
  const guides = await page.innerText("#blog-carousel");
  assert(guides.includes(guide.title_hi.slice(0, 40)) && guides.includes(guide.category_hi), "guides are not in Hindi: " + guides.slice(0, 200));
  assert(/^\d+ उत्पाद/.test(await page.textContent("#plumbing-carousel-status")), "product count missing");
  const href = await page.getAttribute("#hardware-carousel .inline-link", "href");
  assert(decodeURIComponent(href).includes("नमस्ते"), "WhatsApp message is not Hindi");
});

test("Card texts end at a word", async () => {
  const page = await open("/");
  await wait(300);
  const full = JSON.parse(fs.readFileSync("content/products.json", "utf8")).map(p => p.description).join(" ").replace(/\*\*/g, "").replace(/\s+/g, " ");
  for (const text of await page.locator(".product-preview-card h4 + p").allTextContents()) {
    if (text.length < 200) continue;
    assert(text.endsWith("…"), "cut without …: " + text.slice(-40));
    const last = text.slice(-30, -1);
    assert(!full.includes(last) || /^[\s.,;:–-]/.test(full.slice(full.indexOf(last) + last.length)), "cut inside a word: " + last);
  }
});

test("Search ignores unsafe addresses in the data", async () => {
  const bad = ["javascript:alert(1)", "//evil.example/x", "/\\evil.example", "data:text/html,x"];
  const page = await open("/", { routes: { "blog-index.json": r => r.fulfill({ json: bad.map((url, i) => ({ title: `Zebraword ${i}`, slug: `s-${i}`, status: "Published", url, image: "//evil.example/i.png" })) }) } });
  await page.keyboard.press("Control+k");
  if (!(await page.locator("html.ks-search-open").count())) await page.locator("[aria-label*='earch']").first().click();
  await page.keyboard.type("zebraword");
  await wait(900);
  const links = await page.$$eval("a[href]", a => a.filter(x => /zebraword/i.test(x.textContent)).map(x => x.getAttribute("href")));
  assert(links.length > 0, "no results to check");
  assert(links.every(h => /^\/blog\/s-\d\/$/.test(h)), "unsafe address used: " + links.join(" "));
  assert(!(await page.content()).includes('"//evil.example'), "image from another website");
});

test("A missing address shows the store's own page, not indexed, in both languages", async () => {
  const page = await open("/no/such/page", { phone: true });
  assert(await page.locator("h1").innerText() === "This page is not here", "wrong page");
  assert(await page.getAttribute("meta[name=robots]", "content") === "noindex", "may be indexed");
  assert(await page.locator("header.site-header").count() === 1 && await page.locator("footer.site-footer").count() === 1, "header or footer missing");
  await setLanguage(page, "hi");
  assert(await page.locator("h1").innerText() === "यह पेज यहाँ नहीं है", "no Hindi");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "scrolls sideways");
});

test("Review admin refuses to run inside a frame and only talks to its own services", async () => {
  const page = await open("/privacy.html");
  await page.evaluate(() => { const f = document.createElement("iframe"); f.src = "/admin-reviews.html"; f.name = "f"; document.body.append(f); });
  await wait(700);
  assert(!(await page.frame({ name: "f" }).content()).includes("login-form"), "admin page shown in a frame");
  const csp = fs.readFileSync("admin-reviews.html", "utf8").match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert(csp.includes("default-src 'none'") && !csp.includes("unsafe"), "policy too open");
  assert(csp.includes(fs.readFileSync("supabase-config.js", "utf8").match(/https:\/\/[\w.-]+/)[0]), "policy does not match supabase-config.js");
});

test("Uploads and publishing: no SVG uploads; internal files are not published", async () => {
  const cms = fs.readFileSync(".pages.yml", "utf8");
  const media = cms.slice(cms.indexOf("media:"), cms.search(/^(content|actions):/m));
  assert(!/svg|categories:/.test(media), "a media folder accepts SVG files");
  const exclude = fs.readFileSync("_config.yml", "utf8");
  for (const folder of ["docs", "tests", "scripts"]) assert(new RegExp(`^  - ${folder}$`, "m").test(exclude), `${folder} is published`);
  assert(!/^  - (content|assets|feeds)$/m.test(exclude), "a folder the website needs is excluded");
});

let failed = 0;
// Scenarios are independent: four at a time.
const queue = tests.filter(([name]) => name.toLowerCase().includes(only.toLowerCase()));
const total = queue.length;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (queue.length) {
    const [name, fn] = queue.shift();
    try { await fn(); console.log(`PASS  ${name}`); }
    catch (error) { failed++; console.log(`FAIL  ${name}\n      ${String(error.message).split("\n").slice(0, 5).join("\n      ")}`); }
  }
}));
await browser.close();
server.close();
console.log(`\n${total - failed} passed, ${failed} failed`);
process.exitCode = failed || !total ? 1 : 0;

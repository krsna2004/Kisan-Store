// Smoke tests for existing website behaviour. Run before and after every phase.
//
// Runs against a local copy of the repository (served like GitHub Pages) with all
// third-party requests blocked, so results depend only on repository content.
// Third-party features (Supabase reviews, Turnstile, Google Apps Script forms,
// YouTube, maps) are therefore NOT exercised here.
//
// Usage: node tests/smoke.mjs [--viewport mobile|desktop|both] [--out file.json]
import fs from "node:fs";
import path from "node:path";
import { loadPlaywright } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";
import { publishedArticles } from "../scripts/lib/articles.mjs";
import { hindiStatus } from "../scripts/lib/article-page.mjs";

const { chromium } = loadPlaywright();
const args = process.argv.slice(2);
const viewportArg = args.includes("--viewport") ? args[args.indexOf("--viewport") + 1] : "both";
const OUT = args.includes("--out") ? args[args.indexOf("--out") + 1] : "tests/baseline/smoke-results.json";

const VIEWPORTS = {
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
  desktop: { viewport: { width: 1280, height: 900 } }
};
const PHONE = "tel:+919667540112";
const WHATSAPP = "https://wa.me/919667540112";

const products = JSON.parse(fs.readFileSync("content/products.json", "utf8"));
const blogIndex = JSON.parse(fs.readFileSync("content/blog-index.json", "utf8"));
const astawanIndex = JSON.parse(fs.readFileSync("content/astawan-index.json", "utf8"));
const PAGES = ["/", "/products.html", "/products/", "/trade-partners.html", "/blog.html", "/schemes/", "/astawan/",
  "/media.html", "/updates.html", "/contact.html", "/reviews.html", "/privacy.html",
  "/products/boring-pipes/", "/astawan/" + astawanIndex[0]?.slug + "/",
  "/blog/", "/blog/" + blogIndex[0]?.slug + "/"];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const tests = [];
const test = (name, fn, only, options = {}) => tests.push({ name, fn, only, ...options });
const POPUP_KEY = "kisan-store-enquiry-popup-seen"; // customer-popup.js SESSION_KEY

// ---------------------------------------------------------------- tests
test("Every page loads with HTTP 200 and no uncaught JavaScript errors", async ({ open }) => {
  const failures = [];
  for (const p of PAGES) {
    const { page, response, errors } = await open(p);
    if (!response || response.status() !== 200) failures.push(`${p}: HTTP ${response?.status()}`);
    if (errors.length) failures.push(`${p}: ${errors.join(" | ")}`);
    await page.close();
  }
  assert(!failures.length, failures.join("\n"));
});

test("Every page has exactly one visible <h1> (hidden language copies excluded)", async ({ open }) => {
  const failures = [];
  for (const p of PAGES) {
    const { page } = await open(p);
    const visible = await page.$$eval("h1", list => list.filter(h => h.offsetParent !== null || h.getClientRects().length).length);
    if (visible !== 1) failures.push(`${p}: ${visible} visible h1`);
    await page.close();
  }
  assert(!failures.length, failures.join("\n"));
});

test("Mobile navigation drawer opens, shows Explore links and closes", async ({ open }) => {
  const { page } = await open("/");
  await page.click("#menuBtn");
  assert(await page.getAttribute("#menuBtn", "aria-expanded") === "true", "menu button not expanded");
  assert(await page.isVisible("#site-nav"), "navigation drawer not visible");
  await page.click(".nav-submenu-toggle");
  assert(await page.isVisible('#nav-explore-menu a[href="/astawan/"]'), "Explore submenu link not visible");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  const expanded = await page.getAttribute("#menuBtn", "aria-expanded");
  if (expanded === "true") await page.click("#menuBtn");
  assert(await page.getAttribute("#menuBtn", "aria-expanded") === "false", "drawer did not close");
  await page.close();
}, "mobile");

test("Language toggle switches to Hindi, translates text and persists across pages", async ({ open }) => {
  const { page } = await open("/");
  await page.click("#langBtn");
  assert(await page.evaluate(() => document.documentElement.lang) === "hi", "html lang not 'hi'");
  const navText = await page.textContent('.nav-link[data-hi="उत्पाद"]');
  assert(navText.trim() === "उत्पाद", `nav not translated: ${navText}`);
  await page.goto(page.url().replace(/\/$/, "") + "/contact.html");
  await page.waitForLoadState("networkidle");
  assert(await page.evaluate(() => document.documentElement.lang) === "hi", "language not persisted to next page");
  await page.click("#langBtn");
  assert(await page.evaluate(() => document.documentElement.lang) === "en", "could not switch back to English");
  await page.close();
});

test("Site search finds products, guides and typos, and opens results from the keyboard", async ({ open, viewport }) => {
  const { page } = await open("/");
  // Opens from the header button on every screen size; Ctrl+K and "/" open it too.
  await page.click(".ks-trigger");
  await page.waitForSelector("#ksSearchOverlay:not([hidden])", { timeout: 3000 });
  const input = "#ksInput", results = "#ksResults";
  await page.fill(input, "boring");
  await page.waitForSelector(`${results} a.ks-result[href*="/products/boring-pipes/"]`, { timeout: 5000 });
  await page.fill(input, "CPVC");
  await page.waitForSelector(`${results} a.ks-result[href="/blog/upvc-vs-cpvc-vs-pvc-pipes/"]`, { timeout: 5000 });
  await page.fill(input, "borng pipe");   // typo
  await page.waitForSelector(`${results} a.ks-result[href*="/products/boring-pipes/"]`, { timeout: 5000 });
  await page.fill(input, "zzqxw");
  await page.waitForSelector(`${results} .ks-empty a[href^="${WHATSAPP}?text="]`, { timeout: 5000 });
  await page.keyboard.press("Escape");    // clears
  assert(await page.inputValue(input) === "", "Escape did not clear the query");
  await page.keyboard.press("Escape");    // closes
  await page.waitForSelector("#ksSearchOverlay", { state: "hidden", timeout: 3000 });
  if (viewport === "desktop") {
    await page.keyboard.press("Control+k");
    await page.waitForSelector("#ksSearchOverlay:not([hidden])", { timeout: 3000 });
  } else {
    await page.click(".ks-trigger");
  }
  await page.keyboard.type("water tank");
  await page.waitForSelector(`${results} [role="option"][aria-selected="true"]`, { timeout: 5000 });
  await Promise.all([page.waitForURL(/\/products\/water-tank\/$/, { timeout: 5000 }), page.keyboard.press("Enter")]);
  await page.close();
});

test("Catalogue opens filtered from /products.html?q=", async ({ open }) => {
  const { page } = await open("/products.html?q=boring");
  await page.waitForSelector("#cms-products-grid a[href*='/products/boring-pipes/']");
  assert(await page.inputValue("#product-search") === "boring", "search box not prefilled");
  const shown = await page.$$eval("#cms-products-grid a[href*='/products/']", a => new Set(a.map(x => x.pathname)).size);
  assert(shown === 1, `expected 1 product for "boring", saw ${shown}`);
  await page.close();
});

test("Catalogue lists every product and the category filter narrows results", async ({ open }) => {
  const { page } = await open("/products.html");
  await page.waitForSelector("#cms-products-grid a[href*='/products/']");
  const all = await page.$$eval("#cms-products-grid a[href*='/products/']", a => new Set(a.map(x => x.getAttribute("href"))).size);
  assert(all === Math.min(products.length, 12), `expected ${Math.min(products.length, 12)} products on page 1, saw ${all}`);
  await page.click("#product-category-trigger");
  await page.click('#product-category-menu [data-category="Plumbing"]');
  await page.waitForTimeout(300);
  const filtered = await page.$$eval("#cms-products-grid a[href*='/products/']", a => new Set(a.map(x => x.getAttribute("href"))).size);
  const expected = products.filter(p => p.category === "Plumbing").length;
  assert(filtered === expected, `Plumbing filter: expected ${expected}, saw ${filtered}`);
  await page.close();
});

test("Every product page renders name, image, WhatsApp enquiry and Hindi switch", async ({ open }) => {
  const failures = [];
  for (const product of products) {
    const slug = product.slug || String(product.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const { page, response } = await open(`/products/${slug}/`);
    try {
      assert(response.status() === 200, `HTTP ${response.status()}`);
      // The site remembers the language chosen on the previous product page; start in English.
      await page.click('.product-language-button[data-language="en"]');
      // One <h1> per page (since Phase 3); older pages had one inside each language copy.
      const h1Count = await page.$$eval("h1", list => list.length);
      const h1Selector = h1Count === 1 ? "h1" : '[data-copy="en"] h1';
      const h1 = (await page.textContent(h1Selector)).trim();
      assert(h1 === product.name.trim(), `h1 "${h1}" != "${product.name}"`);
      if (product.image) assert(await page.$(`img.product-image[src="/${product.image}"]`), "product image missing");
      const wa = await page.getAttribute('[data-copy="en"] a[href^="https://wa.me/"]', "href");
      assert(wa.startsWith(WHATSAPP + "?text="), `WhatsApp link wrong: ${wa}`);
      await page.click('.product-language-button[data-language="hi"]');
      assert(await page.isVisible('[data-copy="hi"]'), "Hindi copy not shown");
      if (h1Count === 1 && product.name_hi) {
        const h1Hi = (await page.textContent("h1")).trim();
        assert(h1Hi === product.name_hi.trim(), `Hindi h1 "${h1Hi}" != "${product.name_hi}"`);
      }
      assert(await page.evaluate(() => document.documentElement.lang) === "hi", "site language not synced");
    } catch (error) {
      failures.push(`${slug}: ${error.message}`);
    }
    await page.close();
  }
  assert(!failures.length, failures.join("\n"));
});

test("Phone and WhatsApp links use the store number on every page", async ({ open }) => {
  const failures = [];
  for (const p of PAGES) {
    const { page } = await open(p);
    const hrefs = await page.$$eval("a[href^='tel:'], a[href^='https://wa.me/']", a => a.map(x => x.getAttribute("href")));
    const bad = hrefs.filter(h => !(h === PHONE || h.startsWith(WHATSAPP)));
    if (!hrefs.length) failures.push(`${p}: no phone/WhatsApp link`);
    if (bad.length) failures.push(`${p}: unexpected ${bad.join(", ")}`);
    await page.close();
  }
  assert(!failures.length, failures.join("\n"));
});

test("Blog list links every published article to its /blog/<slug>/ page, which renders it", async ({ open }) => {
  for (const listPage of ["/blog.html", "/blog/"]) {
    const { page } = await open(listPage);
    await page.waitForSelector("#blogList a[href^='/blog/']");
    const listed = await page.$$eval("#featuredBlog a, #blogList a", a => [...new Set(a.map(x => new URL(x.href).pathname))]);
    await page.close();
    const missing = blogIndex.map(p => `/blog/${p.slug}/`).filter(u => !listed.includes(u));
    assert(!missing.length, `${listPage}: not listed: ${missing.join(", ")}`);
    assert(!listed.some(u => u.includes("blog-post.html")), `${listPage}: still links to blog-post.html`);
  }
  for (const post of blogIndex) {
    const { page: article, response } = await open(`/blog/${post.slug}/`);
    assert(response.status() === 200, `/blog/${post.slug}/: HTTP ${response.status()}`);
    const h1 = (await article.textContent('h1 [data-language-content="en"], h1:not(:has(span))')).trim();
    assert(h1 === post.title.trim(), `${post.slug}: h1 "${h1}" expected "${post.title.trim()}"`);
    const blocks = await article.$$eval(".post-content p, .post-content h2, .post-content li", n => n.length);
    assert(blocks > 0, `${post.slug}: empty article body`);
    const canonical = await article.getAttribute('link[rel="canonical"]', "href");
    assert(canonical === `https://thekisanstore.in/blog/${post.slug}/`, `${post.slug}: canonical ${canonical}`);
    await article.close();
  }
});

test("Old blog-post.html?slug= links forward to the new page (hash kept); unknown slugs say not found", async ({ open }) => {
  for (const post of blogIndex) {
    const { page } = await open(`/blog-post.html?slug=${post.slug}#top`);
    await page.waitForURL(u => new URL(u).pathname === `/blog/${post.slug}/`, { timeout: 5000 });
    assert(new URL(page.url()).hash === "#top", `${post.slug}: hash lost (${page.url()})`);
    await page.close();
  }
  const { page } = await open("/blog-post.html?slug=no-such-article");
  assert(new URL(page.url()).pathname === "/blog-post.html", "unknown slug should stay on blog-post.html");
  assert((await page.textContent("#postTitle")).trim() === "Article not found", "unknown slug: no not-found message");
  assert(await page.getAttribute('meta[name="robots"]', "content") === "noindex, follow", "unknown slug: page not marked noindex");
  const links = await page.$$eval("main a[href^='/blog/']", a => a.length);
  assert(links >= blogIndex.length, "unknown slug: list of guides missing");
  await page.close();
});

test("Blog article pages switch language (title, text or Hindi note) and keep the choice on the next article", async ({ open }) => {
  const posts = publishedArticles("blog").articles;
  const visible = async (page, sel) => page.$$eval(sel, n => n.some(e => e.getClientRects().length > 0));
  let first = true;
  for (const post of posts) {
    const { page } = await open(`/blog/${post.slug}/`);
    if (first) {
      assert(await page.evaluate(() => document.documentElement.lang) === "en", `${post.slug}: did not start in English`);
      await page.click("#langBtn");
      await page.waitForTimeout(150);
      first = false;
    }
    assert(await page.evaluate(() => document.documentElement.lang) === "hi", `${post.slug}: Hindi choice not kept`);
    if (String(post.title_hi || "").trim() && post.title_hi.trim() !== post.title.trim()) {
      assert(await visible(page, 'h1 [data-language-content="hi"]') && !(await visible(page, 'h1 [data-language-content="en"]')), `${post.slug}: Hindi title not shown`);
    }
    const status = hindiStatus(post);
    if (status === "missing") {
      assert(await visible(page, ".article-language-note"), `${post.slug}: Hindi-only note not shown`);
      assert(await visible(page, ".post-content p, .post-content li"), `${post.slug}: English text hidden in Hindi mode`);
    } else {
      assert(await visible(page, '.post-content [data-language-content="hi"]'), `${post.slug}: Hindi text not shown`);
      assert(!(await visible(page, '.post-content [data-language-content="en"]')), `${post.slug}: English text still shown in Hindi mode`);
      if (status === "partial") assert(await visible(page, ".article-language-note"), `${post.slug}: partial-Hindi note not shown`);
    }
    await page.close();
  }
  const { page } = await open(`/blog/${posts[0].slug}/`);
  await page.click("#langBtn");
  await page.waitForTimeout(150);
  assert(await page.evaluate(() => document.documentElement.lang) === "en", "could not switch back to English");
  assert(await visible(page, '.post-content [data-language-content="en"], .post-content > p'), "English text not shown after switching back");
  await page.close();
});

test("Astawan hub lists articles and article page toggles language", async ({ open }) => {
  const { page } = await open("/astawan/");
  for (const post of astawanIndex) {
    await page.waitForSelector(`a[href*="/astawan/${post.slug}/"]`, { timeout: 5000 });
  }
  await page.close();
  const post = astawanIndex[0];
  const { page: article } = await open(`/astawan/${post.slug}/`);
  assert(await article.isVisible('h1 [data-language-content="en"]'), "English title not visible");
  await article.click("#langBtn");
  await article.waitForTimeout(150);
  assert(await article.isVisible('h1 [data-language-content="hi"]'), "Hindi title not visible after toggle");
  const bodyVisible = sel => article.$$eval(sel, n => n.some(e => e.getClientRects().length > 0));
  assert(await bodyVisible('.astawan-post-content [data-language-content="hi"]'), "Hindi article text not visible after toggle");
  assert(!(await bodyVisible('.astawan-post-content [data-language-content="en"]')), "English article text still visible in Hindi mode");
  assert(await article.isVisible('.astawan-post-meta time [data-language-content="hi"], .astawan-post-meta time'), "date not shown in Hindi mode");
  await article.close();
});

test("Homepage product and guide carousels are populated", async ({ open }) => {
  const { page, response } = await open("/");
  // Without JavaScript: the initial HTML already links to the guides and lists the products.
  const raw = await response.text();
  for (const post of blogIndex.slice(0, 8)) assert(raw.includes(`href="/blog/${post.slug}/"`), `initial HTML has no link to /blog/${post.slug}/`);
  assert((raw.match(/class="product-preview-card"/g) || []).length > 0, "initial HTML has no product cards");
  await page.waitForSelector("#hardware-carousel a, #hardware-carousel article", { timeout: 5000 });
  await page.waitForSelector("#plumbing-carousel a, #plumbing-carousel article", { timeout: 5000 });
  await page.waitForSelector("#blog-carousel a", { timeout: 5000 });
  const guideLinks = await page.$$eval("#blog-carousel a", a => a.map(x => new URL(x.href).pathname));
  assert(guideLinks.every(u => /^\/blog\/[a-z0-9-]+\/$/.test(u)), `guide carousel links: ${guideLinks.join(", ")}`);
  const brandLogos = await page.$$eval("#brand-track img", imgs => imgs.length);
  assert(brandLogos > 0, "brand carousel empty");
  await page.close();
});

test("Gallery and updates pages render their CMS content", async ({ open }) => {
  const media = JSON.parse(fs.readFileSync("content/media-index.json", "utf8"));
  const { page } = await open("/media.html");
  if (media.length) {
    // The page opens on the folders; a folder shows its photos.
    await page.waitForSelector("#galleryAlbums [data-album]", { timeout: 5000 });
    await page.click("#galleryAlbums [data-album]");
    await page.waitForSelector("#mediaGallery img", { timeout: 5000 });
  }
  await page.close();
  const { page: updates } = await open("/updates.html");
  await updates.waitForLoadState("networkidle");
  await updates.close();
});

test("First-visit enquiry pop-up opens on the homepage and can be closed", async ({ open }) => {
  const { page } = await open("/");
  await page.waitForSelector("#ks-customer-dialog", { state: "visible", timeout: 15000 });
  await page.click(".ks-popup-close");
  await page.waitForSelector("#ks-customer-dialog", { state: "hidden", timeout: 3000 });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(10000);
  assert(!(await page.isVisible("#ks-customer-dialog")), "pop-up reappeared in the same session");
  await page.close();
}, undefined, { showPopup: true });

// ---------------------------------------------------------------- runner
const server = await startServer({ root: process.cwd() });
const browser = await chromium.launch();
const viewports = viewportArg === "both" ? ["mobile", "desktop"] : [viewportArg];
const results = [];

for (const viewport of viewports) {
  for (const t of tests) {
    if (t.only && t.only !== viewport) continue;
    // Fresh context per test: no shared language choice, pop-up flags or cache.
    const context = await browser.newContext(VIEWPORTS[viewport]);
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
    // The 9-second first-visit pop-up is tested on its own; other tests behave
    // like a visitor who has already dismissed it this session.
    if (!t.showPopup) await context.addInitScript(key => { try { sessionStorage.setItem(key, "1"); } catch (_) {} }, POPUP_KEY);
    const open = async p => {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(String(e.message).split("\n")[0]));
      const response = await page.goto(server.origin + p, { waitUntil: "networkidle", timeout: 20000 });
      return { page, response, errors };
    };
    const started = Date.now();
    try {
      await t.fn({ open, viewport });
      results.push({ viewport, name: t.name, status: "pass", ms: Date.now() - started });
    } catch (error) {
      results.push({ viewport, name: t.name, status: "fail", ms: Date.now() - started, error: String(error.message || error).split("\n").slice(0, 6).join("\n") });
    }
    await context.close();
  }
}
await browser.close();
server.close();

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2) + "\n");
for (const r of results) {
  console.log(`${r.status === "pass" ? "PASS" : "FAIL"}  [${r.viewport}] ${r.name}${r.error ? "\n      " + r.error.replace(/\n/g, "\n      ") : ""}`);
}
const failed = results.filter(r => r.status === "fail").length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

// Liquid Glass (style.css section 20, script.js, liquid-glass.js): who gets it,
// what it falls back to, and that text on the glass stays readable while the
// page moves behind it.
//
// Usage: node tests/liquid-glass-test.mjs
import sharp from "sharp";
import { loadPlaywright } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";

let passed = 0, failed = 0;
const assert = (ok, message) => { if (!ok) throw new Error(message); };
async function test(name, fn) {
  try { await fn(); passed++; console.log(`PASS  ${name}`); }
  catch (error) { failed++; console.log(`FAIL  ${name}\n      ${String(error.message).split("\n").slice(0, 30).join("\n      ")}`); }
}

const { chromium } = loadPlaywright();
const server = await startServer();
const browser = await chromium.launch();
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const COMPUTER = { viewport: { width: 1280, height: 800 } };
const device = (memory, cores = 8) => `for (const [k, v] of [["deviceMemory", ${memory}], ["hardwareConcurrency", ${cores}]]) Object.defineProperty(navigator, k, { value: v });`;
// Busy test machines draw slowly: a steady clock keeps the speed check out of the other tests.
const STEADY = `{ let t = 0; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = f => raf(() => f(t += 16)); }`;

async function visit(path, options, init, fn) {
  const context = await browser.newContext(options);
  await context.route(url => !url.href.startsWith(server.origin), route => route.abort());
  await context.addInitScript(`sessionStorage.setItem("kisan-store-enquiry-popup-seen", "1"); ${init}`);
  const page = await context.newPage();
  const files = [];
  page.on("request", request => files.push(request.url()));
  if (options.transparency) await (await context.newCDPSession(page)).send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  await page.goto(server.origin + path, { waitUntil: "load" });
  await page.waitForTimeout(700);
  try { return await fn(page, files); } finally { await context.close(); }
}
const bar = page => page.evaluate(() => {
  const style = getComputedStyle(document.querySelector(".site-header"), "::before");
  return { liquid: document.documentElement.classList.contains("liquid"), filter: style.backdropFilter, background: style.backgroundColor, lenses: document.querySelectorAll('filter[id^="liquid-"]').length };
});
const scrollTo = async (page, y) => { await page.evaluate(top => window.scrollTo({ top, behavior: "instant" }), y); await page.waitForTimeout(450); };

await test("A fast phone gets the glass with the bent edge", () => visit("/", PHONE, device(8) + STEADY, async page => {
  const now = await bar(page);
  assert(now.liquid && /blur/.test(now.filter) && /url/.test(now.filter) && now.lenses >= 6, JSON.stringify(now));
}));

await test("A simple phone, data saver and \"reduce transparency\" get solid white, without the extra file", async () => {
  const saver = `Object.defineProperty(navigator, "connection", { value: { saveData: true } });`;
  for (const [options, init] of [[PHONE, device(2)], [PHONE, device(8) + saver], [{ ...PHONE, transparency: true }, device(8)]]) {
    const { transparency, ...rest } = options;
    await visit("/", Object.assign(rest, transparency ? { transparency } : {}), init, async (page, files) => {
      const now = await bar(page);
      assert(!now.liquid && now.filter === "none" && now.background === "rgb(255, 255, 255)", JSON.stringify(now));
      assert(!files.some(file => file.includes("liquid-glass.js")), "liquid-glass.js was downloaded");
    });
  }
});

await test("Safari and Firefox get the glass without the bending they cannot draw", () =>
  visit("/", { ...PHONE, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" }, STEADY, async page => {
    const now = await bar(page);
    assert(now.liquid && /blur/.test(now.filter) && !/url/.test(now.filter) && !now.lenses, JSON.stringify(now));
  }));

await test("If scrolling stutters, the bending goes first, then the glass, and it stays off", () =>
  visit("/", PHONE, device(8) + `window.requestAnimationFrame = f => { window.slow = (window.slow || 0) + 50; return setTimeout(() => f(window.slow), 4); };`, async page => {
    const scroll = () => page.evaluate(async () => { for (let i = 0; i < 40; i++) { window.scrollBy({ top: 5, behavior: "instant" }); await new Promise(r => setTimeout(r, 15)); } });
    await scroll();
    await page.waitForFunction(() => sessionStorage.getItem("kisan-glass"), null, { timeout: 5000 });
    for (let i = 0; i < 5 && (await bar(page)).liquid; i++) { await scroll(); await page.waitForTimeout(150); }
    assert(!(await bar(page)).liquid, "the glass is still on");
    assert(await page.evaluate(() => sessionStorage.getItem("kisan-glass")) === "off", "not remembered");
  }));

await test("The open phone menu is solid and fills the screen", () => visit("/", PHONE, device(8) + STEADY, async page => {
  await page.click("#menuBtn");
  await page.waitForTimeout(500);
  const now = await bar(page);
  assert(now.filter === "none" && now.background === "rgb(255, 255, 255)", JSON.stringify(now));
  const color = await page.evaluate(() => getComputedStyle(document.querySelector("#menuBtn")).color);
  assert(color === "rgb(29, 29, 31)", `menu button ${color}`);
}));

/* Contrast: text hidden, the background behind each letter box measured in a
   picture of the page. The middle value of the darkest (or brightest) tenth is
   compared, so one stray pixel does not decide. */
const linear = value => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const grey = l => 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
const luminance = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
async function contrast(page, selector) {
  const texts = await page.evaluate(selector => {
    const found = [];
    for (const root of document.querySelectorAll(selector)) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode, element = node.parentElement;
        // Red buttons and the logo mark have their own solid ground.
        if (!node.data.trim() || element.closest(".button, .brand-mark, .nav-submenu, kbd")) continue;
        const range = document.createRange(); range.selectNodeContents(node);
        const box = range.getBoundingClientRect();
        if (box.width < 3 || box.top < 0 || box.bottom > innerHeight || getComputedStyle(element).visibility !== "visible") continue;
        if (!root.matches(".site-header") && box.top < 76) continue; // hidden behind the bar
        found.push({ text: node.data.trim().slice(0, 30), color: getComputedStyle(element).color.match(/[\d.]+/g).map(Number), box: { left: Math.floor(box.left), top: Math.floor(box.top), width: Math.ceil(box.width), height: Math.ceil(box.height) } });
      }
    }
    return found;
  }, selector);
  await page.evaluate(selector => { const style = document.createElement("style"); style.id = "hide-text"; style.textContent = selector.split(",").map(s => `${s} *:not(svg):not(use), ${s}`).join(",") + "{color:transparent!important;text-shadow:none!important;transition:none!important}"; document.head.append(style); }, selector);
  const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  await page.evaluate(() => document.getElementById("hide-text").remove());
  return texts.map(({ text, color, box }) => {
    const values = [];
    for (let y = box.top; y < Math.min(info.height, box.top + box.height); y++) for (let x = Math.max(0, box.left); x < Math.min(info.width, box.left + box.width); x++) {
      const i = (y * info.width + x) * 3; values.push(luminance(data[i], data[i + 1], data[i + 2]));
    }
    values.sort((a, b) => a - b);
    const own = luminance(...color.slice(0, 3)), light = own > 0.4;
    const ground = values[Math.floor(values.length * (light ? 0.95 : 0.05))];
    const alpha = color[3] === undefined ? 1 : color[3], behind = grey(ground);
    // See-through text colours mix with the ground the way screens mix them.
    const seen = alpha === 1 ? own : luminance(...color.slice(0, 3).map(c => c * alpha + behind * (1 - alpha)));
    return { text, ratio: (Math.max(seen, ground) + 0.05) / (Math.min(seen, ground) + 0.05) };
  });
}
const LABELS = ".kh-pill,.kh-hero .kh-actions .kh-link,.kh-shot-tag,.kh-portrait-caption,.ab-photo figcaption";
for (const [name, options] of [["phone", PHONE], ["computer", COMPUTER]]) {
  await test(`Text on the glass keeps 4.5:1 while the page moves behind it (${name})`, async () => {
    const low = [];
    await Promise.all(["/", "/products.html", "/about.html", "/contact.html"].map(path => visit(path, { ...options, reducedMotion: "reduce" }, device(8) + STEADY, async page => {
      await page.addStyleTag({ content: "*{transition:none!important}" });
      const height = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      const steps = path === "/" ? 26 : 10;
      for (let i = 0; i <= steps; i++) {
        const y = i < 3 ? i * 45 : Math.round(height * i / steps);
        await scrollTo(page, y);
        for (const { text, ratio } of await contrast(page, `.site-header,${LABELS}`)) if (ratio < 4.5) low.push(`${path} at ${y}px: "${text}" ${ratio.toFixed(1)}`);
      }
    })));
    assert(!low.length, `${low.length} too low\n${low.slice(0, 40).join("\n")}`);
  });
}

await browser.close();
server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

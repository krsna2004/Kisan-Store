// Homepage top section (Pages CMS "Homepage Top Photos & Video"): the build
// output for every kind of entry, and photos and video in a real browser.
//
// Usage: node tests/homepage-top-test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadPlaywright } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";

const SRC = process.cwd();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-top-test-"));
const FILE = "content/settings/homepage-top.json";
const DIR = "assets/homepage-top";
let passed = 0, failed = 0;
const assert = (ok, message) => { if (!ok) throw new Error(message); };
async function test(name, fn) {
  try { await fn(); passed++; console.log(`PASS  ${name}`); }
  catch (error) { failed++; console.log(`FAIL  ${name}\n      ${String(error.message).split("\n").slice(0, 6).join("\n      ")}`); }
}

function site(change) {
  const dir = fs.mkdtempSync(path.join(TMP, "site-"));
  execFileSync("sh", ["-c", `git ls-files -co --exclude-standard -z | xargs -0 cp --parents -t "${dir}/"`], { cwd: SRC });
  fs.symlinkSync(path.join(SRC, "node_modules"), path.join(dir, "node_modules"));
  const top = JSON.parse(fs.readFileSync(path.join(dir, FILE), "utf8"));
  change?.(top, dir);
  fs.writeFileSync(path.join(dir, FILE), JSON.stringify(top, null, 2) + "\n");
  return dir;
}
function build(dir) {
  try { return { ok: true, out: execFileSync("node", ["scripts/build.mjs"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) }; }
  catch (error) { return { ok: false, out: `${error.stdout}${error.stderr}` }; }
}
const issues = dir => { try { return execFileSync("node", ["scripts/validate-content.mjs"], { cwd: dir, encoding: "utf8" }); } catch (error) { return `${error.stdout}`; } };
const region = dir => fs.readFileSync(path.join(dir, "index.html"), "utf8").match(/<!-- kisan:home-top -->([\s\S]*?)<!-- \/kisan:home-top -->/)[1];

const { chromium } = loadPlaywright();
const browser = await chromium.launch();
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const COMPUTER = { viewport: { width: 1280, height: 800 } };

/** Opens the homepage of a built site and records what it downloads. */
async function visit(dir, options, { init, route, clock } = {}, fn) {
  const server = await startServer({ root: dir });
  const context = await browser.newContext(options);
  const files = [];
  try {
    await context.route(url => !url.href.startsWith(server.origin), r => r.abort());
    if (route) await context.route(...route);
    // The first-visit enquiry pop-up would cover the page.
    await context.addInitScript(() => sessionStorage.setItem("kisan-store-enquiry-popup-seen", "1"));
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    if (clock) await page.clock.install();
    page.on("request", r => { if (/homepage-top|resized\/(shop|hardware-shelves)|\.mp4/.test(r.url())) files.push(r.url().split("/").pop()); });
    await page.goto(server.origin + "/", { waitUntil: "load" });
    return await fn(page, files);
  } finally { await context.close(); server.close(); }
}
const shown = page => page.evaluate(() => document.querySelector(".kh-top-photo.is-active img").currentSrc.split("/").pop());
const wait = (page, fn) => page.waitForFunction(fn, null, { timeout: 8000 });

/* Build output ------------------------------------------------------------- */
const photos = site();

await test("Photos: the first one is a normal picture, the others wait in a template; no original upload is used", () => {
  const html = region(photos);
  const [now, later] = html.split("<template>");
  assert((now.match(/<picture/g) || []).length === 1 && (later.match(/<picture/g) || []).length === 2, "wrong number of pictures");
  assert(now.includes('fetchpriority="high"') && !later.includes("fetchpriority"), "priority");
  assert(!html.includes("/assets/homepage-top/"), "an original upload is linked");
});

const one = site(top => { top.photos = [{ ...top.photos[0], photo_computer: "" }, { ...top.photos[1], active: false }]; });
await test("One photo with only a phone version: used on both screens, no moving, a note in the content check", () => {
  assert(build(one).ok, "build failed");
  const html = region(one);
  assert(!html.includes("<template>") && !html.includes("data-seconds"), "one photo must not move");
  assert(html.match(/shop-front-phone/g).length >= 2 && !html.includes("computer"), html.slice(0, 300));
  assert(/no computer version/.test(issues(one)), "no note");
});

await test("No active photo: the standard shop photo and a warning, never an empty background", () => {
  const dir = site(top => { top.photos.forEach(p => { p.active = false; }); });
  assert(build(dir).ok, "build failed");
  assert(/images\/about\/the-kisan-store-shop-front/.test(region(dir)), region(dir).slice(0, 300));
  assert(/no photo is switched on/.test(issues(dir)), "no warning");
});

await test("A missing photo file stops the build and changes nothing", () => {
  const dir = site(top => { top.photos[0].photo_phone = `/${DIR}/gone.jpg`; });
  const before = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const result = build(dir);
  assert(!result.ok && /gone\.jpg/.test(result.out), "build did not stop");
  assert(before === fs.readFileSync(path.join(dir, "index.html"), "utf8"), "the page changed");
});

// A real, tiny video made by the browser (the name ends in .mp4; the browser looks at the content).
const recorder = await browser.newPage();
const clip = Buffer.from(await recorder.evaluate(async () => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 96 });
  const pen = canvas.getContext("2d"), parts = [];
  const media = new MediaRecorder(canvas.captureStream(20), { mimeType: "video/webm" });
  media.ondataavailable = e => parts.push(e.data);
  media.start();
  for (let i = 0; i < 20; i++) { pen.fillStyle = `hsl(${i * 18} 80% 50%)`; pen.fillRect(0, 0, 64, 96); await new Promise(r => setTimeout(r, 50)); }
  await new Promise(r => { media.onstop = r; media.stop(); });
  return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
}));
await recorder.close();

const video = site((top, dir) => {
  top.show = "Video"; top.video_phone = `/${DIR}/clip-phone.mp4`; top.video_computer = `/${DIR}/clip-computer.mp4`;
  for (const name of ["clip-phone", "clip-computer"]) fs.writeFileSync(path.join(dir, DIR, `${name}.mp4`), clip);
});
await test("Video: the first photo stays in the page as the picture before it plays", () => {
  assert(build(video).ok, "build failed");
  const html = region(video);
  assert(html.includes("clip-phone.mp4") && html.includes("clip-computer.mp4") && html.includes("<picture") && !html.includes("<template>"), html.slice(0, 300));
});
await test("Content check: video chosen but none uploaded, too large, and a format many phones cannot play", () => {
  assert(/no video is uploaded/.test(issues(site(top => { top.show = "Video"; }))), "nothing about the missing video");
  const big = issues(site((top, dir) => {
    top.show = "Video"; top.video_phone = `/${DIR}/big.mp4`;
    fs.writeFileSync(path.join(dir, DIR, "big.mp4"), Buffer.concat([Buffer.from("ftyphvc1"), Buffer.alloc(4 * 1048576)]));
  }));
  assert(/4\.0 MB/.test(big) && /HEVC/.test(big), "size or format not reported");
});

/* In the browser ------------------------------------------------------------ */
await test("Phone and computer each download only their own photos; the next photo comes after the page, and they change", async () => {
  for (const [options, own, other] of [[PHONE, "phone", "computer"], [COMPUTER, "computer", "phone"]]) {
    await visit(photos, options, { clock: true }, async (page, files) => {
      assert(files.length === 1 && files[0].includes(own), `before: ${files}`);
      const first = await shown(page);
      await page.clock.runFor(1000);
      await page.waitForSelector(".kh-top-control");
      await page.clock.runFor(6500);
      await wait(page, () => document.querySelectorAll(".kh-top > .kh-top-photo img").length === 2 && document.querySelectorAll(".kh-top > .kh-top-photo img")[1].complete);
      await page.clock.runFor(200);
      assert(await shown(page) !== first, "the photo did not change");
      assert(files.length === 2 && files.every(f => !f.includes(other)), `files: ${files}`);
    });
  }
});

await test("The pause button stops and restarts the photos, and is named in both languages", async () => {
  await visit(photos, PHONE, { clock: true }, async page => {
    await page.clock.runFor(1000);
    const button = page.locator(".kh-top-control");
    assert(await button.getAttribute("aria-label") === "Pause background", "English name");
    await button.click();
    assert(await button.getAttribute("aria-label") === "Play background", "name when paused");
    await page.clock.runFor(20000);
    assert(await page.locator(".kh-top > .kh-top-photo").count() === 1, "moved while paused");
    await page.click("#langBtn");
    assert(/[\u0900-\u097f]/.test(await button.getAttribute("aria-label")), "Hindi name");
    await button.click();
    await page.clock.runFor(6500);
    await wait(page, () => document.querySelectorAll(".kh-top > .kh-top-photo").length === 2);
  });
});

const saver = value => `Object.defineProperty(navigator, "connection", { value: ${value} })`;
for (const [name, dir] of [["photos", photos], ["video", video]]) {
  await test(`Reduce motion, data saver and a slow connection show only the first photo (${name})`, async () => {
    for (const [options, init] of [[{ ...PHONE, reducedMotion: "reduce" }], [PHONE, saver("{ saveData: true }")], [PHONE, saver('{ effectiveType: "3g" }')]]) {
      await visit(dir, options, { init, clock: true }, async (page, files) => {
        await page.clock.runFor(15000);
        assert(files.length === 1, `files: ${files}`);
        assert(await page.locator(".kh-top-control, .kh-top-video").count() === 0, "button or video present");
      });
    }
  });
}

await test("Video plays silently in a loop after the page, only this screen's file; pause works; off screen it stops", async () => {
  for (const [options, own] of [[PHONE, "phone"], [COMPUTER, "computer"]]) {
    await visit(video, options, {}, async (page, files) => {
      await page.waitForSelector(".kh-top-video.is-active", { timeout: 8000 });
      const state = () => page.evaluate(() => { const v = document.querySelector(".kh-top-video"); return { muted: v.muted, loop: v.loop, paused: v.paused }; });
      const now = await state();
      assert(now.muted && now.loop && !now.paused, JSON.stringify(now));
      const clips = files.filter(f => f.endsWith(".mp4"));
      assert(clips.length && clips.every(f => f === `clip-${own}.mp4`), `files: ${files}`);
      await page.click(".kh-top-control");
      assert((await state()).paused, "pause button");
      await page.click(".kh-top-control");
      await wait(page, () => !document.querySelector(".kh-top-video").paused);
      await page.evaluate(() => window.scrollTo(0, 4000));
      await wait(page, () => document.querySelector(".kh-top-video").paused);
    });
  }
});

await test("A video that cannot be played leaves the photo in place, without a button", async () => {
  await visit(video, PHONE, { route: [/\.mp4$/, r => r.fulfill({ status: 200, contentType: "video/mp4", body: "not a video" })] }, async page => {
    await page.waitForTimeout(1500);
    assert(await page.locator(".kh-top-video, .kh-top-control").count() === 0, "video or button left behind");
    assert(await page.locator(".kh-top-photo.is-active").isVisible(), "photo missing");
  });
});

await test("White text on the photos has at least 4.5:1 contrast, also on the brightest part", async () => {
  // Alpha of the dark layer behind the text, for a white photo (worst case).
  const css = fs.readFileSync(path.join(SRC, "home.css"), "utf8") + fs.readFileSync(path.join(SRC, "style.css"), "utf8");
  const luminance = v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const ratio = alpha => 1.05 / (0.2126 * luminance(255 - alpha * 243) + 0.7874 * luminance(255 - alpha * 245) + 0.05);
  assert(ratio(0.6) >= 4.5, `0.6 gives ${ratio(0.6).toFixed(2)}`);
  const layer = css.match(/\.page-hero\.has-photo::before \{\s*content[\s\S]*?\}/)[0];
  const alphas = [...layer.matchAll(/rgba\(12, 10, 10, (\.\d+)\)/g)].map(m => Number(m[1]));
  assert(alphas.length >= 2 && alphas.every(a => a >= 0.6), `page heading layer: ${alphas}`);
});

await browser.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

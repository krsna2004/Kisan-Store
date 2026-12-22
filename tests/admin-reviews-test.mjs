// Review admin page: sign-in, moderation, filters, errors, phone layout and
// accessibility, in a browser. The page runs the real Supabase library against
// a simulated database: the live project is never contacted.
//
// Usage: TEST_TOOLS_DIR=… node tests/admin-reviews-test.mjs [--shots <folder>] [--only <part of a test name>]
// The tools folder needs: npm i @supabase/supabase-js@2.118.0 axe-core@4
import fs from "node:fs";
import path from "node:path";
import { loadPlaywright, axeSource } from "./lib/tools.mjs";
import { startServer } from "./lib/static-server.mjs";

const { chromium } = loadPlaywright();
const args = process.argv.slice(2);
const SHOTS = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : "";
const AXE = axeSource();
const LIBRARY = fs.readFileSync(path.join(process.env.TEST_TOOLS_DIR, "node_modules/@supabase/supabase-js/dist/umd/supabase.js"));
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const DESKTOP = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 };

function assert(condition, message) { if (!condition) throw new Error(message); }
function equal(actual, expected, what) {
  assert(String(actual) === String(expected), `${what}: expected "${expected}", got "${actual}"`);
}

// Invented sample reviews, used only here.
const SAMPLE = [
  ["Test Customer A", "Astawan", 5, "Sample review: the fittings were in stock and the bill was clear.", "pending"],
  ["परीक्षण ग्राहक", "कुम्हेर", 4, "नमूना समीक्षा: सामान अच्छा मिला और दुकान पर सही जानकारी दी गई।", "pending"],
  ["<img src=x onerror=window.hacked=1>", "", 1, "Sample review with <b>markup</b> that must stay text.", "pending"],
  ["Test Customer B", "Kumher", 5, "Sample review: quick help choosing a water tank.", "approved"],
  ["Test Customer C", "Bharatpur", 4, "Sample review: good range of pipes.", "approved"],
  ["Test Customer D", "Deeg", 2, "Sample review: the item I wanted was not available.", "rejected"]
];
const seed = (extra = 0) => [
  ...SAMPLE,
  ...Array.from({ length: extra }, (_, i) => [`Bulk ${i}`, "Astawan", 3, "Sample review text.", "approved"])
].map(([customer_name, location, rating, review_text, status], i) => ({
  id: i + 1, customer_name, location: location || null, rating, review_text, status,
  created_at: new Date(Date.UTC(2026, 11, 20, 10) - i * 3600e3).toISOString()
}));

const server = await startServer({ root: process.cwd() });
const browser = await chromium.launch();

async function open(device, options = {}) {
  const state = { rows: seed(options.extra), admin: true, block: false, fail: false, ...options };
  const context = await browser.newContext(device);
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, async route => {
    const request = route.request();
    const url = new URL(request.url());
    const cors = {
      "access-control-allow-origin": "*", "access-control-allow-headers": "*",
      "access-control-allow-methods": "*", "access-control-expose-headers": "content-range"
    };
    const json = (body, status = 200, headers = {}) =>
      route.fulfill({ status, headers: { ...cors, ...headers }, contentType: "application/json", body: JSON.stringify(body) });
    if (url.hostname === "cdn.jsdelivr.net") {
      return state.noLibrary ? route.abort() : route.fulfill({ headers: cors, contentType: "text/javascript", body: LIBRARY });
    }
    if (request.method() === "OPTIONS") return route.fulfill({ status: 200, headers: cors });
    if (url.pathname === "/auth/v1/token") {
      if (request.postDataJSON().password !== "correct") return json({ code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
      const part = value => Buffer.from(JSON.stringify(value)).toString("base64url");
      const exp = Math.floor(Date.now() / 1000) + 3600;
      return json({
        access_token: `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: "1", exp })}.c2ln`, token_type: "bearer",
        expires_in: 3600, expires_at: exp, refresh_token: "r", user: { id: "1", aud: "authenticated", email: "admin@example.com" }
      });
    }
    if (url.pathname === "/auth/v1/logout") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/rest/v1/rpc/is_review_admin") return json(state.admin);
    if (url.pathname === "/rest/v1/reviews") {
      if (state.fail) return json({ message: "simulated outage" }, 500);
      if (request.method() === "PATCH") {
        const row = state.rows.find(r => "eq." + r.id === url.searchParams.get("id"));
        if (state.block || !row) return json([]);
        Object.assign(row, request.postDataJSON());
        return json([{ id: row.id }]);
      }
      const from = Number(url.searchParams.get("offset") || 0);
      const page = state.rows.slice(from, from + Number(url.searchParams.get("limit") || 1000));
      return json(page, 200, { "content-range": `${from}-${from + page.length - 1}/${state.rows.length}` });
    }
    return route.abort();
  });
  context.setDefaultTimeout(10000);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(server.origin + "/admin-reviews.html");
  await page.waitForSelector("#login-section:not([hidden])");
  return { page, state, errors, context };
}

async function signIn(page, password = "correct") {
  await page.fill("#admin-email", "admin@example.com");
  await page.fill("#admin-password", password);
  await page.click('#login-form [type="submit"]');
}
async function dashboard(device, options) {
  const opened = await open(device, options);
  await signIn(opened.page);
  await opened.page.waitForSelector(".ra-list:not([aria-busy]) > *");
  return opened;
}
const counts = page => page.$$eval("[data-count]", nodes => nodes.map(n => n.textContent).join(","));
const cards = page => page.locator(".ra-card").count();
const shot = (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, name + ".png") });

const tests = {
  "Wrong password and non-admin accounts are refused": async () => {
    const { page, state } = await open(DESKTOP);
    await shot(page, "desktop-login");
    await signIn(page, "wrong");
    await page.waitForSelector("#login-message.is-error:not([hidden])");
    state.admin = false;
    await signIn(page);
    await page.waitForFunction(() => /administrator access/.test(document.getElementById("login-message").textContent));
    assert(await page.locator("#dashboard-section").isHidden(), "dashboard visible to a non-admin");
  },
  "Opens on Pending with counts, summary and safe customer text": async () => {
    const { page, errors } = await dashboard(DESKTOP);
    equal(await counts(page), "3,2,1,6", "counts");
    equal(await page.textContent("#view-title"), "Pending", "title");
    equal(await cards(page), 3, "cards");
    equal(await page.textContent("#summary-average"), "4.5", "average");
    assert(!(await page.evaluate(() => window.hacked)) && !(await page.locator(".ra-list img, .ra-list b").count()), "customer markup was rendered");
    equal(await page.locator('.ra-text[lang="hi"]').count(), 1, "Hindi text marked");
    await shot(page, "desktop-pending");
    equal(errors.join(), "", "page errors");
  },
  "Approve, undo, reject and remove are saved": async () => {
    const { page, state } = await dashboard(DESKTOP);
    await page.locator(".ra-card").first().getByRole("button", { name: /^Approve:/ }).focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector("#toast:not([hidden])");
    equal(state.rows[0].status, "approved", "saved status");
    equal(await counts(page), "2,3,1,6", "counts after approve");
    equal(await page.evaluate(() => document.activeElement.dataset.status), "approved", "focus moves to the next Approve");
    await shot(page, "desktop-approved-toast");
    await page.click("#toast-undo");
    await page.waitForFunction(() => /again/.test(document.getElementById("toast-text").textContent));
    equal(state.rows[0].status, "pending", "status after undo");
    await page.locator(".ra-card").first().getByRole("button", { name: /^Reject/ }).click();
    await page.waitForFunction(() => document.querySelectorAll(".ra-card").length === 2);
    equal(state.rows[0].status, "rejected", "rejected status");
    await page.click('[data-filter="approved"]');
    await page.getByRole("button", { name: /^Remove from website/ }).first().click();
    await page.waitForFunction(() => document.querySelectorAll(".ra-card").length === 1);
    equal(state.rows[3].status, "rejected", "removed status");
  },
  "A blocked or failed change is reported, not shown as done": async () => {
    const { page, state } = await dashboard(DESKTOP, { block: true });
    await page.getByRole("button", { name: /^Approve:/ }).first().click();
    await page.waitForSelector("#dashboard-message:not([hidden])");
    equal(await counts(page), "3,2,1,6", "counts unchanged");
    assert(await page.getByRole("button", { name: /^Approve:/ }).first().isEnabled(), "button left disabled");
    state.fail = true;
    await page.click("#refresh-button");
    await page.waitForFunction(() => /simulated outage/.test(document.getElementById("dashboard-message").textContent));
    equal(await cards(page), 3, "cards kept after a failed refresh");
    assert(await page.locator("#refresh-button").isEnabled(), "refresh left disabled");
  },
  "Search, rating, sorting and empty states": async () => {
    const { page } = await dashboard(DESKTOP);
    await page.click('[data-filter="all"]');
    await page.selectOption("#review-sort", "lowest");
    equal(await page.locator(".ra-card .review-stars").first().getAttribute("aria-label"), "1 out of 5 stars", "lowest first");
    await page.selectOption("#review-rating-filter", "5");
    equal(await cards(page), 2, "5-star cards");
    await page.fill("#review-search", "KUMHER tank");
    equal(await cards(page), 1, "search result");
    await page.fill("#review-search", "nothing like this");
    await page.getByRole("button", { name: "Clear filters" }).click();
    equal(await cards(page), 6, "cards after clearing");
  },
  "More than one request's worth of reviews loads; long lists are paged": async () => {
    const { page } = await dashboard(DESKTOP, { extra: 1100 });
    equal(await counts(page), "3,1102,1,1106", "counts");
    await page.click('[data-filter="approved"]');
    equal(await cards(page), 20, "first page");
    await page.click("#more-button");
    equal(await cards(page), 40, "after Show more");
  },
  "The session is kept on reload and cleared on sign out": async () => {
    const { page } = await dashboard(DESKTOP);
    await page.reload();
    await page.waitForSelector(".ra-card[data-id]");
    await page.click("#logout-button");
    await page.waitForSelector("#login-section:not([hidden])");
    equal(await page.locator(".ra-card").count(), 0, "reviews left in the page");
    equal(await page.textContent("#login-message"), "You have signed out.", "message");
    await signIn(page);
    await page.waitForSelector(".ra-card[data-id]");
  },
  "A missing library is explained": async () => {
    const { page } = await open(DESKTOP, { noLibrary: true });
    assert(/could not load/.test(await page.textContent("#login-message")), "no message");
  },
  "No sideways scrolling, full-size touch targets": async () => {
    for (const width of [320, 390, 600, 768, 900, 1280]) {
      const { page, context } = await dashboard({ ...PHONE, viewport: { width, height: 844 } });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(over <= 0, `${width}px: ${over}px too wide`);
      const clipped = await page.$$eval(".ra-nav button, .ra-actions .button, .ra-bar .button", nodes => nodes.filter(n => n.offsetParent && n.scrollWidth > n.clientWidth + 1).map(n => n.textContent.trim()));
      equal(clipped.join(), "", `${width}px clipped buttons`);
      if (width === 390) {
        await shot(page, "phone-pending");
        await page.locator(".ra-summary").scrollIntoViewIfNeeded();
        await shot(page, "phone-bottom");
      }
      if (width === 768) await shot(page, "tablet-pending");
      await context.close();
    }
  },
  "Accessibility (axe, WCAG 2.1 AA) on both views": async () => {
    for (const device of [DESKTOP, PHONE]) {
      const { page } = await open(device);
      const check = async view => {
        const found = await page.evaluate(() => window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } })
          .then(r => r.violations.map(v => `${v.id} ${v.nodes.map(n => n.target).join(" ")}`)));
        equal(found.join("; "), "", view);
      };
      await page.addScriptTag({ content: AXE });
      await check("sign in");
      if (device === PHONE) await shot(page, "phone-login");
      await signIn(page);
      await page.waitForSelector(".ra-card[data-id]");
      await page.click('[data-filter="all"]');
      await page.waitForTimeout(400); // colour transitions
      if (device === DESKTOP) await shot(page, "desktop-all");
      await check("dashboard");
    }
  }
};

// Every test has its own browser context and simulated database, so they run side by side.
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : "";
const chosen = Object.entries(tests).filter(([name]) => name.includes(only));
const outcomes = [];
const queue = [...chosen];
await Promise.all([1, 2, 3, 4].map(async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [name, run] = next;
    try {
      await run();
      outcomes.push(true);
      console.log("PASS  " + name);
    } catch (error) {
      outcomes.push(false);
      console.log("FAIL  " + name + "\n      " + error.message);
    }
  }
}));
const failed = outcomes.filter(ok => !ok).length;
await browser.close();
server.close();
console.log(`${chosen.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

// Single entry point for the website build. Used by the GitHub workflow and
// for local builds:   node scripts/build.mjs
//
// 1. Content check: any ERROR stops the build before anything is written;
//    warnings and stale pages are reported only (nothing is deleted)
// 2. Business settings applied to the hand-written pages and scripts
//    (header, footer, contact details, structured data) - apply-settings.mjs
// 3. Generators, in the same order the workflow has always used
// 4. sitemap.xml, written once from the final content (build-sitemap.mjs)
//
// The build stops at the first generator that fails, and the workflow then
// commits nothing.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { validate, summaryMarkdown } from "./validate-content.mjs";
import { writeSitemap, writeRobots } from "./build-sitemap.mjs";
import { writeLlms, writeLlmsFull } from "./build-llms.mjs";
import { writeFeed } from "./build-feed.mjs";
import { applySettings } from "./apply-settings.mjs";
import { coverageProblems } from "./check-cms-coverage.mjs";
import { healthReport, HEALTH_FILE } from "./build-health-report.mjs";

const STEPS = [
  ["Responsive images", "scripts/build-images.mjs"],
  ["Product list (content/products.json)", "scripts/build-products-json.mjs"],
  ["ChatGPT product feed", "scripts/build-chatgpt-feed.mjs"],
  ["Update and gallery indexes", "scripts/build-blog-index.mjs"],
  ["Blog article pages and list", "scripts/build-blog-pages.mjs"],
  ["Product catalogue data", "scripts/build-product-catalog.mjs"],
  ["Catalogue page cards", "scripts/build-catalogue-page.mjs"],
  ["Product pages", "scripts/build-product-pages.mjs"],
  ["Government scheme pages", "scripts/build-schemes-pages.mjs"],
  ["Astawan pages", "scripts/build-astawan-pages.mjs"],
  ["Forwarding pages for moved addresses", "scripts/build-moved-pages.mjs"],
  ["Brand index", "scripts/build-brands-index.mjs"],
  ["Homepage carousels and announcement", "scripts/build-homepage.mjs"],
  ["Hindi pages and hreflang", "scripts/build-hindi-pages.mjs"]
];

const summary = text => {
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n");
};
const started = Date.now();

// 1. Content check
const check = validate();
const count = level => check.issues.filter(i => i.level === level).length;
for (const i of check.issues.filter(i => ["ERROR", "STALE PAGE"].includes(i.level))) console.log(`${i.level}: ${i.message}`);
console.log(`Content check: ${count("ERROR")} error(s), ${check.stale.length} stale page(s), ` +
  `${count("WARNING") + count("SEO WARNING")} warning(s). Full list: node scripts/validate-content.mjs`);
summary(summaryMarkdown(check));
if (count("ERROR")) {
  console.error(`\nBUILD FAILED: the content check found ${count("ERROR")} error(s), listed above. Fix them in Pages CMS; nothing will be published until then.`);
  summary(`## Build failed\n\nThe content check found **${count("ERROR")} error(s)** (listed above). Fix them in Pages CMS; nothing was published.\n`);
  process.exit(1);
}

// 2. Business settings -> hand-written pages and scripts. Must run before the
//    generators, which copy products.html and astawan.html.
const results = [];
{
  const t = Date.now();
  try {
    const changed = applySettings();
    console.log(changed.length ? `Business settings applied to: ${changed.join(", ")}` : "Business settings: pages already up to date.");
    results.push({ label: "Business settings", ok: true, ms: Date.now() - t });
  } catch (error) {
    console.error(`\nBUILD FAILED at "Business settings". Nothing will be published.\n${error.message}`);
    summary(`## Build failed\n\nStep **Business settings** failed:\n\n\`\`\`\n${error.message}\n\`\`\`\n`);
    process.exit(1);
  }
}

// 3. Generators
for (const [label, script] of STEPS) {
  const t = Date.now();
  try {
    const out = execFileSync(process.execPath, [script], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    process.stdout.write(out);
    results.push({ label, ok: true, ms: Date.now() - t });
  } catch (error) {
    process.stdout.write(error.stdout || "");
    process.stderr.write(error.stderr || "");
    const reason = String(error.stderr || error.message).trim().split("\n").find(l => /Error|error/.test(l)) || "see log";
    console.error(`\nBUILD FAILED at "${label}" (${script}). Nothing will be published.\n${reason}`);
    summary(`## Build failed\n\nStep **${label}** (\`${script}\`) failed:\n\n\`\`\`\n${String(error.stderr || error.message).trim().slice(0, 3000)}\n\`\`\`\n`);
    process.exit(1);
  }
}

// 4. Sitemap, robots.txt, feed.xml, llms.txt and llms-full.txt
const urls = writeSitemap();
writeRobots();
writeFeed();
writeLlms();
writeLlmsFull();

// 5. Pages CMS coverage (every CMS entry is used; everything in content/ is
//    edited in the CMS or generated) and the Website Health report for the CMS.
try {
  const problems = coverageProblems();
  if (problems.length) {
    console.error(`\nBUILD FAILED at "Pages CMS coverage". Nothing will be published.\n  ${problems.join("\n  ")}`);
    summary(`## Build failed\n\nPages CMS coverage:\n\n${problems.map(p => `- ${p}`).join("\n")}\n`);
    process.exit(1);
  }
} catch (error) {
  if (!error.skipped) throw error;
  console.log(`Pages CMS coverage check skipped: ${error.message}.`);
}
const health = healthReport();
fs.mkdirSync("content/reports", { recursive: true });
fs.writeFileSync(HEALTH_FILE, JSON.stringify(health, null, 2) + "\n", "utf8");
console.log(`Website Health report: ${health.errors.length} error(s), ${health.warnings.length} warning(s), ${health.stale_pages.length} stale page(s).`);

const total = Date.now() - started;
console.log(`Build finished in ${total} ms.`);
summary([
  "## Build",
  "",
  "| Step | Result | Time |",
  "|---|---|---:|",
  ...results.map(r => `| ${r.label} | ✅ | ${r.ms} ms |`),
  `| Sitemap | ✅ ${urls.length} URLs | |`,
  ""
].join("\n"));

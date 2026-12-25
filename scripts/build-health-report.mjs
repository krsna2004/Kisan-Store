// Website Health report for Pages CMS (content/reports/health.json, shown
// read-only under "Website Health"). Written by scripts/build.mjs on every build.
//
// It contains only what the owner needs to act on, about PUBLISHED content:
// counts, and the content check's errors, warnings and stale pages in plain words.
// Deliberately left out: draft titles, file paths, workflow/config details,
// tokens, form or Supabase details, and timestamps (so a build that changes
// nothing commits nothing).
import fs from "node:fs";
import path from "node:path";
import { validate } from "./validate-content.mjs";
import { resolveArticles } from "./lib/articles.mjs";
import { catalogueExists, resolveCatalogue, isPublished } from "./lib/catalogue.mjs";

export const HEALTH_FILE = "content/reports/health.json";

const PAGE_NAMES = {
  "index.html": "the homepage", "products.html": "the Products page", "trade-partners.html": "the Trade Partners page",
  "blog.html": "the Buying Guides page", "blog-post.html": "the old article page", "schemes.html": "the Government Schemes page", "astawan.html": "the Astawan page",
  "media.html": "the Gallery page", "updates.html": "the Store Updates page", "contact.html": "the Contact page",
  "reviews.html": "the Reviews page", "about.html": "the About page", "privacy.html": "the Privacy page"
};

/** Plain-words version of a content-check message, or null when it must not be shown in the CMS. */
export function publicMessage(message) {
  if (/\(Draft:/.test(message)) return null;                                   // names a draft
  if (/\b(content|scripts|tests|assets)\/|\.m?js\b|\.ya?ml\b|workflow|token|secret|supabase/i.test(message)) return null;
  return message
    .replace(/\b([\w-]+\.html)\b/g, (m, f) => PAGE_NAMES[f] || m)
    .replace(/ The build stops until it is fixed\./, " The website is not updated until this is fixed.");
}

const n = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function healthReport() {
  const check = validate();
  const pick = levels => check.issues.filter(i => levels.includes(i.level)).map(i => publicMessage(i.message)).filter(Boolean);
  const errors = pick(["ERROR"]), warnings = pick(["WARNING", "SEO WARNING"]), stale = pick(["STALE PAGE"]);

  const blog = resolveArticles("blog").articles, schemes = resolveArticles("schemes").articles, astawan = resolveArticles("astawan").articles;
  let products = 0, productDrafts = 0;
  if (catalogueExists()) {
    const c = resolveCatalogue();
    products = c.entries.filter(isPublished).length;
    productDrafts = c.entries.length - products;
  }
  const published = list => list.filter(a => a.status === "Published").length;
  const drafts = productDrafts + (blog.length - published(blog)) + (schemes.length - published(schemes)) + (astawan.length - published(astawan));

  const status = errors.length
    ? `${errors.length} problem(s) stop the website from updating. Fix them first.`
    : warnings.length || stale.length
      ? `The website is up to date. ${warnings.length} suggestion(s)${stale.length ? ` and ${stale.length} old page(s) to review` : ""}.`
      : "The website is up to date. Nothing to fix.";
  return {
    status,
    counts: `Published: ${n(products, "product")} · ${n(published(blog), "buying guide")} · ${n(published(schemes), "government scheme")} · ${n(published(astawan), "Astawan article")}. Drafts (not on the website): ${drafts}.`,
    errors,
    warnings,
    stale_pages: stale,
    about: "Rebuilt with every website build. It lists published content only. Fix items in the matching Pages CMS entry; the report updates about 2-3 minutes after you save."
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const report = healthReport();
  fs.mkdirSync(path.dirname(HEALTH_FILE), { recursive: true });
  fs.writeFileSync(HEALTH_FILE, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`Website Health: ${report.errors.length} error(s), ${report.warnings.length} warning(s), ${report.stale_pages.length} stale page(s).`);
}

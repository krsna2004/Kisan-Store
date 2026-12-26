// Content checks that run before every build.
//
// Messages are written for the person editing in Pages CMS, e.g.
//   SEO WARNING: Product "Water Tank" is missing its SEO title.
//
// Levels:
//   ERROR       - something will be missing or broken on the website
//   WARNING     - works today, but likely to cause a problem later
//   SEO WARNING - missing or weak search/social information
//   STALE PAGE  - a generated page whose source entry is gone or unpublished.
//                 Reported only; this script never deletes anything.
//   NOTE        - information, no action needed
//
// In the build (scripts/build.mjs) every ERROR stops the build before anything
// is written, so nothing broken is published. Warnings never stop it.
// Run on its own, this script only reports; `--strict` makes ERRORs fail the run.
//
// Usage: node scripts/validate-content.mjs [--strict] [--json report.json]
import fs from "node:fs";
import path from "node:path";
import {
  storeToday,
  SLUG_PATTERN, readJsonFile, readProducts, namedProducts, productSlug,
  readCollection
} from "./lib/content.mjs";
import { SECTIONS, resolveArticles } from "./lib/articles.mjs";
import { isMovedPage } from "./lib/moved-pages.mjs";
import { hindiStatus } from "./lib/article-page.mjs";
import { loadHomepage, loadPageSeo, homepageProblems, announcementUpdate, HOMEPAGE_SCHEMA, GROUP_LABELS, PAGE_KEYS, PAGE_LABELS } from "./lib/homepage.mjs";
import { BUSINESS_FILE, SEO_FILE, settingsProblems, deriveSettings } from "./lib/settings.mjs";
import { PAGES, SCRIPTS } from "./apply-settings.mjs";
import { catalogueExists, resolveCatalogue, isPublished } from "./lib/catalogue.mjs";
import { loadTop, topIssues } from "./lib/homepage-top.mjs";
import { priceProblem, invalidStockStatus } from "./lib/product-data.mjs";
import { albumIds, readFolders } from "./lib/gallery.mjs";

const isLocalAsset = value => value && !/^(https?:|data:|\/\/)/i.test(String(value).trim());
const assetExists = value => fs.existsSync(String(value).trim().replace(/^\.?\//, "").replace(/^\/+/, ""));
const hasExtraSpaces = value => typeof value === "string" && value !== value.trim();
// Images over this size load slowly on phones (mobile data).
export const LARGE_IMAGE_BYTES = 1024 * 1024;
const largeImage = value => {
  if (!isLocalAsset(value) || !assetExists(value)) return false;
  return fs.statSync(String(value).trim().replace(/^\.?\//, "").replace(/^\/+/, "")).size > LARGE_IMAGE_BYTES;
};
const sizeText = value => `${(fs.statSync(String(value).trim().replace(/^\.?\//, "").replace(/^\/+/, "")).size / 1048576).toFixed(1)} MB`;

export function validate() {
  const issues = [];
  const add = (level, message) => issues.push({ level, message });
  const stale = [];

  // ---------------------------------------------------------------- products
  // Since Phase 3 products are edited one file each (content/products/), with
  // categories and brands as separate lists. Before the migration they were one
  // list in content/products.json.
  let products = [];            // what will be published, in content/products.json shape
  let productChecks = [];       // every product entry, drafts included
  if (catalogueExists()) {
    try {
      const catalogue = resolveCatalogue();
      for (const problem of catalogue.problems) add("ERROR", `${problem} The build stops until it is fixed.`);
      products = catalogue.products;
      productChecks = catalogue.entries.map(e => ({ ...e, _published: isPublished(e) }));
      const drafts = productChecks.filter(e => !e._published).length;
      if (drafts) add("NOTE", `${drafts} product(s) not published (draft).`);
      const usedCategories = new Set(catalogue.entries.filter(isPublished).map(e => String(e.category || "").trim()));
      for (const c of catalogue.categories) {
        if (!usedCategories.has(String(c.slug || "").trim())) add("NOTE", `Category "${c.name}" has no published products, so it does not appear in the catalogue filter.`);
      }
      const usedLogos = new Set();
      for (const b of catalogue.brands) {
        if (b.logo) {
          usedLogos.add(path.basename(String(b.logo)));
          if (isLocalAsset(b.logo) && !assetExists(b.logo)) add("ERROR", `Brand "${b.name}" uses a logo that does not exist: ${b.logo}`);
        } else if (b.show_in_carousel === true) {
          add("WARNING", `Brand "${b.name}" is set to show in the homepage brand carousel but has no logo, so it is not shown.`);
        }
        if (hasExtraSpaces(b.name)) add("WARNING", `Brand "${b.name}" has extra spaces at the start or end of its name.`);
      }
      if (fs.existsSync("assets/brands")) {
        for (const file of fs.readdirSync("assets/brands")) {
          if (/\.(png|jpe?g|webp|svg)$/i.test(file) && !usedLogos.has(file)) add("WARNING", `The logo file assets/brands/${file} is not used by any brand, so it is not shown in the brand carousel. Add a brand in Pages CMS and choose this logo.`);
        }
      }
    } catch (error) {
      add("ERROR", error.message);
    }
  } else {
    try {
      const raw = fs.existsSync("content/products.json") ? fs.readFileSync("content/products.json", "utf8") : null;
      if (raw !== null && !raw.trim()) add("NOTE", "content/products.json is empty, so the website shows no products.");
      products = readProducts();
      productChecks = products.map(p => ({ ...p, _published: true }));
    } catch (error) {
      add("ERROR", error.message);
    }
  }
  const slugOwners = new Map();
  productChecks.forEach((product, index) => {
    const name = String(product?.name || "").trim();
    const label = name ? `Product "${name}"` : `Product #${index + 1}`;
    if (!name) {
      add("ERROR", `${label} has no name, so no page is created for it.`);
      return;
    }
    if (!product._published) return;
    const slug = productSlug(product);
    if (!String(product.slug || "").trim()) {
      add("WARNING", `${label} has no URL slug. Its address (/products/${slug}/) comes from the name and would change if the name is edited.`);
    } else if (!SLUG_PATTERN.test(String(product.slug).trim())) {
      add("WARNING", `${label} has an invalid URL slug "${product.slug}". The address /products/${slug}/ is used instead.`);
    }
    if (!catalogueExists()) {
      if (slugOwners.has(slug)) add("ERROR", `${label} has the same URL (/products/${slug}/) as product "${slugOwners.get(slug)}". The build stops until one of them is changed.`);
      else slugOwners.set(slug, name);
    }

    if (!product.image) add("WARNING", `${label} has no image.`);
    else if (isLocalAsset(product.image) && !assetExists(product.image)) add("ERROR", `${label} uses an image that does not exist: ${product.image}`);
    if (product.image && !String(product.image_alt || "").trim()) add("WARNING", `${label} is missing its image description (alt text).`);
    if (product.image && largeImage(product.image)) add("WARNING", `${label} uses a large image (${sizeText(product.image)}), which loads slowly on phones. Use a photo under 1 MB.`);
    if (!String(product.description || "").trim()) add("WARNING", `${label} has no description, so its page and catalogue card show only the name.`);
    if (priceProblem(product)) add("WARNING", `${label}: the ${priceProblem(product)}. Leave Price empty for products without a fixed price.`);
    if (invalidStockStatus(product)) add("WARNING", `${label} has the Stock Status "${product.stock_status}", which is not one of the CMS options, so no stock information is published.`);
    if (!String(product.seo_title || "").trim()) add("SEO WARNING", `${label} is missing its SEO title.`);
    if (!String(product.meta_description || "").trim()) add("SEO WARNING", `${label} is missing its meta description.`);
    if (!String(product.category || "").trim()) add("WARNING", `${label} has no category, so it only appears under "All" in the catalogue.`);
    for (const field of ["name", "brand", "category", "slug"]) {
      if (hasExtraSpaces(product[field])) add("WARNING", `${label} has extra spaces at the start or end of its ${field} ("${product[field]}").`);
    }
  });

  // ---------------------------------------------------------------- articles
  // Problems found by scripts/lib/articles.mjs stop the blog and Astawan page
  // builds (missing category/topic/author, missing/invalid/duplicate web address,
  // official or sourced Astawan article without a source link). The same checks
  // on drafts are only warnings.
  const publishedSlugs = {};
  for (const section of ["blog", "schemes", "astawan"]) {
    const kind = SECTIONS[section].kind;
    let resolved;
    try {
      resolved = resolveArticles(section);
    } catch (error) {
      add("ERROR", error.message);
      continue;
    }
    for (const problem of resolved.problems) add("ERROR", `${problem} The build stops until it is fixed.`);
    for (const problem of resolved.draftProblems) add("WARNING", `${problem} (Draft: fix it before publishing.)`);
    const all = resolved.articles;
    const drafts = all.filter(item => item.status !== "Published");
    if (drafts.length) add("NOTE", `${drafts.length} ${kind.toLowerCase()}(s) not published (draft).`);
    publishedSlugs[section] = new Set(all.filter(a => a.status === "Published" && SLUG_PATTERN.test(String(a.slug || "").trim()) && String(a.title || "").trim()).map(a => String(a.slug).trim()));
    for (const item of all) {
      const label = `${kind} "${String(item.title || item.sourceFile).trim()}"`;
      if (!["Published", "Draft"].includes(item.status)) add("WARNING", `${label} has no publication status, so it is treated as a draft.`);
      if (item.status !== "Published") continue;
      const title = String(item.title || "").trim();
      if (!item.date) add("WARNING", `${label} has no publication date.`);
      if (hasExtraSpaces(item.title)) add("WARNING", `${label} has extra spaces at the start or end of its title (they are ignored on the page).`);
      if (!String(item.content || "").trim()) add("WARNING", `${label} has no article content.`);
      if (title && title === title.toLowerCase() && /[a-z]/.test(title)) add("WARNING", `${label} has a title in all lowercase letters. Titles normally start with a capital letter.`);
      if (item.image && isLocalAsset(item.image) && !assetExists(item.image)) add("ERROR", `${label} uses a cover image that does not exist: ${item.image}`);
      if (item.image && !String(item.image_alt || "").trim()) add("WARNING", `${label} is missing its cover image description (alt text).`);
      if (item.image && largeImage(item.image)) add("WARNING", `${label} uses a large cover image (${sizeText(item.image)}), which loads slowly on phones. Use a photo under 1 MB.`);
      if (!String(item.seo_title || "").trim()) add("SEO WARNING", `${label} is missing its SEO title.`);
      if (!String(item.meta_description || "").trim()) add("SEO WARNING", `${label} is missing its meta description.`);
      const hindi = hindiStatus(item);
      if (String(item.title_hi || "").trim() && hindi === "missing") add("WARNING", `${label} has a Hindi title but no Hindi article content. In Hindi mode the page shows the English article with a note.`);
      else if (hindi === "partial") add("WARNING", `${label} has a much shorter Hindi article than English (under a quarter of its length). In Hindi mode the page shows the Hindi text with a note that the full article is in English.`);
      if (section === "astawan" && !String(item.content_type || "").trim()) add("WARNING", `${label} has no content type. Choose one (for example "Original report").`);
    }
  }

  // ---------------------------------------------------------------- updates and gallery
  try {
    const today = storeToday();
    for (const item of readCollection("content/updates", { requirePublished: false })) {
      if (item.status !== "Published") continue;
      const label = `Store update "${String(item.title || item.sourceFile).trim()}"`;
      if (item.expiry_date && item.date && item.expiry_date < item.date) add("WARNING", `${label} expires (${item.expiry_date}) before its publication date (${item.date}), so it is never shown.`);
      else if (item.expiry_date && item.expiry_date < today) add("NOTE", `${label} expired on ${item.expiry_date} and is no longer shown.`);
    }
    const folderIds = albumIds();
    if (!folderIds.length) add("WARNING", "There are no Gallery Folders, so the Gallery page shows nothing. Add one in Gallery Folders.");
    for (const folder of readFolders()) {
      if (folder.cover_image && isLocalAsset(folder.cover_image) && !assetExists(folder.cover_image)) add("ERROR", `Gallery folder "${folder.name}" uses a cover image that does not exist: ${folder.cover_image}`);
    }
    for (const item of readCollection("content/media", { requirePublished: false })) {
      if (item.status !== "Published") continue;
      const label = `Gallery item "${String(item.title || item.sourceFile).trim()}"`;
      if (item.image && isLocalAsset(item.image) && !assetExists(item.image)) add("ERROR", `${label} uses an image that does not exist: ${item.image}`);
      if (item.image && !String(item.image_alt || "").trim()) add("WARNING", `${label} is missing its image description (alt text).`);
      if (item.image && largeImage(item.image)) add("WARNING", `${label} uses a large image (${sizeText(item.image)}), which loads slowly on phones. Use a photo under 1 MB.`);
      if (item.album && !folderIds.includes(item.album)) add("ERROR", `${label} is in the gallery folder "${item.album}", which does not exist. Pick a folder from Gallery Folders, or add it there first.`);
    }
  } catch (error) {
    add("ERROR", error.message);
  }

  // ---------------------------------------------------------------- homepage carousel
  try {
    const slides = readJsonFile("content/homepage-promotions.json", { emptyValue: [] });
    if (!Array.isArray(slides)) add("ERROR", "content/homepage-promotions.json must contain a list of slides.");
    else if (!slides.length) add("NOTE", "The homepage carousel has no slides.");
    else for (const slide of slides) {
      for (const field of ["image", "video_file"]) {
        if (slide?.[field] && isLocalAsset(slide[field]) && !assetExists(slide[field])) add("ERROR", `Homepage slide "${slide.title || "untitled"}" uses a file that does not exist: ${slide[field]}`);
      }
    }
  } catch (error) {
    add("ERROR", error.message);
  }

  // ---------------------------------------------------------------- homepage top photos and video
  try {
    for (const [level, message] of topIssues(loadTop())) add(level, message);
  } catch (error) {
    add("ERROR", error.message);
  }

  // ---------------------------------------------------------------- business settings
  let settings = null;
  try {
    const business = readJsonFile(BUSINESS_FILE), seo = readJsonFile(SEO_FILE);
    const problems = settingsProblems(business, seo);
    for (const p of problems) add("ERROR", `${p} The build stops until it is fixed.`);
    if (!problems.length) settings = deriveSettings(business, seo);
    if (!String(business.latitude || "").trim()) add("NOTE", "Business Information: map coordinates (latitude/longitude) are not set. Add them only from the verified Google Business Profile.");
  } catch (error) {
    add("ERROR", error.message);
  }
  if (settings) {
    // Contact details written directly in page text do not follow the settings.
    // Report any that no longer match, so they can be updated by hand.
    const national = settings.phone.e164.replace(/^\+91/, "");
    const waNational = settings.whatsapp.digits.replace(/^91/, "");
    // Homepage and page-title texts are edited in Pages CMS, so they are checked too.
    const sources = [...Object.keys(PAGES), ...SCRIPTS, "content/settings/homepage.json", "content/settings/pages.json"].filter(f => fs.existsSync(f));
    for (const file of sources) {
      const text = fs.readFileSync(file, "utf8").replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "");
      const seen = new Set();
      const report = (kind, value, expected) => {
        const key = kind + value;
        if (seen.has(key)) return;
        seen.add(key);
        const where = { "content/settings/homepage.json": "Homepage settings (Pages CMS)", "content/settings/pages.json": "Page Titles & Descriptions (Pages CMS)" }[file] || file;
        const fix = file.startsWith("content/") ? "Update it in Pages CMS." : "Update the page text by hand.";
        add("WARNING", `${where} contains the ${kind} "${value}", which is not the ${kind} in Business Information (${expected}). ${fix}`);
      };
      for (const m of text.matchAll(/(?:\+?91[\s-]?)?\b([6-9]\d{4})\s?(\d{5})\b/g)) {
        const number = m[1] + m[2];
        if (number !== national && number !== waNational) report("phone number", m[0].trim(), settings.phone.display);
      }
      for (const m of text.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) {
        if (settings.email && m[0] !== settings.email && !/^(noreply|41898282)/.test(m[0])) report("email address", m[0], settings.email);
      }
      for (const m of text.matchAll(/https:\/\/maps\.app\.goo\.gl\/[\w-]+/g)) {
        if (settings.mapUrl && m[0] !== settings.mapUrl) report("Google Maps link", m[0], settings.mapUrl);
      }
      for (const m of text.matchAll(/(?:Rajasthan|राजस्थान)\s+(\d{6})/g)) {
        if (m[1] !== settings.postalCode) report("PIN code", m[1], settings.postalCode);
      }
      if (file.endsWith(".html")) {
        // Contact links in the page body should be marked so the build keeps them up to date.
        // Header, footer, homepage carousels and catalogue cards are generated from Business Information.
        const body = text.replace(/<header class="site-header">[\s\S]*?<\/header>|<footer class="site-footer">[\s\S]*?<\/footer>|<!-- kisan:(home-carousel-[12]|catalogue-cards) -->[\s\S]*?<!-- \/kisan:\1 -->/g, "");
        for (const tag of body.match(/<a\b[^>]*\shref="(?:tel:|https:\/\/wa\.me\/|mailto:|https:\/\/maps\.app\.goo\.gl\/)[^"]*"[^>]*>/g) || []) {
          if (!/data-kisan-href=/.test(tag)) add("WARNING", `${file} has a contact link that is not connected to Business Information, so it will not change when the settings change: ${tag.slice(0, 120)}`);
        }
      }
    }
  }

  // ---------------------------------------------------------------- homepage and page titles
  {
    const home = loadHomepage(), pages = loadPageSeo();
    for (const problem of homepageProblems(home, pages)) add("ERROR", `${problem} The build stops until it is fixed.`);
    if (home) {
      const noHindi = HOMEPAGE_SCHEMA.filter(([g, k]) => String(home[g]?.[k] || "").trim() && !String(home[g]?.[`${k}_hi`] || "").trim());
      if (noHindi.length) add("WARNING", `Homepage: ${noHindi.length} text(s) have no Hindi version, so Hindi mode shows English: ${noHindi.map(([g, k, l]) => `${GROUP_LABELS[g]} › ${l}`).join("; ")}.`);
      if (home.announcement?.show === true) {
        let updates = [];
        try { updates = readCollection("content/updates", { requirePublished: false }); } catch { /* reported above */ }
        if (!announcementUpdate(updates)) add("WARNING", "Homepage › Announcement Banner is switched on, but no published Store Update has \"Feature This Update\" on and an expiry date still to come, so no banner is shown.");
      }
      const products = readCollection("content/products", { requirePublished: false });
      for (const n of [1, 2]) for (const slug of home.products?.[`carousel_${n}_featured`] || []) {
        const p = products.find(x => String(x.slug || "").trim() === slug);
        if (p && !(p.available === true && isPublished(p))) add("WARNING", `Homepage › Products Section: the featured product "${p.name}" is not published or not available, so it is not shown in carousel ${n}.`);
      }
    }
    const seoChecks = [["Homepage", home?.seo], ...Object.entries(PAGE_KEYS).map(([file, key]) => [`Page Titles & Descriptions › ${PAGE_LABELS[key]}`, pages?.[key]])];
    for (const [label, v] of seoChecks) {
      if (!v) continue;
      const title = String(v.title || "").trim(), description = String(v.description || "").trim();
      if (title.length > 65) add("SEO WARNING", `${label}: the page title is ${title.length} characters; Google usually shows about 60.`);
      if (description.length > 160) add("SEO WARNING", `${label}: the meta description is ${description.length} characters; Google usually shows about 155.`);
    }
  }

  // ---------------------------------------------------------------- CMS configuration
  if (fs.existsSync(".pages.yml")) {
    for (const [, p] of fs.readFileSync(".pages.yml", "utf8").matchAll(/^\s+path:\s*["']?([^"'\s#]+)["']?\s*$/gm)) {
      // Only content entries use repository paths with a folder; image/media "path" options are bare names.
      if (!p.includes("/")) continue;
      if (!fs.existsSync(p)) add("WARNING", `The Pages CMS entry for "${p}" points to a file or folder that does not exist.`);
    }
    // Pages CMS reads an empty file as an empty object. A "list: true" file must
    // contain a JSON list, or Pages CMS cannot open it ("Something went wrong").
    for (const { label, path: file } of cmsListFiles(fs.readFileSync(".pages.yml", "utf8"))) {
      if (!fs.existsSync(file)) continue;
      const raw = fs.readFileSync(file, "utf8");
      if (!raw.trim()) {
        add("ERROR", `${file} is empty, so Pages CMS cannot open "${label}" (it shows "Something went wrong"). It must contain [] when there are no items. Fix it in GitHub: edit the file so it contains only [] and commit.`);
        continue;
      }
      try {
        if (!Array.isArray(JSON.parse(raw))) add("ERROR", `${file} must contain a list ([...]) for Pages CMS "${label}".`);
      } catch { /* invalid JSON is reported where the file is read */ }
    }
  }

  // ---------------------------------------------------------------- stale generated pages
  const expected = {
    products: new Set(namedProducts(products).map(productSlug)),
    schemes: publishedSlugs.schemes || null,
    astawan: publishedSlugs.astawan || null,
    blog: publishedSlugs.blog || null
  };
  for (const [dir, slugs] of Object.entries(expected)) {
    if (!slugs || !fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || slugs.has(entry.name)) continue;
      if (dir !== "products" && (entry.name === "category" || entry.name === "page")) continue;
      const page = `/${dir}/${entry.name}/`;
      if (isMovedPage(page)) continue; // forwards to its new address
      stale.push(page);
      add("STALE PAGE", `${page} is still on the website, but its ${dir === "products" ? "product" : "article"} no longer exists or is not published. It is not in the sitemap. Delete it only after approval.`);
    }
  }

  return { issues, stale, counts: {
    products: namedProducts(products).length,
    blogsPublished: expected.blog ? expected.blog.size : 0,
    schemesPublished: expected.schemes ? expected.schemes.size : 0,
    astawanPublished: expected.astawan ? expected.astawan.size : 0
  } };
}

/** Pages CMS entries that are a single file holding a list (type: file, list: true). */
/**
 * Pages CMS entries that are a single file holding a list (type: file, list: true).
 * Works at any indentation, so entries inside sidebar groups are found too.
 * An entry's own keys are the lines two spaces deeper than its "- name:" line;
 * fields (which have no "path" at that level) are not matched.
 */
export function cmsListFiles(yml) {
  const lines = yml.split("\n");
  const found = [];
  lines.forEach((line, i) => {
    const m = line.match(/^(\s*)- name: (\S+)/);
    if (!m) return;
    const keyIndent = m[1].length + 2;
    const own = {};
    for (let k = i + 1; k < lines.length; k++) {
      const l = lines[k];
      if (!l.trim() || /^\s*#/.test(l)) continue;
      const indent = l.match(/^\s*/)[0].length;
      if (indent < keyIndent) break;
      if (indent === keyIndent) {
        const kv = l.trim().match(/^(\w+):\s*(.*)$/);
        if (kv) own[kv[1]] = kv[2].replace(/^["']|["']$/g, "").replace(/\s+#.*$/, "").trim();
      }
    }
    if (own.type === "file" && own.list === "true" && own.path) found.push({ label: own.label || m[2], path: own.path });
  });
  return found;
}

const ORDER = ["ERROR", "STALE PAGE", "WARNING", "SEO WARNING", "NOTE"];

export function summaryMarkdown({ issues, counts }) {
  const count = level => issues.filter(i => i.level === level).length;
  const lines = [
    "## Content check",
    "",
    `Products: **${counts.products}** · Published blog articles: **${counts.blogsPublished}** · Published government schemes: **${counts.schemesPublished}** · Published Astawan articles: **${counts.astawanPublished}**`,
    "",
    "| Errors | Stale pages | Warnings | SEO warnings | Notes |",
    "|---:|---:|---:|---:|---:|",
    `| ${count("ERROR")} | ${count("STALE PAGE")} | ${count("WARNING")} | ${count("SEO WARNING")} | ${count("NOTE")} |`,
    ""
  ];
  for (const level of ORDER) {
    const list = issues.filter(i => i.level === level);
    if (!list.length) continue;
    lines.push(`<details${level === "ERROR" || level === "STALE PAGE" ? " open" : ""}><summary><strong>${level}</strong> (${list.length})</summary>`, "");
    for (const i of list) lines.push(`- ${i.message.replace(/\|/g, "\\|")}`);
    lines.push("", "</details>", "");
  }
  return lines.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const result = validate();
  const sorted = [...result.issues].sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level));
  for (const i of sorted) console.log(`${i.level}: ${i.message}`);
  const errors = result.issues.filter(i => i.level === "ERROR").length;
  console.log(`\nContent check: ${errors} error(s), ${result.stale.length} stale page(s), ` +
    `${result.issues.filter(i => i.level.endsWith("WARNING")).length} warning(s).` +
    (errors ? " The website build stops until the errors are fixed." : ""));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summaryMarkdown(result) + "\n");
  if (args.includes("--json")) fs.writeFileSync(args[args.indexOf("--json") + 1], JSON.stringify(result, null, 2) + "\n");
  if (args.includes("--strict") && errors) process.exitCode = 1;
}

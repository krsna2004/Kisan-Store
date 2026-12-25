// Articles: Buying Guides (blog) and Astawan local information.
//
//   content/blogs/*.json              CMS "Buying Guides"
//   content/astawan/*.json            CMS "Astawan Articles"
//   content/blog-categories/*.json    CMS "Blog Categories"
//   content/astawan-topics/*.json     CMS "Astawan Topics"
//   content/authors/*.json            CMS "Authors"
//
// Articles refer to their category/topic and author by slug (Pages CMS reference
// fields). resolveArticles() turns those back into names, so the indexes and pages
// keep showing names exactly as before.
import fs from "node:fs";
import path from "node:path";
import { readJsonFile, SLUG_PATTERN } from "./content.mjs";

export const AUTHORS_DIR = "content/authors";
export const ARTICLE_PAGE_SIZE = 12;
export const RESERVED_ARTICLE_SLUGS = new Set(["category", "page"]);
export const SECTIONS = {
  blog: { dir: "content/blogs", categoriesDir: "content/blog-categories", kind: "Blog article", categoryKind: "Blog category", urlPrefix: "/blog/" },
  schemes: { dir: "content/schemes", categoriesDir: "content/scheme-categories", kind: "Government scheme", categoryKind: "Scheme category", urlPrefix: "/schemes/" },
  astawan: { dir: "content/astawan", categoriesDir: "content/astawan-topics", kind: "Astawan article", categoryKind: "Astawan topic", urlPrefix: "/astawan/" }
};

// Astawan content types. The two marked needsSource must name a source with a link.
export const CONTENT_TYPES = [
  { value: "Original report", needsSource: false, en: "Original report", hi: "मूल रिपोर्ट", schema: "NewsArticle" },
  { value: "Interview or community update", needsSource: false, en: "Interview / community update", hi: "बातचीत / सामुदायिक जानकारी", schema: "NewsArticle" },
  { value: "Information guide", needsSource: false, en: "Information guide", hi: "जानकारी", schema: "Article" },
  { value: "Official announcement or government scheme", needsSource: true, en: "Official announcement", hi: "आधिकारिक सूचना", schema: "NewsArticle" },
  { value: "Based on other sources", needsSource: true, en: "Based on other sources", hi: "अन्य स्रोतों पर आधारित", schema: "Article" }
];
export const contentType = value => CONTENT_TYPES.find(t => t.value === value);

/** Sources that have a web link (http or https). */
export const sourceLinks = article => (Array.isArray(article.sources) ? article.sources : [])
  .filter(s => s && /^https?:\/\/\S+$/.test(String(s.url || "").trim()));

/** True when a URL points to an official Indian government portal (.gov.in or .nic.in). */
export function isOfficialGovUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || "").trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    return /^(?:.+\.)?(?:gov|nic)\.in$/i.test(u.hostname);
  } catch {
    return false;
  }
}

/** True when a source entry carries a YYYY-MM-DD checked date. */
export const hasCheckedDate = source => /^\d{4}-\d{2}-\d{2}$/.test(String(source?.checked || "").trim());

const blank = v => v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);

function readFolder(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort()
    .map(f => ({ ...readJsonFile(path.join(dir, f)), _file: path.join(dir, f) }));
}

export const readAuthors = () => readFolder(AUTHORS_DIR);
export const readCategories = section => readFolder(SECTIONS[section].categoriesDir);

/** True once the article lists exist (after `node scripts/migrate/articles.mjs --forward`). */
export const articleListsExist = () => fs.existsSync(AUTHORS_DIR) || fs.existsSync(SECTIONS.blog.categoriesDir) || fs.existsSync(SECTIONS.astawan.categoriesDir);

/** Tags may be stored as a list (CMS) or as comma-separated text (older entries). */
export function tagList(tags) {
  if (Array.isArray(tags)) return tags.map(t => String(t).trim()).filter(Boolean);
  return String(tags || "").split(",").map(t => t.trim()).filter(Boolean);
}

function indexBy(list, kind, problems) {
  const bySlug = new Map(), byName = new Map();
  for (const item of list) {
    const slug = String(item.slug || "").trim();
    if (!String(item.name || "").trim()) problems.push(`${kind} file ${item._file} has no name.`);
    if (!SLUG_PATTERN.test(slug)) problems.push(`${kind} "${item.name || item._file}" has an invalid short ID "${item.slug || ""}".`);
    else if (bySlug.has(slug)) problems.push(`${kind} "${item.name}" has the same short ID "${slug}" as "${bySlug.get(slug).name}".`);
    else bySlug.set(slug, item);
    if (item.name) byName.set(String(item.name).trim(), item);
  }
  return { bySlug, byName };
}

/**
 * All articles of a section (drafts included), with references resolved.
 * Returns { articles, problems, draftProblems, categories, authors }.
 *   problems       - stop the build (published articles, and the lists themselves):
 *                    a missing category/topic or author, a missing or invalid or
 *                    reserved or duplicate web address, schemes without official
 *                    .gov.in/.nic.in source + checked date, and (Astawan) official or
 *                    externally sourced articles without a source link + checked date
 *   draftProblems  - the same checks for drafts; reported, never block the build
 * Each article keeps all its stored fields; these are replaced by display values:
 *   category, category_hi  - names (from the category/topic)
 *   author                 - name (from Authors), or absent
 *   tags                   - list
 * and these are added: category_slug, author_slug, author_info, sourceFile.
 */
export function resolveArticles(section) {
  const conf = SECTIONS[section];
  const problems = [];
  const draftProblems = [];
  const lists = articleListsExist();
  const categories = readCategories(section);
  const authors = readAuthors();
  const cats = indexBy(categories, conf.categoryKind, problems);
  const auths = indexBy(authors, "Author", problems);

  const articles = [];
  if (!fs.existsSync(conf.dir)) return { articles, problems, draftProblems, categories, authors };
  for (const file of fs.readdirSync(conf.dir).filter(f => f.endsWith(".json")).sort()) {
    const raw = readJsonFile(path.join(conf.dir, file));
    const item = { ...raw, sourceFile: file };
    const label = `${conf.kind} "${String(raw.title || file).trim()}"`;
    const published = raw.status === "Published";
    const report = message => (published ? problems : draftProblems).push(message);

    if (!blank(raw.category)) {
      const value = String(raw.category).trim();
      const cat = cats.bySlug.get(value) || cats.byName.get(value);
      if (cat) {
        item.category = String(cat.name).trim();
        if (!blank(cat.name_hi)) item.category_hi = String(cat.name_hi).trim();
        item.category_slug = cat.slug;
      } else if (lists) {
        report(`${label} uses the ${conf.categoryKind.toLowerCase()} "${value}", which does not exist. Choose another one in the article, or add it again.`);
      }
    } else if (section === "schemes") {
      report(`${label} has no category. Choose a scheme category before publishing.`);
    }
    if (!blank(raw.author)) {
      const value = String(raw.author).trim();
      const author = auths.bySlug.get(value) || auths.byName.get(value);
      if (author) {
        item.author = String(author.name).trim();
        item.author_slug = author.slug;
        item.author_info = { name: String(author.name).trim(), role: String(author.role || "").trim(), bio: String(author.bio || "").trim() };
      } else if (lists) {
        report(`${label} uses the author "${value}", who is not in Authors. Choose an author in the article, or add the author again.`);
      } else {
        item.author = value; // before the migration: plain text
      }
    }
    if (raw.tags !== undefined) item.tags = tagList(raw.tags);

    if (section === "schemes") {
      const allSources = Array.isArray(raw.sources) ? raw.sources.filter(Boolean) : [];
      const linked = sourceLinks(raw);
      if (!linked.length) {
        report(`${label} has no official government source link (.gov.in or .nic.in). Add at least one official source link and Date Checked before publishing.`);
      } else {
        for (const s of allSources) {
          const url = String(s.url || "").trim();
          if (!url || !/^https?:\/\/\S+$/.test(url)) {
            report(`${label} has a source "${String(s.name || "unnamed").trim()}" without a valid https:// link. Every source on a government scheme must link to an official .gov.in or .nic.in portal.`);
          } else if (!isOfficialGovUrl(url)) {
            report(`${label} cites non-official source URL "${url}". Government schemes may only cite official .gov.in or .nic.in portals.`);
          } else if (!hasCheckedDate(s)) {
            report(`${label} cites "${url}" without a valid Date Checked (YYYY-MM-DD).`);
          }
        }
      }
    }

    if (section === "astawan" && !blank(raw.content_type)) {
      const type = contentType(raw.content_type);
      const linked = sourceLinks(raw);
      if (!type) report(`${label} has the content type "${raw.content_type}", which is not one of the choices in Pages CMS.`);
      else if (type.needsSource && !linked.length) {
        report(`${label} is marked "${type.value}" but has no source with a web link. Add the official notice or original source under Sources (name and link) before publishing.`);
      } else if (type.needsSource && !linked.every(hasCheckedDate)) {
        report(`${label} is marked "${type.value}" and has a source link, but is missing Date Checked (YYYY-MM-DD) under Sources.`);
      } else if (type.value === "Official announcement or government scheme" && !linked.some(s => isOfficialGovUrl(s.url))) {
        report(`${label} is marked "${type.value}" but does not cite an official .gov.in or .nic.in government portal.`);
      }
    }
    articles.push(item);
  }

  // Web addresses of published articles: present, valid, non-reserved and unique.
  const seen = new Map();
  for (const a of articles.filter(a => a.status === "Published")) {
    const label = `${conf.kind} "${String(a.title || a.sourceFile).trim()}"`;
    const slug = String(a.slug || "").trim();
    if (!String(a.title || "").trim()) problems.push(`${conf.kind} file ${a.sourceFile} is published but has no title.`);
    if (!slug) problems.push(`${label} is published but has no web address (SEO · Web Address).`);
    else if (!SLUG_PATTERN.test(slug)) problems.push(`${label} has an invalid web address "${a.slug}". Use lowercase letters, numbers and hyphens only.`);
    else if (RESERVED_ARTICLE_SLUGS.has(slug)) problems.push(`${label} uses reserved web address "${slug}". Choose a different slug.`);
    else if (seen.has(slug)) problems.push(`${label} has the same web address "${slug}" as "${seen.get(slug)}". Each article needs its own.`);
    else seen.set(slug, String(a.title || "").trim());
  }
  return { articles, problems, draftProblems, categories, authors };
}

/**
 * Published articles, newest first (same order as scripts/build-blog-index.mjs has always used).
 * requirePage: only articles that can have a page (slug and title present).
 */
export function publishedArticles(section, { requirePage = true } = {}) {
  const { articles, problems } = resolveArticles(section);
  const published = articles
    .filter(a => a.status === "Published" && (!requirePage || (String(a.slug || "").trim() && String(a.title || "").trim())))
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.title || "").localeCompare(a.title || ""));
  return { articles: published, problems };
}

/** The resolved article without the fields added for page building (for the JSON indexes). */
export function withoutHelperFields(article) {
  const { category_slug, author_slug, author_info, ...rest } = article;
  return rest;
}

/**
 * Trimmed article entry for list/search JSON indexes and paginated chunks.
 * Keeps only fields rendered on cards or matched in search so downloads stay lean.
 */
export function trimIndexEntry(article, { url = "", srcset = "", picture = null } = {}) {
  const entry = {
    slug: article.slug || "",
    status: article.status || "Published",
    title: String(article.title || "").trim()
  };
  if (url) entry.url = url;
  if (!blank(article.title_hi)) entry.title_hi = String(article.title_hi).trim();
  if (!blank(article.description)) entry.description = String(article.description).trim();
  if (!blank(article.description_hi)) entry.description_hi = String(article.description_hi).trim();
  if (!blank(article.category)) entry.category = String(article.category).trim();
  if (!blank(article.category_hi)) entry.category_hi = String(article.category_hi).trim();
  if (!blank(article.category_slug)) entry.category_slug = String(article.category_slug).trim();
  if (!blank(article.date)) entry.date = String(article.date).trim();
  if (!blank(article.author)) entry.author = String(article.author).trim();
  if (article.featured === true) entry.featured = true;
  if (Array.isArray(article.tags) && article.tags.length) entry.tags = article.tags;
  if (!blank(article.image)) entry.image = String(article.image).trim();
  if (!blank(article.image_alt)) entry.image_alt = String(article.image_alt).trim();
  if (srcset) entry.image_srcset = srcset;
  if (picture) {
    entry.image_avif = picture.avifSrcset;
    entry.image_webp = picture.webpSrcset;
    entry.image_w = picture.width;
    entry.image_h = picture.height;
  }
  return entry;
}

/** Write an array as compact single-line-per-entry JSON. */
export function writeCompactIndex(file, entries) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body = entries.length ? "[\n" + entries.map(e => JSON.stringify(e)).join(",\n") + "\n]\n" : "[]\n";
  fs.writeFileSync(file, body, "utf8");
}

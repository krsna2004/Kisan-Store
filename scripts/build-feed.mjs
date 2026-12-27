// Atom 1.0 feed (/feed.xml) for fast crawl discovery of published articles.
//
// Reads published buying guides, government schemes and Astawan updates only.
// Never emits wall-clock timestamps: <updated> comes strictly from the newest
// published article's updated_date or date, so consecutive builds are byte-identical.
import fs from "node:fs";
import { loadSettings } from "./lib/settings.mjs";
import { publishedArticles } from "./lib/articles.mjs";

const MAX_ENTRIES = 50;

const escapeXML = value => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&apos;");

const isoDate = value => {
  const s = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
};

const toRfc3339 = value => `${isoDate(value) || "2026-01-01"}T00:00:00Z`;

export function feedXml() {
  const settings = loadSettings();
  const site = settings.siteUrl;
  const items = [];
  for (const section of ["blog", "schemes", "astawan"]) {
    for (const post of publishedArticles(section).articles) {
      const updated = isoDate(post.updated_date) || isoDate(post.date) || "2026-01-01";
      const published = isoDate(post.date) || updated;
      items.push({
        section,
        slug: post.slug,
        title: String(post.title || "").trim(),
        url: `${site}/${section}/${post.slug}/`,
        published,
        updated,
        author: String(post.author || settings.name).trim(),
        category: String(post.category || section).trim(),
        summary: String(post.description || post.title || "").trim()
      });
    }
  }
  items.sort((a, b) =>
    b.updated.localeCompare(a.updated) ||
    a.section.localeCompare(b.section) ||
    a.slug.localeCompare(b.slug)
  );
  const capped = items.slice(0, MAX_ENTRIES);
  const newest = capped.length ? capped[0].updated : "2026-01-01";

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <id>${escapeXML(site)}/feed.xml</id>`,
    `  <title>${escapeXML(settings.name)}</title>`,
    `  <subtitle>${escapeXML(settings.description)}</subtitle>`,
    `  <link href="${escapeXML(site)}/feed.xml" rel="self" type="application/atom+xml"/>`,
    `  <link href="${escapeXML(site)}/" rel="alternate" type="text/html"/>`,
    `  <updated>${toRfc3339(newest)}</updated>`,
    ...capped.map(entry => [
      "  <entry>",
      `    <id>${escapeXML(entry.url)}</id>`,
      `    <title>${escapeXML(entry.title)}</title>`,
      `    <link href="${escapeXML(entry.url)}" rel="alternate" type="text/html"/>`,
      `    <published>${toRfc3339(entry.published)}</published>`,
      `    <updated>${toRfc3339(entry.updated)}</updated>`,
      `    <author><name>${escapeXML(entry.author)}</name></author>`,
      `    <category term="${escapeXML(entry.category)}"/>`,
      `    <summary>${escapeXML(entry.summary)}</summary>`,
      "  </entry>"
    ].join("\n")),
    "</feed>",
    ""
  ];
  return lines.join("\n");
}

export function writeFeed(file = "feed.xml") {
  const xml = feedXml();
  fs.writeFileSync(file, xml, "utf8");
  return xml;
}

if (import.meta.url === `file://${process.argv[1]}`) writeFeed();

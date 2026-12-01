
import fs from "node:fs";
import path from "node:path";
import { publishedArticles, withoutHelperFields } from "./lib/articles.mjs";

function readCollection(directory, options = {}) {
  const {
    requirePublished = true,
    excludeExpired = false,
    dateField = "date",
  } = options;

  if (!fs.existsSync(directory)) {
    fs.mkdirSync(directory, { recursive: true });
    return [];
  }

  return fs.readdirSync(directory)
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const fullPath = path.join(directory, file);
      let item;
      try {
        item = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      } catch (error) {
        throw new Error(`${fullPath} is not valid JSON (${error.message}).`);
      }
      return { ...item, sourceFile: file };
    })
    .filter((item) => !requirePublished || item.status === "Published")
    .filter((item) => {
      if (!excludeExpired || !item.expiry_date) return true;
      return item.expiry_date >= new Date().toISOString().slice(0, 10);
    })
    .sort((a, b) =>
      (b[dateField] || "").localeCompare(a[dateField] || "") ||
      (b.title || "").localeCompare(a.title || "")
    );
}

function writeIndex(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
  console.log(`Generated ${file}: ${data.length} entries`);
}

// sitemap.xml is written by scripts/build-sitemap.mjs (run by scripts/build.mjs).

// Blog articles come from scripts/lib/articles.mjs, which turns the category and
// author references (Pages CMS pickers) back into names, as the website expects.
const { articles: publishedBlogs, problems } = publishedArticles("blog", { requirePage: false });
if (problems.length) {
  throw new Error("Blog articles have problems that must be fixed in Pages CMS:\n  " + problems.join("\n  "));
}
const blogs = publishedBlogs.map(withoutHelperFields);

writeIndex("content/blog-index.json", blogs);

writeIndex(
  "content/updates-index.json",
  readCollection("content/updates", {
    excludeExpired: true,
  })
);

writeIndex(
  "content/media-index.json",
  readCollection("content/media")
);


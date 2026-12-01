// Writes the shared header and footer (scripts/site-layout.mjs) into every
// hand-written HTML page and marks the correct navigation item as current.
//
// Usage:  node scripts/sync-layout.mjs
//
// Generated pages (products/**, astawan/**) are rebuilt by their own
// generators, which import the same layout module.
import fs from "node:fs";
import { applyLayout } from "./site-layout.mjs";

// page file -> navigation key marked with aria-current="page"
const PAGES = {
  "index.html": "home",
  "products.html": "products",
  "trade-partners.html": "trade-partners",
  "blog.html": "blog",
  "blog-post.html": "blog",
  "astawan.html": "astawan",
  "media.html": "media",
  "updates.html": "updates",
  "contact.html": "contact",
  "reviews.html": "reviews",
  "privacy.html": ""
};

let changed = 0;

for (const [file, active] of Object.entries(PAGES)) {
  const before = fs.readFileSync(file, "utf8");
  const after = applyLayout(before, active);

  if (after !== before) {
    fs.writeFileSync(file, after, "utf8");
    changed += 1;
    console.log(`Updated layout: ${file}`);
  }
}

console.log(`Layout sync complete (${changed} file(s) changed).`);

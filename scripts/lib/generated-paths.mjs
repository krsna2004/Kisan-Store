// Every file or folder the build is allowed to write. The GitHub workflow
// commits only these paths, and fails if the build changed anything else.
export const GENERATED_PATHS = [
  "content/blog-index.json",
  "content/blog-home.json",
  "content/blog-pages/",
  "content/schemes-index.json",
  "content/schemes-pages/",
  "content/astawan-pages/",
  "content/updates-index.json",
  "content/media-index.json",
  "content/gallery-albums.json",
  "content/products-index.json",
  "content/products.json",
  "feeds/chatgpt-products.csv",
  "feeds/chatgpt-products-report.json",
  "content/product-pages/",
  "content/astawan-index.json",
  "content/brands.json",
  "products/",
  "schemes/",
  "astawan/",
  "blog/",
  "hi/",
  "sitemap.xml",
  "robots.txt",
  "feed.xml",
  "llms.txt",
  "llms-full.txt",
  "content/reports/",
  "assets/resized/",
  // Hand-written pages and scripts: the build only rewrites the parts that come
  // from content/settings/ (see scripts/apply-settings.mjs).
  "index.html",
  "products.html",
  "trade-partners.html",
  "blog.html",
  "blog-post.html",
  "schemes.html",
  "astawan.html",
  "media.html",
  "updates.html",
  "contact.html",
  "reviews.html",
  "about.html",
  "privacy.html",
  "404.html",
  "home.js",
  "products-catalog.js",
  "trade-partners.js",
  "contact.js",
  "customer-popup.js"
];

/** True when a repository-relative path is inside the generated set. */
export function isGenerated(file) {
  return GENERATED_PATHS.some(p => (p.endsWith("/") ? file.startsWith(p) : file === p));
}

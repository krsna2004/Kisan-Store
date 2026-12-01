// Every file or folder the build is allowed to write. The GitHub workflow
// commits only these paths, and fails if the build changed anything else.
export const GENERATED_PATHS = [
  "content/blog-index.json",
  "content/updates-index.json",
  "content/media-index.json",
  "content/products-index.json",
  "content/product-pages/",
  "content/astawan-index.json",
  "content/brands.json",
  "products/",
  "astawan/",
  "sitemap.xml"
];

/** True when a repository-relative path is inside the generated set. */
export function isGenerated(file) {
  return GENERATED_PATHS.some(p => (p.endsWith("/") ? file.startsWith(p) : file === p));
}

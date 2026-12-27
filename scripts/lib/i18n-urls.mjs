// Bilingual English <-> Hindi URL registry for The Kisan Store.
//
// A Hindi page (/hi/...) is generated ONLY when verified, complete Hindi text exists:
//   - Static hubs (home, products, blog, schemes, astawan, contact, about)
//   - Product categories with name_hi and >= 1 published product
//   - Blog/scheme categories with name_hi and >= 1 published article having Hindi title/body
//   - Products with non-empty name_hi AND description_hi
//   - Articles (blog, schemes, astawan) with title_hi AND complete Hindi body (hindiStatus === "complete")
//
// Nothing is ever machine-translated.
import { publishedArticles, readCategories } from "./articles.mjs";
import { resolveCatalogue, catalogueExists, isPublished } from "./catalogue.mjs";
import { readProducts, namedProducts, productSlug } from "./content.mjs";
import { hindiStatus } from "./article-page.mjs";

const str = v => (v === undefined || v === null ? "" : String(v).trim());
const hasDevanagari = v => /[\u0900-\u097F]/.test(String(v || ""));

export const STATIC_PAIRS = [
  { key: "home", en: "/", hi: "/hi/", file: "index.html" },
  { key: "products", en: "/products.html", hi: "/hi/products/", file: "products.html", mirrorFiles: ["products/index.html"] },
  { key: "blog", en: "/blog.html", hi: "/hi/blog/", file: "blog.html", mirrorFiles: ["blog/index.html"] },
  { key: "schemes", en: "/schemes/", hi: "/hi/schemes/", file: "schemes/index.html", mirrorFiles: ["schemes.html"] },
  { key: "astawan", en: "/astawan/", hi: "/hi/astawan/", file: "astawan/index.html", mirrorFiles: ["astawan.html"] },
  { key: "contact", en: "/contact.html", hi: "/hi/contact/", file: "contact.html" },
  { key: "about", en: "/about.html", hi: "/hi/about/", file: "about.html" }
];

const lastmodOf = article => {
  const value = String(article?.updated_date || article?.date || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
};

const maxDate = list => list.map(lastmodOf).filter(Boolean).sort().pop() || "";

/**
 * Compute every active EN <-> HI URL pair from current content.
 * Returns { pairs, enToHi, hiToEn }.
 * Each pair: { kind, en, hi, file, section?, slug?, lastmod?, image?, titleHi?, descHi?, data? }
 */
export function bilingualPairs() {
  const pairs = [];
  const publishedBySection = {
    blog: publishedArticles("blog").articles,
    schemes: publishedArticles("schemes").articles,
    astawan: publishedArticles("astawan").articles
  };
  const allDates = [
    ...publishedBySection.blog,
    ...publishedBySection.schemes,
    ...publishedBySection.astawan
  ];

  // 1. Static/hub pairs
  for (const s of STATIC_PAIRS) {
    let lastmod = "";
    if (s.key === "blog") lastmod = maxDate(publishedBySection.blog);
    else if (s.key === "schemes") lastmod = maxDate(publishedBySection.schemes);
    else if (s.key === "astawan") lastmod = maxDate(publishedBySection.astawan);
    else if (s.key === "home") lastmod = maxDate(allDates);
    pairs.push({ kind: "static", ...s, lastmod });
  }

  // 2. Product categories (when category has name_hi and >= 1 published product)
  const products = catalogueExists() ? resolveCatalogue().products : namedProducts(readProducts());
  const rawCats = catalogueExists() ? resolveCatalogue().categories : [];
  const catByName = new Map(rawCats.map(c => [str(c.name), c]));
  const publishedCatSlugs = new Set();
  if (catalogueExists()) {
    for (const e of resolveCatalogue().entries) {
      if (isPublished(e) && str(e.category)) publishedCatSlugs.add(str(e.category));
    }
  } else {
    for (const p of products) {
      const c = catByName.get(str(p.category));
      if (c && str(c.slug)) publishedCatSlugs.add(str(c.slug));
    }
  }
  for (const cat of rawCats) {
    const slug = str(cat.slug);
    if (!slug || !publishedCatSlugs.has(slug)) continue;
    if (!str(cat.name_hi) || !hasDevanagari(cat.name_hi)) continue;
    pairs.push({
      kind: "product-category",
      en: `/products/category/${slug}/`,
      hi: `/hi/products/category/${slug}/`,
      file: `products/category/${slug}/index.html`,
      slug,
      data: cat
    });
  }

  // 3. Products (only when name_hi AND description_hi exist)
  for (const p of products) {
    const slug = productSlug(p);
    if (!slug) continue;
    if (!str(p.name_hi) || !str(p.description_hi) || !hasDevanagari(p.name_hi)) continue;
    pairs.push({
      kind: "product",
      en: `/products/${slug}/`,
      hi: `/hi/products/${slug}/`,
      file: `products/${slug}/index.html`,
      slug,
      image: str(p.image),
      data: p
    });
  }

  // 4. Blog & scheme category pairs
  for (const section of ["blog", "schemes"]) {
    const list = publishedBySection[section];
    const cats = readCategories(section);
    for (const cat of cats) {
      const slug = str(cat.slug);
      const matching = list.filter(a => a.category_slug === slug);
      if (!slug || !matching.length) continue;
      if (!str(cat.name_hi) || !hasDevanagari(cat.name_hi)) continue;
      const hasHindiArticle = matching.some(a =>
        hindiStatus(a) === "complete" || (str(a.title_hi) && str(a.description_hi) && hasDevanagari(a.title_hi))
      );
      if (!hasHindiArticle) continue;
      pairs.push({
        kind: `${section}-category`,
        section,
        en: `/${section}/category/${slug}/`,
        hi: `/hi/${section}/category/${slug}/`,
        file: `${section}/category/${slug}/index.html`,
        slug,
        lastmod: maxDate(matching),
        data: cat
      });
    }
  }

  // 5. Article pairs (complete Hindi body + Hindi title only)
  for (const section of ["blog", "schemes", "astawan"]) {
    for (const a of publishedBySection[section]) {
      if (!str(a.slug)) continue;
      if (!str(a.title_hi) || !hasDevanagari(a.title_hi)) continue;
      if (hindiStatus(a) !== "complete") continue;
      pairs.push({
        kind: "article",
        section,
        en: `/${section}/${a.slug}/`,
        hi: `/hi/${section}/${a.slug}/`,
        file: `${section}/${a.slug}/index.html`,
        slug: a.slug,
        lastmod: lastmodOf(a),
        image: str(a.image),
        data: a
      });
    }
  }

  const enToHi = new Map();
  const hiToEn = new Map();
  for (const pair of pairs) {
    enToHi.set(pair.en, pair.hi);
    hiToEn.set(pair.hi, pair.en);
  }
  return { pairs, enToHi, hiToEn };
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Bidirectional hreflang <link> tags for a paired English/Hindi page. */
export function hreflangTags(siteUrl, enPath, hiPath) {
  if (!enPath || !hiPath) return "";
  const enUrl = esc(`${siteUrl}${enPath}`);
  const hiUrl = esc(`${siteUrl}${hiPath}`);
  return [
    `<link rel="alternate" hreflang="en-IN" href="${enUrl}">`,
    `<link rel="alternate" hreflang="hi-IN" href="${hiUrl}">`,
    `<link rel="alternate" hreflang="x-default" href="${enUrl}">`
  ].join("\n");
}

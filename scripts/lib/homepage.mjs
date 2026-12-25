// Homepage and page-title settings (Phase 6).
//
//   content/settings/homepage.json   CMS "Homepage": texts (English + Hindi), SEO and
//                                     sharing, carousel categories/featured items,
//                                     announcement banner
//   content/settings/pages.json      CMS "Page Titles & Descriptions": <title>, meta
//                                     description and share text of the other pages
//
// HOMEPAGE_SCHEMA is the single list of homepage texts. It is used by the build
// (scripts/apply-settings.mjs), the migration (scripts/migrate/homepage.mjs), the
// content check and the tests. A text field "x" is stored as x (English) and
// x_hi (Hindi, optional); in index.html the element carries
// data-kisan-home="group.x".
import fs from "node:fs";
import { readJsonFile, storeToday } from "./content.mjs";

export const HOMEPAGE_FILE = "content/settings/homepage.json";
export const PAGES_FILE = "content/settings/pages.json";

// [group, key, label, kind]; kind: "line" (short) or "text" (paragraph).
export const HOMEPAGE_SCHEMA = [
  ["hero", "eyebrow", "Small label above the heading", "line"],
  ["hero", "heading", "Main heading (H1)", "line"],
  ["hero", "intro", "Intro text", "text"],
  ["hero", "button", "Main button label", "line"],
  ["hero", "whatsapp_button", "WhatsApp button label", "line"],
  ["hero", "note", "Small note under the buttons", "text"],
  ["hero", "badge_top", "Photo badge (top)", "line"],
  ["hero", "name_kicker", "Photo card: small label", "line"],
  ["hero", "name_text", "Photo card: text", "line"],
  ["hero", "badge_bottom", "Photo badge (bottom)", "line"],
  ["trust", "item_1_title", "Point 1: title", "line"],
  ["trust", "item_1_text", "Point 1: text", "line"],
  ["trust", "item_2_title", "Point 2: title (the address below comes from Business Information)", "line"],
  ["trust", "item_3_title", "Point 3: title (the hours below come from Business Information)", "line"],
  ["products", "eyebrow", "Small label above the heading", "line"],
  ["products", "heading", "Heading", "line"],
  ["products", "intro", "Intro text", "text"],
  ["products", "carousel_1_heading", "First carousel: heading", "line"],
  ["products", "carousel_1_button", "First carousel: button label", "line"],
  ["products", "carousel_2_heading", "Second carousel: heading", "line"],
  ["products", "carousel_2_button", "Second carousel: button label", "line"],
  ["brands", "heading", "Heading", "line"],
  ["brands", "subtitle", "Text under the heading", "line"],
  ["reviews", "eyebrow", "Small label above the heading", "line"],
  ["reviews", "heading", "Heading", "line"],
  ["reviews", "intro", "Intro text", "text"],
  ["reviews", "write_prompt", "Text above \"Write a Review\"", "line"],
  ["help", "eyebrow", "Small label above the heading", "line"],
  ["help", "heading", "Heading", "line"],
  ["help", "text", "Text", "text"],
  ["help", "point_1", "Checklist point 1", "line"],
  ["help", "point_2", "Checklist point 2", "line"],
  ["help", "point_3", "Checklist point 3", "line"],
  ["help", "button_1", "Button 1 label (Contact page)", "line"],
  ["help", "button_2", "Button 2 label (Trade Partners page)", "line"],
  ["trade", "eyebrow", "Small label above the heading", "line"],
  ["trade", "heading", "Heading", "line"],
  ["trade", "text", "Text", "text"],
  ["trade", "link", "Link label (Trade Partners page)", "line"],
  ["more", "eyebrow", "Small label above the heading", "line"],
  ["more", "heading", "Heading", "line"],
  ["more", "intro", "Intro text", "text"],
  ["more", "guides_kicker", "Guides card: small label", "line"],
  ["more", "guides_heading", "Guides card: heading", "line"],
  ["more", "guides_text", "Guides card: text", "text"],
  ["more", "guides_link", "Guides card: link label", "line"],
  ["more", "gallery_kicker", "Gallery card: small label", "line"],
  ["more", "gallery_heading", "Gallery card: heading", "line"],
  ["more", "gallery_text", "Gallery card: text", "text"],
  ["more", "gallery_link", "Gallery card: link label", "line"],
  ["more", "updates_kicker", "Updates card: small label", "line"],
  ["more", "updates_heading", "Updates card: heading", "line"],
  ["more", "updates_text", "Updates card: text", "text"],
  ["more", "updates_link", "Updates card: link label", "line"],
  ["guides", "eyebrow", "Small label above the heading", "line"],
  ["guides", "heading", "Heading", "line"],
  ["guides", "intro", "Intro text", "text"],
  ["guides", "button", "Button label (all guides)", "line"],
  ["location", "eyebrow", "Small label above the heading", "line"],
  ["location", "heading", "Heading", "line"],
  ["location", "text", "Text", "text"],
  ["location", "button_1", "Button 1 label (Contact page)", "line"],
  ["location", "button_2", "Button 2 label (WhatsApp)", "line"],
  ["location", "map_heading", "Map card: heading", "line"],
  ["location", "map_text", "Map card: text", "text"],
  ["location", "map_link", "Map card: link label", "line"],
  ["cta", "eyebrow", "Small label above the heading", "line"],
  ["cta", "heading", "Heading", "line"],
  ["cta", "text", "Text", "text"],
  ["cta", "button", "Button label (Contact page)", "line"],
  ["cta", "whatsapp_button", "WhatsApp button label", "line"]
];

export const GROUP_LABELS = {
  seo: "Google & Sharing",
  announcement: "Announcement Banner",
  hero: "Top of the Page (Hero)",
  trust: "Three Points Under the Hero",
  products: "Products Section",
  brands: "Top Brands Section",
  reviews: "Customer Reviews Section",
  help: "\"A Real Local Store\" Panel",
  trade: "Trade Partners Panel",
  more: "\"More from The Kisan Store\" Cards",
  guides: "Buying Guides Section",
  location: "Visit Our Shop Section",
  cta: "Bottom Call to Action"
};

// Pages the hero's main button may link to (a choice list in the CMS, not free text).
export const HERO_LINKS = ["products.html", "contact.html", "trade-partners.html", "blog.html", "schemes/", "astawan/", "media.html", "updates.html", "reviews.html"];

// Hand-written pages whose title and description come from pages.json.
export const PAGE_KEYS = {
  "products.html": "products",
  "trade-partners.html": "trade_partners",
  "blog.html": "blog",
  "schemes.html": "schemes",
  "astawan.html": "astawan",
  "media.html": "gallery",
  "updates.html": "updates",
  "contact.html": "contact",
  "reviews.html": "reviews",
  "about.html": "about",
  "privacy.html": "privacy"
};
export const PAGE_LABELS = {
  products: "Products page", trade_partners: "Trade Partners page", blog: "Buying Guides list",
  schemes: "Government Schemes page", astawan: "Astawan page", gallery: "Gallery page", updates: "Store Updates page",
  contact: "Contact page", reviews: "Reviews page", about: "About page", privacy: "Privacy page"
};

const str = v => (v === undefined || v === null ? "" : String(v).trim());

export const loadHomepage = (file = HOMEPAGE_FILE) => (fs.existsSync(file) ? readJsonFile(file) : null);
export const loadPageSeo = (file = PAGES_FILE) => (fs.existsSync(file) ? readJsonFile(file) : null);

/** { en, hi } of a homepage text; Hindi falls back to English (as the hand-written page did). */
export function homeText(home, group, key) {
  const g = home?.[group] || {};
  const en = str(g[key]);
  return { en, hi: str(g[`${key}_hi`]) || en };
}

const SLUGS = dir => new Set(fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(".json")).map(f => str(readJsonFile(`${dir}/${f}`).slug)) : []);

/**
 * Problems that stop the build (missing English text, unknown references).
 * Warnings are reported by the content check.
 */
export function homepageProblems(home, pages) {
  const problems = [];
  if (home) {
    for (const [group, key, label] of HOMEPAGE_SCHEMA) {
      if (!str(home[group]?.[key])) problems.push(`Homepage › ${GROUP_LABELS[group]} › ${label}: the English text is empty.`);
    }
    for (const field of ["title", "description"]) if (!str(home.seo?.[field])) problems.push(`Homepage › ${GROUP_LABELS.seo}: the ${field === "title" ? "page title" : "meta description"} is empty.`);
    if (home.seo?.share_image && !fs.existsSync(str(home.seo.share_image).replace(/^\/+/, ""))) problems.push(`Homepage › ${GROUP_LABELS.seo}: the share image ${home.seo.share_image} does not exist.`);
    if (!HERO_LINKS.includes(str(home.hero?.button_link))) problems.push(`Homepage › ${GROUP_LABELS.hero}: the main button link "${str(home.hero?.button_link)}" is not one of the site pages.`);
    const categories = SLUGS("content/categories"), products = SLUGS("content/products"), guides = SLUGS("content/blogs");
    for (const n of [1, 2]) {
      const c = home.products?.[`carousel_${n}_categories`] || [];
      if (!Array.isArray(c) || !c.length) problems.push(`Homepage › Products Section: carousel ${n} has no category. Choose at least one.`);
      for (const slug of c) if (!categories.has(slug)) problems.push(`Homepage › Products Section: carousel ${n} uses the category "${slug}", which no longer exists.`);
      for (const slug of home.products?.[`carousel_${n}_featured`] || []) if (!products.has(slug)) problems.push(`Homepage › Products Section: carousel ${n} features the product "${slug}", which no longer exists.`);
    }
    for (const slug of home.guides?.featured || []) if (!guides.has(slug)) problems.push(`Homepage › Buying Guides Section: the featured guide "${slug}" no longer exists.`);
  }
  if (pages) {
    for (const [file, key] of Object.entries(PAGE_KEYS)) {
      for (const field of ["title", "description"]) if (!str(pages[key]?.[field])) problems.push(`Page Titles & Descriptions › ${PAGE_LABELS[key]}: the ${field} is empty (${file}).`);
    }
  }
  return problems;
}

// ------------------------------------------------------------------ homepage selections
/** Featured products first (in the chosen order), then the carousel's categories; at most 10. */
export function carouselProducts(products, categoryNames, featured) {
  const available = p => p && p.name && (p.available === true || p.available === "true");
  const bySlug = new Map(products.map(p => [p.slug, p]));
  const picked = featured.map(s => bySlug.get(s)).filter(available);
  const rest = products.filter(p => available(p) && categoryNames.includes(p.category) && !picked.includes(p));
  return [...picked, ...rest].slice(0, 10);
}

/** Featured guides first (in the chosen order), then the newest; 8 in total. */
export function carouselGuides(posts, featured) {
  const ok = p => p && p.status === "Published" && p.slug && p.title;
  const bySlug = new Map(posts.map(p => [p.slug, p]));
  const picked = featured.map(s => bySlug.get(s)).filter(ok);
  return [...picked, ...posts.filter(p => ok(p) && !picked.includes(p))].slice(0, 8);
}

/** The newest featured, published Store Update that has not expired (or null). */
export function announcementUpdate(updates, day = storeToday()) {
  return updates
    .filter(u => u.status === "Published" && u.featured === true && (!u.expiry_date || u.expiry_date >= day))
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))[0] || null;
}

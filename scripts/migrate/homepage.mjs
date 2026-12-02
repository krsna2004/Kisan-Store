// One-time migration: homepage texts and page titles to Pages CMS (Phase 6).
//
//   node scripts/migrate/homepage.mjs --check     forward in a temporary copy, then
//                                                 build there and compare the text of
//                                                 every page with the original
//   node scripts/migrate/homepage.mjs --forward   write the settings and bindings
//   node scripts/migrate/homepage.mjs --reverse   remove the bindings (rollback)
//
// Forward:
//   - content/settings/homepage.json: every homepage text exactly as it is in
//     index.html today (English from data-en, Hindi from data-hi; Hindi left
//     empty where the page has none), SEO and share tags from the <head>,
//     carousel categories that reproduce today's automatic choice, no featured
//     items, announcement off
//   - content/settings/pages.json: <title>, description and share text of each
//     other page, exactly as today
//   - index.html: data-kisan-home="group.key" on each text element; buttons with
//     an arrow get their label wrapped in a <span> so a language switch no longer
//     deletes the arrow (owner approved); marker regions for the carousels and the
//     announcement banner
// Nothing else in the pages changes.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { HOMEPAGE_FILE, PAGES_FILE, HOMEPAGE_SCHEMA, PAGE_KEYS } from "../lib/homepage.mjs";

const ROOT = process.cwd();
const decode = s => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Each schema entry -> the start of its current data-en text in index.html (unique).
const FIND = {
  "hero.eyebrow": "Your local hardware & sanitary store",
  "hero.heading": "Hardware & Sanitary Shop in Kumher",
  "hero.intro": "Welcome to Kisan Hardware & Sanitary Store.",
  "hero.button": "Explore Products",
  "hero.whatsapp_button": "Ask on WhatsApp",
  "hero.note": "Product catalogue only.",
  "hero.badge_top": "Local shop. Personal service.",
  "hero.name_kicker": "YOUR LOCAL HARDWARE PARTNER",
  "hero.name_text": "Here to help with your next project.",
  "hero.badge_bottom": "Open every day",
  "trust.item_1_title": "Local, personal service",
  "trust.item_1_text": "Speak to the shop about what you need",
  "trust.item_2_title": "Easy-to-find location",
  "trust.item_3_title": "Open 7 days a week",
  "products.eyebrow": "Explore the catalogue",
  "products.heading": "Products for home, repair & construction",
  "products.intro": "Browse products added through our catalogue.",
  "products.carousel_1_heading": "Hardware essentials",
  "products.carousel_1_button": "View all products",
  "products.carousel_2_heading": "Sanitary & plumbing",
  "products.carousel_2_button": "Explore sanitary & plumbing",
  "reviews.eyebrow": "CUSTOMER FEEDBACK",
  "reviews.heading": "What Our Customers Say",
  "reviews.intro": "Read genuine experiences shared by customers",
  "reviews.write_prompt": "Purchased from Kisan Store?",
  "help.eyebrow": "A real local store",
  "help.heading": "Personal help for your next repair",
  "help.text": "Choosing hardware and plumbing products can mean",
  "help.point_1": "Ask about product sizes, brands and availability.",
  "help.point_2": "Check store details and opening hours",
  "help.point_3": "Contact us directly by WhatsApp",
  "help.button_1": "Contact the Store",
  "help.button_2": "Trade Partner Enquiry",
  "trade.eyebrow": "For builders & local businesses",
  "trade.heading": "Interested in working with Kisan Store?",
  "trade.text": "Our Trade Partners page is the place",
  "trade.link": "Explore the Trade Partners programme",
  "more.eyebrow": "More from Kisan Store",
  "more.heading": "Guides, gallery & store updates",
  "more.intro": "Explore the other sections of our website",
  "more.guides_kicker": "Learn before you buy",
  "more.guides_heading": "Hardware & Plumbing Buying Guides",
  "more.guides_text": "Read practical articles about choosing plumbing pipes",
  "more.guides_link": "Read buying guides",
  "more.gallery_kicker": "A look around the store",
  "more.gallery_heading": "Store & Product Gallery",
  "more.gallery_text": "Visit the gallery to see photos and videos",
  "more.gallery_link": "View the gallery",
  "more.updates_kicker": "Stay informed",
  "more.updates_heading": "Store Updates & Opening Hours",
  "more.updates_text": "Check the updates page for regular opening hours",
  "more.updates_link": "See store updates",
  "guides.eyebrow": "Helpful advice",
  "guides.heading": "Latest buying guides & tips",
  "guides.intro": "Practical guidance for choosing hardware, plumbing",
  "guides.button": "More blogs & guides",
  "location.eyebrow": "Visit our shop",
  "location.heading": "Find Kisan Hardware & Sanitary Store in Astawan",
  "location.text": "We are located on RJ SH 44",
  "location.button_1": "Contact & Directions",
  "location.button_2": "WhatsApp the Shop",
  "location.map_heading": "Planning a visit?",
  "location.map_text": "Open a map search for the shop",
  "location.map_link": "Find the shop on Google Maps",
  "cta.eyebrow": "NEED HELP FINDING A PRODUCT?",
  "cta.heading": "Tell us what you need.",
  "cta.text": "Contact Kisan Store to ask about product availability",
  "cta.button": "Send an Enquiry",
  "cta.whatsapp_button": "Chat on WhatsApp"
};
// Elements that have no data-en today (English in both languages): found by markup.
const PLAIN = {
  "brands.heading": /(<h2 id="top-brands-title")(>)([^<]*)(<\/h2>)/,
  "brands.subtitle": /(<p class="top-brands-subtitle")(>)([^<]*)(<\/p>)/
};
// Today's automatic carousel choice (home.js isHardware / isPlumbingSanitary) as category slugs.
const CAROUSEL_CATEGORIES = { 1: ["hardware", "paint", "tools"], 2: ["sanitary", "plumbing"] };
const MARKERS = [
  ["hardware-carousel", "home-carousel-1"],
  ["plumbing-carousel", "home-carousel-2"],
  ["blog-carousel", "home-guides"]
];

const read = (root, f) => fs.readFileSync(path.join(root, f), "utf8");
const write = (root, f, s) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), s, "utf8"); };
const metaContent = (head, re) => { const m = head.match(re); return m ? decode(m[1]) : ""; };

function headValues(html) {
  const head = html.slice(0, html.indexOf("</head>"));
  return {
    title: metaContent(head, /<title>([^<]*)<\/title>/),
    description: metaContent(head, /<meta name="description" content="([^"]*)"/),
    og_title: metaContent(head, /<meta property="og:title" content="([^"]*)"/),
    og_description: metaContent(head, /<meta property="og:description" content="([^"]*)"/),
    og_image: metaContent(head, /<meta property="og:image" content="([^"]*)"/),
    og_image_alt: metaContent(head, /<meta property="og:image:alt" content="([^"]*)"/)
  };
}

/** Find the element whose data-en starts with `prefix`; returns the regex match. */
function findElement(html, prefix, key) {
  const re = new RegExp(`<(\\w+)((?:\\s[^>]*?)?)\\sdata-en="(${reEsc(prefix)}[^"]*)"(\\s*)data-hi="([^"]*)"([^>]*)>([\\s\\S]*?)<\\/\\1>`, "g");
  const found = [...html.matchAll(re)];
  if (found.length !== 1) throw new Error(`index.html: ${key}: expected 1 element starting "${prefix}", found ${found.length}. Stopping.`);
  return found[0];
}

export function forward(root = ROOT) {
  if (fs.existsSync(path.join(root, HOMEPAGE_FILE))) throw new Error(`${HOMEPAGE_FILE} already exists: the migration has already run.`);
  let html = read(root, "index.html");
  const home = {};
  const set = (group, key, en, hi) => {
    home[group] = home[group] || {};
    home[group][key] = en;
    home[group][`${key}_hi`] = hi && hi !== en ? hi : "";
  };

  for (const [group, key] of HOMEPAGE_SCHEMA) {
    const id = `${group}.${key}`;
    if (PLAIN[id]) {
      const m = html.match(PLAIN[id]);
      if (!m) throw new Error(`index.html: ${id} not found. Stopping.`);
      const en = decode(m[3].trim());
      set(group, key, en, "");
      html = html.replace(PLAIN[id], (all, open, close, inner, end) => `${open} data-kisan-home="${id}" data-en="${m[3].trim()}" data-hi="${m[3].trim()}"${close}${inner}${end}`);
      continue;
    }
    const m = findElement(html, FIND[id], id);
    const [whole, tag, before, en, ws, hi, after, inner] = m;
    set(group, key, decode(en), decode(hi));
    let replacement;
    const arrow = inner.match(/^([^<]*?)(\s*)(<span aria-hidden="true">[^<]*<\/span>)(\s*)$/);
    if (/</.test(inner) && !arrow) throw new Error(`index.html: ${id} contains markup that is not a label + arrow. Stopping.`);
    if (arrow) {
      // <a … data-en data-hi>Label <span>→</span></a>  ->  <a …><span data-kisan-home … data-en data-hi>Label</span> <span>→</span></a>
      replacement = `<${tag}${before}${after}><span data-kisan-home="${id}" data-en="${en}"${ws || " "}data-hi="${hi}">${arrow[1]}</span>${arrow[2]}${arrow[3]}${arrow[4]}</${tag}>`;
    } else {
      replacement = `<${tag}${before} data-kisan-home="${id}" data-en="${en}"${ws}data-hi="${hi}"${after}>${inner}</${tag}>`;
    }
    html = html.replace(whole, replacement);
  }

  // Hero button link and owner photo description.
  html = html.replace(/<a class="button button-primary" href="products.html"(?=>\s*<span data-kisan-home="hero\.button")/, '<a class="button button-primary" data-kisan-home-href="hero.button_link" href="products.html"');
  if (!/data-kisan-home-href="hero.button_link"/.test(html)) throw new Error("index.html: hero button link not found. Stopping.");
  const photo = html.match(/<img src="owner.png" alt="([^"]*)"/);
  if (!photo) throw new Error("index.html: owner photo not found. Stopping.");
  html = html.replace('<img src="owner.png" alt=', '<img src="owner.png" data-kisan-home-alt="hero.photo_alt" alt=');
  home.hero.button_link = "products.html";
  home.hero.photo_alt = decode(photo[1]);

  // Marker regions: carousels (pre-rendered by scripts/build-homepage.mjs) and the banner.
  for (const [id, name] of MARKERS) {
    const re = new RegExp(`(<div class="[^"]*" id="${id}"[^>]*>)([\\s\\S]*?)(</div>)`);
    if (!re.test(html)) throw new Error(`index.html: #${id} not found. Stopping.`);
    html = html.replace(re, (m, open, inner, close) => `${open}<!-- kisan:${name} -->${inner}<!-- /kisan:${name} -->${close}`);
  }
  html = html.replace("<main>", "<main>\n  <!-- kisan:home-announcement --><!-- /kisan:home-announcement -->");

  const h = headValues(read(root, "index.html"));
  home.seo = {
    title: h.title, description: h.description,
    share_title: h.og_title === h.title ? "" : h.og_title,
    share_description: h.og_description === h.description ? "" : h.og_description,
    share_image: h.og_image.replace(/^https?:\/\/[^/]+\//, ""),
    share_image_alt: h.og_image_alt
  };
  home.products.carousel_1_categories = CAROUSEL_CATEGORIES[1];
  home.products.carousel_1_featured = [];
  home.products.carousel_2_categories = CAROUSEL_CATEGORIES[2];
  home.products.carousel_2_featured = [];
  home.guides.featured = [];
  home.announcement = { show: false, text: "", text_hi: "" };

  const ordered = {};
  for (const g of ["seo", "announcement", "hero", "trust", "products", "brands", "reviews", "help", "trade", "more", "guides", "location", "cta"]) ordered[g] = home[g];

  const pages = {};
  for (const [file, key] of Object.entries(PAGE_KEYS)) {
    const v = headValues(read(root, file));
    pages[key] = {
      title: v.title, description: v.description,
      share_title: v.og_title && v.og_title !== v.title ? v.og_title : "",
      share_description: v.og_description && v.og_description !== v.description ? v.og_description : ""
    };
  }

  write(root, "index.html", html);
  write(root, HOMEPAGE_FILE, JSON.stringify(ordered, null, 2) + "\n");
  write(root, PAGES_FILE, JSON.stringify(pages, null, 2) + "\n");
  return { texts: HOMEPAGE_SCHEMA.length, pages: Object.keys(pages).length };
}

export function reverse(root = ROOT) {
  let html = read(root, "index.html");
  html = html.replace(/<(\w+)([^>]*)><span data-kisan-home="[\w.]+" data-en="([^"]*)"(\s*)data-hi="([^"]*)">([^<]*)<\/span>/g,
    (m, tag, attrs, en, ws, hi, label) => `<${tag}${attrs} data-en="${en}"${ws}data-hi="${hi}">${label}`);
  html = html.replace(/ data-kisan-home(?:-href|-alt)?="[\w.]+"/g, "");
  html = html.replace(/(<h2 id="top-brands-title"|<p class="top-brands-subtitle") data-en="[^"]*" data-hi="[^"]*"/g, "$1");
  html = html.replace(/\n  <!-- kisan:home-announcement -->[\s\S]*?<!-- \/kisan:home-announcement -->/, "");
  html = html.replace(/<!-- \/?kisan:(home-carousel-[12]|home-guides) -->/g, "");
  write(root, "index.html", html);
}

/** Forward in a temporary copy, build there, and compare every page's visible text and head tags. */
export function check(root = ROOT) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-home-check-"));
  const diffs = [];
  try {
    execFileSync("sh", ["-c", `git ls-files -co --exclude-standard -z | xargs -0 -I{} cp --parents "{}" "${tmp}/"`], { cwd: root });
    for (const f of [HOMEPAGE_FILE, PAGES_FILE]) fs.rmSync(path.join(tmp, f), { force: true });
    const before = snapshot(tmp);
    forward(tmp);
    execFileSync("node", ["scripts/build.mjs"], { cwd: tmp, stdio: "ignore" });
    const after = snapshot(tmp);
    // Expected: the Top Brands heading and subtitle gain data-en/data-hi (same English text).
    for (const id of Object.keys(PLAIN)) {
      const t = JSON.parse(fs.readFileSync(path.join(tmp, HOMEPAGE_FILE), "utf8"))[id.split(".")[0]][id.split(".")[1]];
      for (const lang of ["en", "hi"]) {
        const i = after["index.html"].attrs.indexOf(`${lang}:${t}`);
        if (i !== -1) after["index.html"].attrs.splice(i, 1);
      }
    }
    for (const [file, b] of Object.entries(before)) {
      const a = after[file];
      for (const k of Object.keys(b)) {
        if (JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
        if (Array.isArray(b[k])) {
          const only = (x, y) => { const rest = [...y]; return x.filter(v => { const i = rest.indexOf(v); if (i === -1) return true; rest.splice(i, 1); return false; }); };
          diffs.push(`${file} ${k}: only before ${JSON.stringify(only(b[k], a[k]))}; only after ${JSON.stringify(only(a[k], b[k]))}`);
        } else if (k === "text") {
          let i = 0; while (i < b[k].length && b[k][i] === a[k][i]) i++;
          diffs.push(`${file} text differs at: before …${b[k].slice(Math.max(0, i - 40), i + 80)}… / after …${a[k].slice(Math.max(0, i - 40), i + 80)}…`);
        } else diffs.push(`${file} ${k}: ${JSON.stringify(b[k])} -> ${JSON.stringify(a[k])}`);
      }
    }
    // Round trip: reverse gives back today's index.html markup (bindings removed).
    reverse(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return diffs;
}

/** Visible text (English and Hindi attributes) and head values of every hand-written page. */
function snapshot(root) {
  const out = {};
  for (const file of ["index.html", ...Object.keys(PAGE_KEYS)]) {
    const html = read(root, file);
    // Carousel contents are compared by the visual and smoke tests: here they are
    // left out on both sides (before: the "will appear here" text; after: pre-rendered cards).
    const body = html.slice(html.indexOf("<body"))
      .replace(/<!-- kisan:(home-carousel-[12]|home-guides) -->[\s\S]*?<!-- \/kisan:\1 -->/g, "")
      .replace(/(<div[^>]*id="(?:hardware|plumbing|blog)-carousel"[^>]*>)[\s\S]*?(<\/div>)/g, "$1$2");
    const text = decode(body.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    const attrs = [...body.matchAll(/\sdata-(en|hi)="([^"]*)"/g)].map(m => `${m[1]}:${decode(m[2]).trim()}`).sort();
    const alts = [...body.matchAll(/\salt="([^"]*)"/g)].map(m => decode(m[1]));
    const hrefs = [...body.matchAll(/\shref="([^"]*)"/g)].map(m => decode(m[1]));
    const h = headValues(html);
    out[file] = { text, attrs, alts, hrefs, title: h.title, description: h.description, og_title: h.og_title, og_description: h.og_description, og_image: h.og_image, og_image_alt: h.og_image_alt };
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const mode = process.argv[2];
  try {
    if ((mode === "--check" || mode === "--forward") && fs.existsSync(path.join(ROOT, HOMEPAGE_FILE))) {
      console.log(`Already migrated (${HOMEPAGE_FILE} exists). The round trip is tested on the pre-migration pages by tests/homepage-test.mjs.`);
    } else if (mode === "--check" || mode === "--forward") {
      const diffs = check();
      console.log(`Homepage migration check: ${diffs.length ? diffs.length + " difference(s)" : "every page's text, links, image descriptions and head tags are unchanged"}`);
      for (const d of diffs) console.log("  " + d);
      if (diffs.length) { process.exitCode = 1; if (mode === "--forward") console.log("Nothing migrated."); }
      else if (mode === "--forward") {
        const r = forward();
        console.log(`Migrated: ${r.texts} homepage texts, ${r.pages} page titles.`);
      }
    } else if (mode === "--reverse") {
      reverse();
      console.log("Bindings and markers removed from index.html. content/settings/homepage.json and pages.json were kept.");
    } else {
      console.log("Usage: node scripts/migrate/homepage.mjs --check | --forward | --reverse");
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

// Applies content/settings/business.json and content/settings/seo.json to the
// hand-written pages and front-end scripts. Run by scripts/build.mjs before the
// generators (which copy products.html and astawan.html).
//
// Only these places are changed; all other markup is left exactly as it is:
//   1. Header and footer                    (scripts/site-layout.mjs)
//   2. Elements marked with data-kisan-href  -> their href is set from settings
//      e.g. <a href="tel:..." data-kisan-href="phone">
//   3. Elements marked with data-kisan-text  -> their text (and data-en/data-hi)
//      is set from settings, e.g. <span data-kisan-text="hours-long">
//   4. <!-- kisan:structured-data --> ... <!-- /kisan:structured-data -->
//   5. og:site_name, and twitter:card on pages that have a sharing image
//   6. Script lines marked "kisan:whatsapp-number" or "kisan:phone-display"
//   7. Homepage texts (content/settings/homepage.json): elements marked
//      data-kisan-home="group.key" get their text and data-en/data-hi;
//      data-kisan-home-href / data-kisan-home-alt set a link or image description
//   8. <title>, meta description and Open Graph/Twitter title, description (and
//      on the homepage the share image) from homepage.json / pages.json
//
// Usage: node scripts/apply-settings.mjs [--check]   (--check: report, do not write)
import fs from "node:fs";
import { loadSettings, storeStructuredData, absoluteUrl } from "./lib/settings.mjs";
import { loadHomepage, loadPageSeo, homeText, homepageProblems, PAGE_KEYS } from "./lib/homepage.mjs";
import { applyLayout } from "./site-layout.mjs";

// page -> navigation key marked as current (same list as scripts/sync-layout.mjs)
export const PAGES = {
  "index.html": "home",
  "products.html": "products",
  "trade-partners.html": "trade-partners",
  "blog.html": "blog",
  "blog-post.html": "blog",
  "schemes.html": "schemes",
  "astawan.html": "astawan",
  "media.html": "media",
  "updates.html": "updates",
  "contact.html": "contact",
  "reviews.html": "reviews",
  "about.html": "about",
  "privacy.html": "",
  "404.html": ""
};
export const SCRIPTS = ["home.js", "products-catalog.js", "trade-partners.js", "contact.js", "customer-popup.js"];

const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Values available to data-kisan-text. Each is a string or { en, hi }. */
export function textValues(s) {
  return {
    "name": s.name,
    "phone": s.phone.display,
    "email": s.email,
    "street": s.address.street,
    "address": s.address.full,
    "area": s.address.area,
    "address-dots": s.address.dots,
    "locality-line": s.address.localityLine,
    "region-line": s.address.regionLine,
    "hours-short": s.hours.short,
    "hours-long": s.hours.long,
    "hours-time": s.hours.time
  };
}

/** Values available to data-kisan-href. */
export function hrefValues(s) {
  return {
    phone: `tel:${s.phone.e164}`,
    whatsapp: s.whatsapp.url,
    email: `mailto:${s.email}`,
    map: s.mapUrl,
    instagram: s.social.instagram,
    youtube: s.social.youtube
  };
}

function setAttr(tag, name, value) {
  const re = new RegExp(`(\\s${name}=")[^"]*(")`);
  return re.test(tag) ? tag.replace(re, (m, a, b) => a + escapeHtml(value) + b) : tag;
}

export function applyBindings(html, s, file = "page") {
  const hrefs = hrefValues(s);
  const texts = textValues(s);

  html = html.replace(/<a\b[^>]*\bdata-kisan-href="([\w-]+)"[^>]*>/g, (tag, key) => {
    if (!(key in hrefs)) throw new Error(`${file}: unknown data-kisan-href="${key}"`);
    if (!hrefs[key]) throw new Error(`${file}: data-kisan-href="${key}" has no value in the business settings`);
    let value = hrefs[key];
    // Keep a pre-filled WhatsApp message (?text=…) or email subject (?subject=…).
    if (key === "whatsapp" || key === "email") {
      const current = (tag.match(/\shref="([^"]*)"/) || [])[1] || "";
      const query = current.includes("?") ? current.slice(current.indexOf("?")) : "";
      value += query.replace(/&amp;/g, "&");
    }
    return setAttr(tag, "href", value);
  });

  html = html.replace(/<(\w+)(\s[^>]*?\bdata-kisan-text="([\w-]+)"[^>]*)>([\s\S]*?)<\/\1>/g, (whole, name, attrs, key, inner) => {
    if (!(key in texts)) throw new Error(`${file}: unknown data-kisan-text="${key}"`);
    if (/</.test(inner)) throw new Error(`${file}: data-kisan-text="${key}" must be on an element that contains only text`);
    const v = texts[key];
    const en = typeof v === "string" ? v : v.en;
    const hi = typeof v === "string" ? v : v.hi;
    let start = `<${name}${attrs}>`;
    start = setAttr(start, "data-en", en);
    start = setAttr(start, "data-hi", hi);
    return `${start}${escapeHtml(en)}</${name}>`;
  });
  return html;
}

export function applyStructuredData(html, s) {
  const re = /(<!-- kisan:structured-data -->)[\s\S]*?(<!-- \/kisan:structured-data -->)/;
  if (!re.test(html)) return html;
  const blocks = storeStructuredData(s).map(data =>
    `<script type="application/ld+json">\n${JSON.stringify(data, null, 2).replace(/</g, "\\u003c")}\n</script>`).join("\n");
  return html.replace(re, (m, open, close) => `${open}\n${blocks}\n${close}`);
}

export function applyHeadIdentity(html, s, file = "") {
  html = html.replace(/\n?[ \t]*<link rel="alternate" hreflang="[^"]+" href="[^"]+">/g, "");
  const siteName = escapeHtml(s.name);
  const headEnd = html.search(/<\/head>/i);
  const head = headEnd >= 0 ? html.slice(0, headEnd) : html;
  const skipIndexingMeta = file === "blog-post.html" || file === "404.html" || /<meta name="robots" content="[^"]*noindex/i.test(head);

  if (/<meta property="og:site_name"[^>]*>/.test(html)) {
    html = html.replace(/<meta property="og:site_name" content="[^"]*">/, `<meta property="og:site_name" content="${siteName}">`);
  } else if (/<meta property="og:title"[^>]*>/.test(html)) {
    html = html.replace(/(\n?\s*)(<meta property="og:title"[^>]*>)/, (m, ws, tag) => `${ws}<meta property="og:site_name" content="${siteName}">${ws || "\n"}${tag}`);
  }
  if (!skipIndexingMeta) {
    if (/<meta name="robots" content="[^"]*">/.test(html)) {
      html = html.replace(/<meta name="robots" content="index,\s*follow">/, '<meta name="robots" content="index, follow, max-image-preview:large">');
    } else if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, '  <meta name="robots" content="index, follow, max-image-preview:large">\n</head>');
    }
    if (!/<meta property="og:locale"/.test(html) && /<meta property="og:site_name"/.test(html)) {
      html = html.replace(/(<meta property="og:site_name" content="[^"]*">)/, '$1<meta property="og:locale" content="en_IN">');
    }
    const shareImage = s.seo.defaultShareImage ? absoluteUrl(s, s.seo.defaultShareImage) : "";
    if (shareImage && !/<meta property="og:image"/.test(html) && /<meta property="og:url"/.test(html)) {
      html = html.replace(/(<meta property="og:url" content="[^"]*">)/, `$1\n  <meta property="og:image" content="${escapeHtml(shareImage)}">\n  <meta property="og:image:alt" content="${siteName}">`);
    }
  }
  if (/<meta property="og:image" [^>]*>/.test(html) && !/<meta name="twitter:card"/.test(html)) {
    html = html.replace(/(\n?\s*)(<meta property="og:image" [^>]*>)/, (m, ws, tag) => `${ws}${tag}${ws || "\n"}<meta name="twitter:card" content="${escapeHtml(s.seo.twitterCard)}">`);
  }
  const feedTag = `<link rel="alternate" type="application/atom+xml" title="${siteName}" href="${escapeHtml(s.siteUrl)}/feed.xml">`;
  if (/<link rel="alternate" type="application\/atom\+xml"[^>]*>/.test(html)) {
    html = html.replace(/<link rel="alternate" type="application\/atom\+xml"[^>]*>/, feedTag);
  } else if (/<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `  ${feedTag}\n</head>`);
  }
  return html;
}

export function applyPageStructuredData(html, s, file) {
  const re = /(<!-- kisan:page-structured-data -->)[\s\S]*?(<!-- \/kisan:page-structured-data -->)/;
  if (!re.test(html)) return html;
  const blocks = [];
  if (file === "contact.html") {
    const canonical = `${s.siteUrl}/contact.html`;
    blocks.push({
      "@context": "https://schema.org",
      "@type": "ContactPage",
      "@id": `${canonical}#page`,
      url: canonical,
      name: `Contact ${s.name}`,
      inLanguage: ["en", "hi"],
      mainEntity: { "@id": `${s.siteUrl}/#store` },
      isPartOf: { "@id": `${s.siteUrl}/#website` }
    });
    blocks.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${s.siteUrl}/` },
        { "@type": "ListItem", position: 2, name: "Contact", item: canonical }
      ]
    });
  }
  if (!blocks.length) return html;
  const scripts = blocks.map(data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`).join("");
  return html.replace(re, (m, open, close) => `${open}${scripts}${close}`);
}

/** Homepage texts, button link and owner photo description (index.html only). */
export function applyHomepage(html, home) {
  html = html.replace(/<(\w+)(\s[^>]*?\bdata-kisan-home="(\w+)\.(\w+)"[^>]*)>([\s\S]*?)<\/\1>/g, (whole, name, attrs, group, key, inner) => {
    if (/</.test(inner)) throw new Error(`index.html: data-kisan-home="${group}.${key}" must be on an element that contains only text`);
    const { en, hi } = homeText(home, group, key);
    if (!en) throw new Error(`index.html: data-kisan-home="${group}.${key}" has no text in the Homepage settings`);
    let start = `<${name}${attrs}>`;
    start = setAttr(start, "data-en", en);
    start = setAttr(start, "data-hi", hi);
    const lead = inner.match(/^\s*/)[0], trail = inner.slice(lead.length).match(/\s*$/)[0];
    return `${start}${lead}${escapeHtml(en)}${trail}</${name}>`;
  });
  html = html.replace(/<a\b[^>]*\bdata-kisan-home-href="hero\.button_link"[^>]*>/, tag => setAttr(tag, "href", home.hero.button_link));
  html = html.replace(/<img\b[^>]*\bdata-kisan-home-alt="hero\.photo_alt"[^>]*>/, tag => setAttr(tag, "alt", String(home.hero.photo_alt || "").trim()));
  return html;
}

/** <title>, description and share tags. Only tags already on the page are changed. */
export function applyPageHead(html, values, s) {
  const head = html.indexOf("</head>");
  let top = html.slice(0, head);
  const rest = html.slice(head);
  const v = k => String(values[k] || "").trim();
  const title = v("title"), description = v("description");
  const shareTitle = v("share_title") || title, shareDescription = v("share_description") || description;
  const meta = (re, value) => { if (value) top = top.replace(re, (m, a, b) => a + escapeHtml(value) + b); };
  if (title) top = top.replace(/(<title>)[^<]*(<\/title>)/, (m, a, b) => a + escapeHtml(title) + b);
  meta(/(<meta name="description" content=")[^"]*(")/, description);
  meta(/(<meta property="og:title" content=")[^"]*(")/, shareTitle);
  meta(/(<meta property="og:description" content=")[^"]*(")/, shareDescription);
  meta(/(<meta name="twitter:title" content=")[^"]*(")/, shareTitle);
  meta(/(<meta name="twitter:description" content=")[^"]*(")/, shareDescription);
  if (v("share_image")) {
    const url = absoluteUrl(s, v("share_image"));
    meta(/(<meta property="og:image" content=")[^"]*(")/, url);
    meta(/(<meta name="twitter:image" content=")[^"]*(")/, url);
  }
  if ("share_image_alt" in values) meta(/(<meta property="og:image:alt" content=")[^"]*(")/, v("share_image_alt"));
  return top + rest;
}

export function applyScriptSettings(js, s) {
  return js.split("\n").map(line => {
    if (line.includes("kisan:whatsapp-number")) line = line.replace(/\b91\d{10}\b/g, s.whatsapp.digits);
    if (line.includes("kisan:phone-display")) line = line.replace(/\+91 ?\d{5} ?\d{5}/g, s.phone.display);
    return line;
  }).join("\n");
}

export function applySettings({ write = true } = {}) {
  const s = loadSettings();
  const home = loadHomepage(), pages = loadPageSeo();
  const problems = homepageProblems(home, pages);
  if (problems.length) throw new Error("Homepage or page title settings must be fixed in Pages CMS:\n  " + problems.join("\n  "));
  const changed = [];
  for (const [file, active] of Object.entries(PAGES)) {
    const before = fs.readFileSync(file, "utf8");
    let after = applyLayout(before, active, s);
    after = applyBindings(after, s, file);
    after = applyStructuredData(after, s);
    after = applyHeadIdentity(after, s, file);
    after = applyPageStructuredData(after, s, file);
    if (file === "index.html" && home) after = applyPageHead(applyHomepage(after, home), home.seo || {}, s);
    if (PAGE_KEYS[file] && pages?.[PAGE_KEYS[file]]) after = applyPageHead(after, pages[PAGE_KEYS[file]], s);
    if (after !== before) {
      changed.push(file);
      if (write) fs.writeFileSync(file, after, "utf8");
    }
  }
  for (const file of SCRIPTS) {
    const before = fs.readFileSync(file, "utf8");
    const after = applyScriptSettings(before, s);
    if (after !== before) {
      changed.push(file);
      if (write) fs.writeFileSync(file, after, "utf8");
    }
  }
  return changed;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const check = process.argv.includes("--check");
  const changed = applySettings({ write: !check });
  console.log(changed.length
    ? `${check ? "Would update" : "Applied business settings to"} ${changed.length} file(s): ${changed.join(", ")}`
    : "Business settings: all pages and scripts already up to date.");
}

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
//
// Usage: node scripts/apply-settings.mjs [--check]   (--check: report, do not write)
import fs from "node:fs";
import { loadSettings, storeStructuredData } from "./lib/settings.mjs";
import { applyLayout } from "./site-layout.mjs";

// page -> navigation key marked as current (same list as scripts/sync-layout.mjs)
export const PAGES = {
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

export function applyHeadIdentity(html, s) {
  const siteName = escapeHtml(s.name);
  if (/<meta property="og:site_name"[^>]*>/.test(html)) {
    html = html.replace(/<meta property="og:site_name" content="[^"]*">/, `<meta property="og:site_name" content="${siteName}">`);
  } else if (/<meta property="og:title"[^>]*>/.test(html)) {
    html = html.replace(/(\n?\s*)(<meta property="og:title"[^>]*>)/, (m, ws, tag) => `${ws}<meta property="og:site_name" content="${siteName}">${ws || "\n"}${tag}`);
  }
  if (/<meta property="og:image" [^>]*>/.test(html) && !/<meta name="twitter:card"/.test(html)) {
    html = html.replace(/(\n?\s*)(<meta property="og:image" [^>]*>)/, (m, ws, tag) => `${ws}${tag}${ws || "\n"}<meta name="twitter:card" content="${escapeHtml(s.seo.twitterCard)}">`);
  }
  return html;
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
  const changed = [];
  for (const [file, active] of Object.entries(PAGES)) {
    const before = fs.readFileSync(file, "utf8");
    let after = applyLayout(before, active, s);
    after = applyBindings(after, s, file);
    after = applyStructuredData(after, s);
    after = applyHeadIdentity(after, s);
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

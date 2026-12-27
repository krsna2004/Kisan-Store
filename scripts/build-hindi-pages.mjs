// Generates dedicated crawlable Hindi pages (/hi/...) for pages with verified
// Hindi content, and injects reciprocal hreflang tags + footer language links on
// every paired English and Hindi page.
//
// Reads already-built English HTML pages so every template, image srcset, CSS,
// script and Business Information setting propagates automatically.
// Zero machine translation: if a page lacks complete Hindi content, no /hi/ page is made.
import fs from "node:fs";
import path from "node:path";
import { loadSettings } from "./lib/settings.mjs";
import { loadHomepage } from "./lib/homepage.mjs";
import { markdownToPlainText, escapeHtml } from "./lib/markdown.mjs";
import { bilingualPairs, hreflangTags } from "./lib/i18n-urls.mjs";

const SETTINGS = loadSettings();
const SITE_URL = SETTINGS.siteUrl;
const HOME = loadHomepage() || {};
const OUTPUT_DIR = "hi";

const str = v => (v === undefined || v === null ? "" : String(v).trim());
const clip = (text, max = 160) => {
  const s = str(text).replace(/\s+/g, " ");
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > 60 ? cut.slice(0, space) : cut).trim();
};

const STATIC_HI_META = () => {
  const sep = SETTINGS.seo.titleSeparator;
  const name = SETTINGS.name;
  const loc = SETTINGS.address.parts.hi;
  const locShort = `${loc.locality}, ${loc.subdistrict}, ${loc.district}`;
  return {
    home: {
      title: `${HOME.hero?.heading_hi || `${loc.subdistrict} में हार्डवेयर और सैनिटरी की दुकान`}${sep}${name}`,
      description: clip(`${HOME.hero?.intro_hi || `${locShort} में हार्डवेयर, सैनिटरीवेयर, प्लंबिंग और बोरिंग पाइप।`}`)
    },
    products: {
      title: `${loc.subdistrict} व ${loc.district} में हार्डवेयर, सैनिटरी और पाइप${sep}${name}`,
      description: clip(`${locShort} में पाइप, फिटिंग, सैनिटरीवेयर, पानी की टंकियाँ और हार्डवेयर। स्टॉक और कीमत के लिए व्हाट्सऐप पर पूछें।`)
    },
    blog: {
      title: `पाइप, प्लंबिंग और हार्डवेयर खरीदारी गाइड${sep}${name}`,
      description: clip(`${locShort} के लिए व्यावहारिक पाइप, प्लंबिंग और हार्डवेयर खरीदारी गाइड और साइज़ चार्ट।`)
    },
    schemes: {
      title: `किसान और ग्रामीण सरकारी योजनाएँ${sep}${name}`,
      description: clip(`किसानों, ग्रामीण परिवारों और लघु व्यवसायों के लिए केंद्र व राजस्थान सरकार की सत्यापित योजनाएँ — आधिकारिक .gov.in लिंक सहित।`)
    },
    astawan: {
      title: `अस्तावन गांव की खबरें और स्थानीय जानकारी${sep}${name}`,
      description: clip(`${locShort} से जुड़ी खबरें, खेती-किसानी के अपडेट, मौसम, स्थानीय व्यवसाय और सामुदायिक जानकारी।`)
    },
    contact: {
      title: `संपर्क और पता${sep}${name}`,
      description: clip(`${SETTINGS.address.full.hi}। ${SETTINGS.hours.long.hi}। कॉल या व्हाट्सऐप पर संपर्क करें।`)
    },
    about: {
      title: `हमारे बारे में — हितेंद्र यादव${sep}${name}`,
      description: clip(`2021 में शुरू हुई ${locShort} की स्थानीय दुकान: हार्डवेयर, सैनिटरी और पाइप उचित दाम और व्यक्तिगत सेवा के साथ।`)
    }
  };
};

function hindiTitleAndDesc(pair, staticMeta) {
  const sep = SETTINGS.seo.titleSeparator;
  const name = SETTINGS.name;
  if (pair.kind === "static") {
    return staticMeta[pair.key];
  }
  if (pair.kind === "product-category") {
    const catName = str(pair.data.name_hi);
    const desc = str(pair.data.description_hi) ||
      `${SETTINGS.address.localityLine.hi} में ${catName} के उत्पाद। मौजूदा ब्रांड, साइज़, स्टॉक और कीमत की पुष्टि के लिए संपर्क करें।`;
    return { title: `${catName}${sep}${name}`, description: clip(desc) };
  }
  if (pair.kind === "blog-category") {
    const catName = str(pair.data.name_hi);
    const desc = str(pair.data.description_hi) ||
      `${catName} से जुड़े व्यावहारिक खरीदारी गाइड, साइज़ चार्ट और उपयोगी सलाह।`;
    return { title: `${catName} गाइड${sep}${name}`, description: clip(desc) };
  }
  if (pair.kind === "schemes-category") {
    const catName = str(pair.data.name_hi);
    const suffix = /योजना/.test(catName) ? "" : " योजनाएँ";
    const desc = str(pair.data.description_hi) ||
      `${catName} से जुड़ी सत्यापित सरकारी योजनाएँ, पात्रता और आधिकारिक .gov.in पोर्टल लिंक।`;
    return { title: `${catName}${suffix}${sep}${name}`, description: clip(desc) };
  }
  if (pair.kind === "product") {
    const prodName = str(pair.data.name_hi);
    const plain = markdownToPlainText(str(pair.data.description_hi));
    return { title: `${prodName}${sep}${name}`, description: clip(plain) };
  }
  if (pair.kind === "article") {
    const artTitle = str(pair.data.title_hi);
    const desc = str(pair.data.description_hi) || markdownToPlainText(str(pair.data.content_hi));
    const maxTitleBase = 65 - sep.length - name.length;
    const base = artTitle.length > maxTitleBase && maxTitleBase > 20 ? artTitle.slice(0, maxTitleBase).trim() : artTitle;
    return { title: `${base}${sep}${name}`, description: clip(desc) };
  }
  return { title: name, description: SETTINGS.description };
}

function removeHreflangAndFooterLang(html) {
  return html
    .replace(/\n?[ \t]*<link rel="alternate" hreflang="[^"]+" href="[^"]+">/g, "")
    .replace(/\n?[ \t]*<a class="footer-lang-link"[^>]*>[\s\S]*?<\/a>/g, "");
}

function injectIntoHead(html, snippet) {
  if (!snippet) return html;
  return html.replace(/<\/head>/i, `${snippet}\n</head>`);
}

function addFooterLangLink(html, href, hreflang, lang, label) {
  const link = `<a class="footer-lang-link" href="${escapeHtml(href)}" hreflang="${hreflang}" lang="${lang}">${escapeHtml(label)}</a>`;
  // Insert cleanly right before the Privacy notice link in .footer-bottom
  const privacyRe = /(<div class="container footer-bottom">[\s\S]*?)(<a href="\/privacy\.html")/;
  if (privacyRe.test(html)) {
    return html.replace(privacyRe, (m, before, priv) => `${before}${link}\n      ${priv}`);
  }
  return html;
}

/** Update English file(s) idempotently with reciprocal hreflang tags and footer link to /hi/. */
function patchEnglishFile(pair) {
  const files = [pair.file, ...(pair.mirrorFiles || [])];
  const tags = hreflangTags(SITE_URL, pair.en, pair.hi);
  let changed = false;
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const before = fs.readFileSync(file, "utf8");
    let after = removeHreflangAndFooterLang(before);
    after = injectIntoHead(after, tags);
    after = addFooterLangLink(after, pair.hi, "hi-IN", "hi", "हिन्दी");
    if (after !== before) {
      fs.writeFileSync(file, after, "utf8");
      changed = true;
    }
  }
  return changed;
}

function setMeta(head, re, replacement) {
  return re.test(head) ? head.replace(re, replacement) : head;
}

function normalizeRelativeAssets(html) {
  let out = html.replace(
    /(\s(?:href|src))="(?!https?:|\/\/|#|mailto:|tel:|\/|data:)([^"]+)"/gi,
    (m, attr, value) => `${attr}="/${value.replace(/^\.\//, "")}"`
  );
  // Also rewrite relative URLs inside srcset / imagesrcset
  out = out.replace(/(\s(?:srcset|imagesrcset))="([^"]+)"/gi, (m, attr, val) => {
    const fixed = val.split(",").map(part => {
      const t = part.trim();
      if (!t || /^(https?:|\/\/|\/|data:)/i.test(t)) return t;
      return "/" + t.replace(/^\.\//, "");
    }).join(", ");
    return `${attr}="${fixed}"`;
  });
  return out;
}

function rewriteBodyForHindi(body, pair, enToHi) {
  let out = body;

  // 1. Toggle hidden attribute on data-language-content blocks
  out = out.replace(/<([a-z0-9]+)\b([^>]*\bdata-language-content="(en|hi)"[^>]*)>/gi, (tag, name, attrs, lang) => {
    const clean = attrs.replace(/\s+hidden(?:="[^"]*")?/gi, "");
    return lang === "en" ? `<${name}${clean} hidden>` : `<${name}${clean}>`;
  });

  // 2. Toggle hidden attribute on product page data-copy blocks
  out = out.replace(/<div\b([^>]*\bdata-copy="(en|hi)"[^>]*)>/gi, (tag, attrs, lang) => {
    const clean = attrs.replace(/\s+hidden(?:="[^"]*")?/gi, "");
    return lang === "en" ? `<div${clean} hidden>` : `<div${clean}>`;
  });

  // 3. Swap leaf text elements that carry both data-en and data-hi
  out = out.replace(/<([a-z0-9]+)\b([^>]*\bdata-hi="([^"]*)"[^>]*)>([^<]*)<\/\1>/gi, (whole, tag, attrs, hiVal) => {
    if (!/\bdata-en="/.test(attrs)) return whole;
    if (!hiVal) return whole;
    return `<${tag}${attrs}>${hiVal}</${tag}>`;
  });

  // 4. Swap placeholder text
  out = out.replace(/<input\b[^>]*\bdata-placeholder-hi="([^"]*)"[^>]*>/gi, (tag, hiVal) => {
    if (!hiVal) return tag;
    return /\bplaceholder="[^"]*"/.test(tag)
      ? tag.replace(/\bplaceholder="[^"]*"/, `placeholder="${hiVal}"`)
      : tag;
  });

  // 5. Update #langBtn initial active state to Hindi (shows switch to English)
  out = out.replace(
    /<button class="language-toggle" id="langBtn"[^>]*>[\s\S]*?<\/button>/i,
    `<button class="language-toggle" id="langBtn" type="button" lang="en" aria-label="EN – English – Switch website to English"><svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-globe"></use></svg><span class="lang-label-full">English</span><span class="lang-label-short" aria-hidden="true">EN</span></button>`
  );

  // 6. Product language button initial aria-pressed + back link text
  out = out.replace(
    /(<button[^>]*\bdata-language="en"[^>]*\baria-pressed=")true(")/gi,
    "$1false$2"
  ).replace(
    /(<button[^>]*\bdata-language="hi"[^>]*\baria-pressed=")false(")/gi,
    "$1true$2"
  ).replace(
    /(<span data-back-link>)[^<]*(<\/span>)/i,
    "$1सभी उत्पादों की सूची$2"
  );

  // 7. Rewrite internal links on /hi/ pages to /hi/... where a paired page exists
  //    (keep footer language link pointing to English!)
  out = out.replace(/<a\b([^>]*?)\bhref="(\/[^"#?]*)"([^>]*)>/gi, (whole, pre, href, post) => {
    if (/footer-lang-link|hreflang=/.test(pre + post)) return whole;
    if (enToHi.has(href)) {
      return `<a${pre}href="${enToHi.get(href)}"${post}>`;
    }
    return whole;
  });

  return out;
}

const CRUMB_HI = {
  "Home": "होम",
  "Products": "उत्पाद",
  "Buying Guides": "खरीदारी गाइड",
  "Government Schemes": "सरकारी योजनाएँ",
  "Astawan": "अस्तावन",
  "Contact": "संपर्क",
  "About": "हमारे बारे में"
};

function rewriteJsonLd(head, pair, hiMeta, enToHi) {
  const hiCanonical = `${SITE_URL}${pair.hi}`;
  const enCanonical = `${SITE_URL}${pair.en}`;
  return head.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi, (whole, raw) => {
    let data;
    try { data = JSON.parse(raw); } catch { return whole; }
    const type = data["@type"];
    if (["BlogPosting", "NewsArticle", "Article"].includes(type)) {
      data["@id"] = `${hiCanonical}#article`;
      if (pair.data?.title_hi) data.headline = str(pair.data.title_hi).slice(0, 110);
      data.description = hiMeta.description;
      data.mainEntityOfPage = { "@type": "WebPage", "@id": hiCanonical };
      data.inLanguage = "hi-IN";
    } else if (type === "Product") {
      data["@id"] = `${hiCanonical}#product`;
      if (pair.data?.name_hi) data.name = str(pair.data.name_hi);
      data.description = hiMeta.description;
      data.url = hiCanonical;
      if (pair.data?.category_hi) data.category = str(pair.data.category_hi);
      data.inLanguage = "hi-IN";
      if (data.offers && typeof data.offers === "object") data.offers.url = hiCanonical;
    } else if (type === "BreadcrumbList" && Array.isArray(data.itemListElement)) {
      data.itemListElement = data.itemListElement.map((item, idx, arr) => {
        const next = { ...item };
        const p = String(next.item || "").replace(SITE_URL, "");
        if (enToHi.has(p)) next.item = `${SITE_URL}${enToHi.get(p)}`;
        if (idx === arr.length - 1) {
          if (pair.kind === "article" && pair.data?.title_hi) next.name = str(pair.data.title_hi);
          else if (pair.kind === "product" && pair.data?.name_hi) next.name = str(pair.data.name_hi);
          else if (pair.kind.endsWith("category") && pair.data?.name_hi) next.name = str(pair.data.name_hi);
          else if (CRUMB_HI[next.name]) next.name = CRUMB_HI[next.name];
        } else if (CRUMB_HI[next.name]) {
          next.name = CRUMB_HI[next.name];
        }
        return next;
      });
    } else if (["CollectionPage", "ContactPage", "AboutPage"].includes(type)) {
      data["@id"] = `${hiCanonical}#page`;
      data.url = hiCanonical;
      data.name = hiMeta.title.split(SETTINGS.seo.titleSeparator)[0];
      data.inLanguage = "hi-IN";
      if (type === "CollectionPage" && data.mainEntity?.["@type"] === "ItemList" && Array.isArray(data.mainEntity.itemListElement)) {
        data.mainEntity.itemListElement = data.mainEntity.itemListElement.map(item => {
          const p = String(item.url || "").replace(SITE_URL, "");
          return enToHi.has(p) ? { ...item, url: `${SITE_URL}${enToHi.get(p)}` } : item;
        });
      }
    } else if (type === "HardwareStore" || type === "LocalBusiness" || type === "WebSite") {
      // Keep canonical #store / #website entity IDs anchored to SITE_URL
      if (data.url === enCanonical) data.url = `${SITE_URL}/`;
    }
    return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
  });
}

function buildHindiHtml(enHtml, pair, hiMeta, enToHi) {
  const hiCanonical = `${SITE_URL}${pair.hi}`;
  let html = removeHreflangAndFooterLang(enHtml);
  html = normalizeRelativeAssets(html);

  const headEnd = html.search(/<\/head>/i);
  if (headEnd < 0) throw new Error(`Missing </head> in ${pair.file}`);
  let head = html.slice(0, headEnd);
  let body = html.slice(headEnd);

  // Set <html lang="hi">
  head = head.replace(/<html\b[^>]*>/i, '<html lang="hi">');

  // Ensure <base href="/"> so root-relative JS fetches work at /hi/...
  if (!/<base\s+href=/i.test(head)) {
    head = head.replace(/<head>/i, '<head>\n<base href="/">');
  }

  // Title, description, canonical, OG/Twitter tags
  const t = escapeHtml(hiMeta.title);
  const d = escapeHtml(hiMeta.description);
  const c = escapeHtml(hiCanonical);
  head = setMeta(head, /<title>[\s\S]*?<\/title>/i, `<title>${t}</title>`);
  head = setMeta(head, /<meta name="description" content="[^"]*">/i, `<meta name="description" content="${d}">`);
  head = setMeta(head, /<link rel="canonical" href="[^"]*">/i, `<link rel="canonical" href="${c}">`);
  head = setMeta(head, /<meta property="og:url" content="[^"]*">/i, `<meta property="og:url" content="${c}">`);
  head = setMeta(head, /<meta property="og:title" content="[^"]*">/i, `<meta property="og:title" content="${t}">`);
  head = setMeta(head, /<meta property="og:description" content="[^"]*">/i, `<meta property="og:description" content="${d}">`);
  head = setMeta(head, /<meta name="twitter:title" content="[^"]*">/i, `<meta name="twitter:title" content="${t}">`);
  head = setMeta(head, /<meta name="twitter:description" content="[^"]*">/i, `<meta name="twitter:description" content="${d}">`);

  // og:locale -> hi_IN + og:locale:alternate -> en_IN
  if (/<meta property="og:locale" content="[^"]*">/i.test(head)) {
    head = head.replace(
      /<meta property="og:locale" content="[^"]*">/i,
      '<meta property="og:locale" content="hi_IN">\n<meta property="og:locale:alternate" content="en_IN">'
    );
  } else {
    head += '\n<meta property="og:locale" content="hi_IN">\n<meta property="og:locale:alternate" content="en_IN">';
  }

  // Keep robots directive clean for indexing
  if (!/<meta name="robots"/i.test(head)) {
    head += '\n<meta name="robots" content="index, follow, max-image-preview:large">';
  }

  // Reciprocal hreflang tags
  head += `\n${hreflangTags(SITE_URL, pair.en, pair.hi)}`;

  // Rewrite JSON-LD entities to Hindi and self-canonical URLs
  head = rewriteJsonLd(head, pair, hiMeta, enToHi);

  body = rewriteBodyForHindi(body, pair, enToHi);
  body = addFooterLangLink(body, pair.en, "en-IN", "en", "English");

  return `${head}\n${body}`;
}

function main() {
  const { pairs, enToHi } = bilingualPairs();
  const staticMeta = STATIC_HI_META();

  fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
  let written = 0;
  let patchedEn = 0;

  for (const pair of pairs) {
    if (!fs.existsSync(pair.file)) continue;
    if (patchEnglishFile(pair)) patchedEn++;
    const enHtml = fs.readFileSync(pair.file, "utf8");
    const hiMeta = hindiTitleAndDesc(pair, staticMeta);
    const hiHtml = buildHindiHtml(enHtml, pair, hiMeta, enToHi);
    const outPath = path.join(pair.hi.replace(/^\/+/, ""), "index.html");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, hiHtml, "utf8");
    written++;
  }

  console.log(`Generated ${written} Hindi page(s) under /${OUTPUT_DIR}/ and updated ${patchedEn} English page(s) with hreflang.`);
}

main();

import fs from "node:fs";
import path from "node:path";
import { renderHeader, renderFooter } from "./site-layout.mjs";
import { readProducts } from "./lib/content.mjs";
import { loadSettings, absoluteUrl } from "./lib/settings.mjs";
import { srcsetAttributes, SIZES } from "./lib/images.mjs";
import { icon } from "./lib/icons.mjs";
import { confirmedPrice, stockStatus, productImageUrl } from "./lib/product-data.mjs";

// Store name, website address and WhatsApp number come from the business settings.
const SETTINGS = loadSettings();
const SITE_URL = SETTINGS.siteUrl;
const PRODUCT_DATA = "content/products.json";
const CATALOGUE_HTML = "products.html";
const OUTPUT_DIR = "products";
const WHATSAPP_NUMBER = SETTINGS.whatsapp.digits;

// The shared header/footer markup (see scripts/site-layout.mjs).
const siteLayout = {
  header: renderHeader("products"),
  footer: renderFooter()
};


function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}


// Convert Markdown product descriptions into safe HTML.
// Raw HTML is escaped; only the supported Markdown syntax is rendered.
function markdownInline(value = "") {
  let html = escapeHtml(value);

  // Markdown links. Only allow safe web, email, telephone and local URLs.
  html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, rawUrl) => {
    const url = rawUrl.trim();
    const safe = /^(https?:\/\/|mailto:|tel:|\/|\.\/|\.\.\/)/i.test(url)
      && !/^javascript:/i.test(url);

    return safe
      ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`
      : label;
  });

  html = html
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.+?)__/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/_(.+?)_/g, "<em>$1</em>");

  return html;
}


function markdownToHtml(markdown = "") {
  const lines = String(markdown).replace(/\r\n?/g, "\n").split("\n");
  // A description that opens with a heading usually restates the product name
  // ("Water Hose Pipes – Flexible & Durable…"). It is shown as a tagline under
  // the page's <h1> rather than as a second title.
  const firstIndex = lines.findIndex(l => l.trim());
  const tagline = firstIndex >= 0 ? lines[firstIndex].trim().match(/^#{1,6}\s+(.+)$/) : null;
  if (tagline) lines.splice(firstIndex, 1);
  // The highest heading level used in the description becomes <h2>, so headings
  // follow the page's <h1> without skipping a level (Lighthouse "heading-order").
  const levels = lines.map(l => (l.trim().match(/^(#{1,6})\s+/) || [])[1]).filter(Boolean).map(h => h.length);
  const top = levels.length ? Math.min(...levels) : 1;
  const output = tagline ? [`<p class="product-tagline">${markdownInline(tagline[1])}</p>`] : [];
  let paragraph = [];
  let listType = "";

  const flushParagraph = () => {
    if (!paragraph.length) return;

    output.push(`<p>${markdownInline(paragraph.join(" "))}</p>`);
    paragraph = [];
  };

  const closeList = () => {
    if (!listType) return;

    output.push(`</${listType}>`);
    listType = "";
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      closeList();
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);

    if (heading) {
      flushParagraph();
      closeList();

      // The product name is already the page's H1, so description
      // headings begin at H2 (style.css 10b gives them one look).
      const level = Math.min(6, 2 + heading[1].length - top);

      output.push(
        `<h${level}>${markdownInline(heading[2])}</h${level}>`
      );

      continue;
    }

    const unordered = line.match(/^[-*+]\s+(.+)$/);
    const ordered = line.match(/^\d+[.)]\s+(.+)$/);

    if (unordered || ordered) {
      flushParagraph();

      const nextType = unordered ? "ul" : "ol";

      if (listType !== nextType) {
        closeList();
        output.push(`<${nextType}>`);
        listType = nextType;
      }

      output.push(
        `<li>${markdownInline((unordered || ordered)[1])}</li>`
      );

      continue;
    }

    closeList();
    paragraph.push(line);
  }

  flushParagraph();
  closeList();

  return output.join("\n");
}


function markdownToPlainText(markdown = "") {
  return String(markdown)
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/[*_`]/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}


function slugify(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}


function safeSlug(product) {
  const candidate = String(product.slug || "").trim();

  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(candidate)
    ? candidate
    : slugify(product.name);
}


function absoluteAssetPath(value) {
  const raw = String(value || "").trim();

  if (!raw) return "";

  if (/^(?:https?:|data:|\/\/|#|mailto:|tel:)/i.test(raw)) {
    return raw;
  }

  return "/" + raw.replace(/^\.?\//, "").replace(/^\/+/, "");
}


function makeProductPage(product, slug) {

  const name = String(product.name || "Product").trim();
  const nameHi = String(product.name_hi || name).trim();

  const category = String(product.category || "Hardware").trim();
  const categoryHi = String(product.category_hi || category).trim();

  const description = String(
    product.description ||
    `Ask ${SETTINGS.name} about ${name}, current brands, sizes, stock and price.`
  ).trim();

  const descriptionHi = String(
    product.description_hi || description
  ).trim();

  const seoTitle = String(
    product.seo_title || `${name}${SETTINGS.seo.titleSeparator}${SETTINGS.name}`
  ).trim();

  const plainDescription = markdownToPlainText(description);
  const plainDescriptionHi = markdownToPlainText(descriptionHi);

  const metaDescription = String(
    product.meta_description || plainDescription
  ).trim().slice(0, 300);

  const image = absoluteAssetPath(product.image);
  const imageAlt = String(product.image_alt || name).trim();

  const canonical = `${SITE_URL}/products/${slug}/`;
  // Social sharing image: the product photo, or the site default when there is none.
  const imageUrl = productImageUrl(SITE_URL, product.image);
  const shareImage = imageUrl || absoluteUrl(SETTINGS, SETTINGS.seo.defaultShareImage);

  const available =
    product.available === true ||
    product.available === "true";

  const keywords = Array.isArray(product.search_keywords)
    ? product.search_keywords.join(", ")
    : String(product.search_keywords || "");

  const whatsappText =
    `Namaste, please share the price and details for ${name}. Product: ${canonical}`;

  const whatsappUrl =
    `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(whatsappText)}`;

  // Only a positive price from the CMS is a price. Empty or 0 means "price on
  // request" (scripts/lib/product-data.mjs), never "free".
  const price = confirmedPrice(product);
  const validPrice = price !== null;
  // Stock is published only from the optional Stock Status field, never from
  // the "Show as Available" display toggle.
  const stock = stockStatus(product);

  // Specifications entered in Pages CMS (label/value, optional Hindi). Nothing is
  // translated automatically: the Hindi column falls back to the English text.
  const specifications = (Array.isArray(product.specifications) ? product.specifications : [])
    .filter(row => row && String(row.label || "").trim() && String(row.value || "").trim());

  const schema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name,
    description: plainDescription,
    url: canonical,
    image: imageUrl ? [imageUrl] : undefined,
    category,
    // Only a real SKU from the CMS; never made up from the URL.
    sku: String(product.sku || "").trim() || undefined,
    brand: product.brand
      ? { "@type": "Brand", name: String(product.brand) }
      : undefined,
    additionalProperty: specifications.length
      ? specifications.map(row => ({ "@type": "PropertyValue", name: String(row.label).trim(), value: String(row.value).trim() }))
      : undefined,
    // An Offer is only valid with a price. Without a price (the usual case here:
    // prices are given on request) no Offer is published, and availability is
    // never guessed: it comes only from Stock Status, and is left out when that
    // is empty, "On request" or "Unknown".
    offers: validPrice ? {
      "@type": "Offer",
      url: canonical,
      priceCurrency: "INR",
      price: price.toFixed(2),
      ...(stock && stock.schema ? { availability: stock.schema } : {}),
      seller: {
        "@type": SETTINGS.businessType,
        "@id": `${SITE_URL}/#store`,
        name: SETTINGS.name,
        url: `${SITE_URL}/`
      }
    } : undefined
  };

  for (const key of Object.keys(schema)) {
    if (schema[key] === undefined) delete schema[key];
  }

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Products", item: `${SITE_URL}/products.html` },
      { "@type": "ListItem", position: 3, name, item: canonical }
    ]
  };

  const brandName = String(product.brand || "").trim();
  const brandNameHi = String(product.brand_hi || brandName).trim();
  const brandLine = (label, value) => value
    ? `<p class="product-brand">${label}: <strong>${escapeHtml(value)}</strong></p>`
    : "";
  const specsTable = (caption, hindi) => specifications.length ? `
    <table class="product-specs">
      <caption>${caption}</caption>
      <tbody>
${specifications.map(row => `        <tr><th scope="row">${escapeHtml(hindi ? (row.label_hi || row.label) : row.label)}</th><td>${escapeHtml(hindi ? (row.value_hi || row.value) : row.value)}</td></tr>`).join("\n")}
      </tbody>
    </table>` : "";

  const imageMarkup = image
    ? `<img class="product-image"
        src="${escapeHtml(image)}"${srcsetAttributes(image, SIZES.productPage)}
        alt="${escapeHtml(imageAlt)}"
        width="600"
        height="600"
        fetchpriority="high">`
    : "";

  const stockLabel = available ? "Available" : "Currently unavailable";
  const stockLabelHi = available ? "उपलब्ध है" : "फिलहाल उपलब्ध नहीं";
  // The enquiry buttons sit above the description; a long description gets
  // the WhatsApp button again at its end.
  const longDescription = plainDescription.length > 600 || plainDescriptionHi.length > 600;

  const visiblePrice = validPrice
    ? `<p class="product-price">₹${price.toLocaleString("en-IN")}</p>`
    : "";

  const keywordsMarkup = keywords
    ? `<meta name="keywords" content="${escapeHtml(keywords)}">`
    : "";

  // "Price & availability" card: the first action on the page, in both languages.
  const phoneHref = `tel:${SETTINGS.phone.e164}`;
  const buyBox = (hindi, url) => `
    <div class="product-buybox" data-sticky-anchor>
      <p class="product-buybox-title">${hindi ? "कीमत और उपलब्धता" : "Price &amp; availability"}</p>
      <p class="product-buybox-text">${hindi
        ? "कीमत ब्रांड और साइज़ के हिसाब से बदलती है। दुकान व्हाट्सऐप पर सही कीमत और स्टॉक बताती है।"
        : "Prices depend on brand and size. Message the shop for today’s price and stock."}</p>
      <div class="product-buybox-actions">
        <a class="button button-primary" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${icon("whatsapp")}<span>${hindi ? "WhatsApp पर कीमत पूछें" : "Ask for price on WhatsApp"}</span></a>
        <a class="button button-light" href="${escapeHtml(phoneHref)}">${icon("phone")}<span>${hindi ? "कॉल करें" : "Call"}</span>&nbsp;<span class="tabular">${escapeHtml(SETTINGS.phone.display)}</span></a>
      </div>
      <ul class="product-buybox-meta">
        <li>${icon("clock")}<span>${escapeHtml(hindi ? SETTINGS.hours.short.hi : SETTINGS.hours.short.en)}</span></li>
        <li>${icon("map-pin")}<span>${hindi ? "अस्तावन, कुम्हेर–नदबई रोड" : "Astawan, Kumher–Nadbai Road"}</span></li>
      </ul>
    </div>`;

  const hindiWhatsappUrl =
    `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
      `नमस्ते, कृपया ${nameHi} की कीमत और जानकारी बताएं। उत्पाद: ${canonical}`
    )}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#ffffff">

<title>${escapeHtml(seoTitle)}</title>
<meta name="description" content="${escapeHtml(metaDescription)}">
<link rel="canonical" href="${escapeHtml(canonical)}">

<meta property="og:type" content="website">
<meta property="og:site_name" content="${escapeHtml(SETTINGS.name)}">
<meta property="og:title" content="${escapeHtml(seoTitle)}">
<meta property="og:description" content="${escapeHtml(metaDescription)}">
<meta property="og:url" content="${escapeHtml(canonical)}">

${shareImage ? `<meta property="og:image" content="${escapeHtml(shareImage)}">\n<meta name="twitter:card" content="${escapeHtml(SETTINGS.seo.twitterCard)}">` : ""}
${keywordsMarkup}

<link rel="preload" href="/assets/fonts/inter-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<link rel="icon" type="image/png" href="/favicon.png">
<script src="/script.js" defer></script>
<script src="/website-search.js" defer></script>

<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, "\\u003c")}</script>
<script type="application/ld+json">${JSON.stringify(breadcrumbSchema).replace(/</g, "\\u003c")}</script>

</head>

<body>
${siteLayout.header}

<main class="product-detail">

<div class="product-detail-bar">
<nav class="breadcrumbs" aria-label="Breadcrumb">
  <a href="/" data-en="Home" data-hi="होम">Home</a>${icon("chevron-right")}
  <a href="/products.html" data-en="Products" data-hi="उत्पाद">Products</a>${icon("chevron-right")}
  <span aria-current="page" data-en="${escapeHtml(name)}" data-hi="${escapeHtml(nameHi)}">${escapeHtml(name)}</span>
</nav>

<div class="product-language" role="group" aria-label="Choose language">
  <button
    type="button"
    class="product-language-button"
    data-language="en"
    aria-pressed="true"
  >English</button>

  <button
    type="button"
    class="product-language-button"
    data-language="hi"
    aria-pressed="false"
  >हिन्दी</button>
</div>
</div>

<div class="product-detail-grid${imageMarkup ? "" : " no-image"}">

${imageMarkup ? `<div class="product-image-wrap">${imageMarkup}</div>` : ""}

<section>

  <!-- One heading for both languages: script.js switches data-en/data-hi. -->
  <p class="product-category" data-en="${escapeHtml(category)}" data-hi="${escapeHtml(categoryHi)}">${escapeHtml(category)}</p>
  <h1 data-en="${escapeHtml(name)}" data-hi="${escapeHtml(nameHi)}">${escapeHtml(name)}</h1>

  <div class="product-copy" data-copy="en">

    <div class="product-meta">
      <p class="product-stock ${available ? "available" : ""}">${escapeHtml(stockLabel)}</p>
      ${brandLine("Brand", brandName)}
    </div>

    ${visiblePrice}

${buyBox(false, whatsappUrl)}

    <div class="product-description">${markdownToHtml(description)}</div>
${specsTable("Specifications", false)}
${longDescription ? `
    <div class="product-actions product-actions-end">
      <a
        class="button button-primary"
        href="${escapeHtml(whatsappUrl)}"
        target="_blank"
        rel="noopener noreferrer"
      >${icon("whatsapp")}<span>Ask for price on WhatsApp</span></a>
    </div>` : ""}
  </div>

  <div class="product-copy" data-copy="hi" lang="hi" hidden>

    <div class="product-meta">
      <p class="product-stock ${available ? "available" : ""}">${escapeHtml(stockLabelHi)}</p>
      ${brandLine("ब्रांड", brandNameHi)}
    </div>

    ${visiblePrice}

${buyBox(true, hindiWhatsappUrl)}

    <div class="product-description">${markdownToHtml(descriptionHi)}</div>
${specsTable("विशेषताएँ", true)}
${longDescription ? `
    <div class="product-actions product-actions-end">
      <a
        class="button button-primary"
        href="${escapeHtml(hindiWhatsappUrl)}"
        target="_blank"
        rel="noopener noreferrer"
      >${icon("whatsapp")}<span>WhatsApp पर कीमत पूछें</span></a>
    </div>` : ""}
  </div>

  <a class="back-link" href="/products.html">${icon("arrow-left")}<span data-back-link>Back to product catalogue</span></a>

</section>
</div>
</main>

<div class="sticky-cta" data-sticky-cta inert>
  <a class="button button-primary" href="${escapeHtml(whatsappUrl)}" data-href-en="${escapeHtml(whatsappUrl)}" data-href-hi="${escapeHtml(hindiWhatsappUrl)}" target="_blank" rel="noopener noreferrer">${icon("whatsapp")}<span data-en="Ask for price" data-hi="कीमत पूछें">Ask for price</span></a>
  <a class="button button-light button-call" href="${escapeHtml(phoneHref)}" aria-label="Call the shop" data-label-en="Call the shop" data-label-hi="दुकान पर कॉल करें">${icon("phone")}</a>
</div>

${siteLayout.footer}

<script>
(() => {
  const buttons = document.querySelectorAll(".product-language-button");
  const copies = document.querySelectorAll(".product-copy");
  const backLink = document.querySelector("[data-back-link]");

  function setLanguage(language, syncGlobal = true) {
    const selectedLanguage = language === "hi" ? "hi" : "en";

    copies.forEach(copy => {
      copy.hidden = copy.dataset.copy !== selectedLanguage;
    });

    buttons.forEach(button => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.language === selectedLanguage)
      );
    });

    if (backLink) {
      backLink.textContent = selectedLanguage === "hi"
        ? "सभी उत्पादों की सूची"
        : "Back to product catalogue";
    }

    document.querySelectorAll("[data-href-en]").forEach(link => {
      link.href = selectedLanguage === "hi" ? link.dataset.hrefHi : link.dataset.hrefEn;
    });
    document.querySelectorAll("[data-label-en]").forEach(el => {
      el.setAttribute("aria-label", selectedLanguage === "hi" ? el.dataset.labelHi : el.dataset.labelEn);
    });

    // Product switch updates the shared site language. Header changes are
    // received below without calling back into the global controller.
    if (syncGlobal) {
      if (typeof window.setKisanLanguage === "function") {
        window.setKisanLanguage(selectedLanguage);
      } else {
        document.documentElement.lang = selectedLanguage;

        try {
          localStorage.setItem("kisan-hardware-language", selectedLanguage);
        } catch (_) {}

        document.dispatchEvent(new CustomEvent("kisan:language-change", {
          detail: { language: selectedLanguage }
        }));
      }
    }
  }

  document.addEventListener("kisan:language-change", event => {
    const language = event.detail && event.detail.language;

    if (language === "hi" || language === "en") {
      setLanguage(language, false);
    }
  });

  // Start with the language already selected by the shared site script.
  const initialLanguage = document.documentElement.lang === "hi" ? "hi" : "en";

  setLanguage(initialLanguage, false);

  buttons.forEach(button => {
    button.addEventListener("click", () => {
      setLanguage(button.dataset.language);
    });
  });
})();
</script>

</body>
</html>
`;
}


function makeCatalogueIndex(sourceHtml) {
  let html = sourceHtml;

  html = html.replace(
    /(href|src)="(?!https?:|\/\/|#|mailto:|tel:|\/)([^"]+)"/gi,
    (match, attr, value) =>
      `${attr}="/${value.replace(/^\.\//, "")}"`
  );

  html = html.replace(/<head>/i, '<head>\n<base href="/">');

  html = html.replace(
    /<title>Products \| Kisan Hardware &amp; Sanitary Store<\/title>/i,
    '<title>Products | Kisan Hardware &amp; Sanitary Store</title>'
  );

  return html;
}


// sitemap.xml is written by scripts/build-sitemap.mjs (run by scripts/build.mjs).


function main() {
  // An empty file (Pages CMS writes one when every product is removed) means no products.
  const products = readProducts(PRODUCT_DATA);

  if (!fs.existsSync(CATALOGUE_HTML)) {
    throw new Error(`Required catalogue file not found: ${CATALOGUE_HTML}`);
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  // Generate the product catalogue index.
  fs.writeFileSync(
    path.join(OUTPUT_DIR, "index.html"),
    makeCatalogueIndex(
      fs.readFileSync(CATALOGUE_HTML, "utf8")
    ),
    "utf8"
  );

  const used = new Set();
  const slugs = [];

  // Generate an individual page for every product.
  for (const product of products) {
    if (!product || !String(product.name || "").trim()) {
      console.warn("Skipping a product without a name.");
      continue;
    }

    const slug = safeSlug(product);

    if (!slug) {
      throw new Error(
        `Could not create a URL slug for product: ${product.name}`
      );
    }

    if (used.has(slug)) {
      throw new Error(
        `Duplicate product slug "${slug}". Give each product a unique URL Slug in Pages CMS.`
      );
    }

    used.add(slug);
    slugs.push(slug);

    const dir = path.join(OUTPUT_DIR, slug);

    fs.mkdirSync(dir, { recursive: true });

    fs.writeFileSync(
      path.join(dir, "index.html"),
      makeProductPage(product, slug),
      "utf8"
    );
  }


  console.log(
    `Generated ${slugs.length} product pages in /${OUTPUT_DIR}/.`
  );
}

main();

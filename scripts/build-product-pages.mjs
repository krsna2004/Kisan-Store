import fs from "node:fs";
import path from "node:path";
import { renderHeader, renderFooter } from "./site-layout.mjs";
import { readProducts } from "./lib/content.mjs";
import { loadSettings, absoluteUrl } from "./lib/settings.mjs";
import { srcsetAttributes, SIZES } from "./lib/images.mjs";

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
  // The highest heading level used in the description becomes <h2>, so headings
  // follow the page's <h1> without skipping a level (Lighthouse "heading-order").
  const levels = lines.map(l => (l.trim().match(/^(#{1,6})\s+/) || [])[1]).filter(Boolean).map(h => h.length);
  const top = levels.length ? Math.min(...levels) : 1;
  const output = [];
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
      // headings begin at H2. data-look keeps the size they had before
      // (one level below the Markdown level), so nothing changes visually.
      const level = Math.min(6, 2 + heading[1].length - top);
      const look = Math.min(6, heading[1].length + 1);
      const lookAttr = look !== level ? ` data-look="${look}"` : "";

      output.push(
        `<h${level}${lookAttr}>${markdownInline(heading[2])}</h${level}>`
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
  const shareImage = image ? SITE_URL + image : absoluteUrl(SETTINGS, SETTINGS.seo.defaultShareImage);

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

  const price =
    product.price !== undefined &&
    product.price !== null &&
    product.price !== ""
      ? Number(product.price)
      : null;

  const validPrice = Number.isFinite(price) && price >= 0;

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
    image: image
      ? [`${SITE_URL}${image.startsWith("/") ? image : "/" + image}`]
      : undefined,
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
    // never guessed.
    offers: validPrice ? {
      "@type": "Offer",
      url: canonical,
      priceCurrency: "INR",
      price: price.toFixed(2),
      availability: available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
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

  const stockLabel = available ? "Available" : "Unavailable";
  const stockLabelHi = available ? "उपलब्ध है" : "उपलब्ध नहीं है";

  const visiblePrice = validPrice
    ? `<p class="product-price">₹${price.toLocaleString("en-IN")}</p>`
    : "";

  const keywordsMarkup = keywords
    ? `<meta name="keywords" content="${escapeHtml(keywords)}">`
    : "";

  const hindiWhatsappUrl =
    `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
      `नमस्ते, कृपया ${nameHi} की कीमत और जानकारी बताएं। उत्पाद: ${canonical}`
    )}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#b91c1c">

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

<link rel="stylesheet" href="/style.css">
<link rel="icon" type="image/png" href="/favicon.png">
<script src="/script.js" defer></script>
<script src="/website-search.js" defer></script>

<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, "\\u003c")}</script>
<script type="application/ld+json">${JSON.stringify(breadcrumbSchema).replace(/</g, "\\u003c")}</script>

<style>
.product-detail {
  max-width: 900px;
  margin: 0 auto;
  padding: 24px 20px 44px;
}

.breadcrumbs {
  font-size: .9rem;
  margin: 0 0 20px;
  color: #64748b;
}

.breadcrumbs a {
  color: inherit;
  text-decoration: none;
}

.breadcrumbs a:hover {
  color: #b91c1c;
}

.product-language {
  display: flex;
  width: fit-content;
  align-items: center;
  gap: 3px;
  padding: 4px;
  margin: 0 auto 22px;
  border: 1px solid #e5e7eb;
  border-radius: 999px;
  background: #fff;
}

.product-language button {
  border: 0;
  border-radius: 999px;
  padding: 8px 14px;
  background: transparent;
  color: #4b5563;
  font: inherit;
  font-size: .88rem;
  cursor: pointer;
}

.product-language button[aria-pressed="true"] {
  background: #fff0f0;
  color: #b91c1c;
  font-weight: 700;
}

.product-detail-grid {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 22px;
}

.product-image-wrap {
  width: min(100%, 300px);
  aspect-ratio: 1 / 1;
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 22px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.product-image {
  display: block;
  width: 100%;
  height: 100%;
  padding: 14px;
  box-sizing: border-box;
  object-fit: contain;
}

.product-detail-grid > section {
  width: 100%;
  max-width: 660px;
  text-align: center;
}

.product-category {
  color: #b91c1c;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: .09em;
  font-size: .8rem;
  margin: 0 0 8px;
}

.product-detail h1 {
  font-size: clamp(1.9rem, 4vw, 2.5rem);
  margin: 0 0 14px;
  line-height: 1.15;
  letter-spacing: -.03em;
}

.product-stock {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  padding: 8px 16px;
  background: #fee2e2;
  color: #991b1b;
  font-size: .9rem;
  font-weight: 600;
  margin: 0 0 14px;
}

.product-stock.available {
  background: #dcfce7;
  color: #166534;
}

.product-price {
  font-size: 1.25rem;
  font-weight: 700;
  margin: 0 0 14px;
}

.product-brand {
  margin: 0 0 12px;
  color: #4b5563;
  font-size: .95rem;
}

.product-brand strong {
  color: var(--ink, #1f2937);
}

.product-specs {
  width: 100%;
  max-width: 600px;
  margin: 18px auto 0;
  border-collapse: collapse;
  text-align: left;
  font-size: .95rem;
}

.product-specs caption {
  text-align: left;
  font-weight: 700;
  color: var(--ink, #1f2937);
  margin-bottom: 8px;
}

.product-specs th,
.product-specs td {
  padding: 9px 10px;
  border-top: 1px solid #e5e7eb;
  vertical-align: top;
}

.product-specs th {
  width: 40%;
  color: #4b5563;
  font-weight: 600;
}

.product-description {
  max-width: 600px;
  margin: 8px auto 0;
  color: #4b5563;
  line-height: 1.8;
  font-size: 1rem;
}

.product-description {
  text-align: left;
}

.product-description h2,
.product-description h3,
.product-description h4,
.product-description h5,
.product-description h6 {
  color: var(--ink, #1f2937);
  line-height: 1.35;
  margin: 1.35em 0 .55em;
}

.product-description h2 { font-size: 1.35rem; }
.product-description h3 { font-size: 1.15rem; }
.product-description h4,
.product-description h5,
.product-description h6 { font-size: 1.05rem; }
.product-description [data-look="3"] { font-size: 1.15rem; }
.product-description [data-look="4"],
.product-description [data-look="5"],
.product-description [data-look="6"] { font-size: 1.05rem; }

.product-description p {
  margin: 0 0 1em;
}

.product-description ul,
.product-description ol {
  margin: .5em 0 1.1em;
  padding-left: 1.5em;
}

.product-description li {
  margin: .35em 0;
  padding-left: .15em;
}

.product-description a {
  color: #b91c1c;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.product-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 24px;
}

.product-actions a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  border-radius: 12px;
  padding: 12px 18px;
}

.product-actions .button-primary {
  box-shadow: 0 5px 14px rgba(185, 28, 28, .12);
}

.product-copy[hidden] {
  display: none !important;
}

.back-link {
  display: inline-block;
  margin-top: 26px;
  color: #b91c1c;
  font-weight: 600;
  text-decoration: none;
}

.back-link:hover {
  text-decoration: underline;
}

.product-footer {
  border-top: 1px solid #e5e7eb;
  padding: 20px;
  text-align: center;
  color: #64748b;
  font-size: .88rem;
  line-height: 1.7;
}

@media (min-width: 701px) {
  .product-image-wrap {
    width: 320px;
  }
}

@media (max-width: 700px) {
  .product-detail {
    padding: 20px 16px 34px;
  }

  .product-image-wrap {
    width: min(100%, 270px);
    border-radius: 18px;
  }

  .product-detail h1 {
    font-size: 2rem;
  }

  .product-description {
    font-size: .98rem;
  }

  .product-actions {
    flex-direction: column;
    gap: 10px;
  }

  .product-actions a {
    width: 100%;
    box-sizing: border-box;
  }
}
</style>
</head>

<body>
${siteLayout.header}

<main class="product-detail">

<nav class="breadcrumbs" aria-label="Breadcrumb">
  <a href="/">Home</a> /
  <a href="/products.html">Products</a> /
  <span>${escapeHtml(name)}</span>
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

<div class="product-detail-grid">

${imageMarkup ? `<div class="product-image-wrap">${imageMarkup}</div>` : ""}

<section>

  <!-- One heading for both languages: script.js switches data-en/data-hi. -->
  <p class="product-category" data-en="${escapeHtml(category)}" data-hi="${escapeHtml(categoryHi)}">${escapeHtml(category)}</p>
  <h1 data-en="${escapeHtml(name)}" data-hi="${escapeHtml(nameHi)}">${escapeHtml(name)}</h1>

  <div class="product-copy" data-copy="en">

    <p class="product-stock ${available ? "available" : ""}">
      ${escapeHtml(stockLabel)}
    </p>

    ${visiblePrice}

    ${brandLine("Brand", brandName)}

    <div class="product-description">${markdownToHtml(description)}</div>
${specsTable("Specifications", false)}

    <div class="product-actions">
      <a
        class="button button-primary"
        href="${escapeHtml(whatsappUrl)}"
        target="_blank"
        rel="noopener noreferrer"
      >Ask for Price on WhatsApp</a>

      <a class="button" href="/products.html">Browse all products</a>
    </div>
  </div>

  <div class="product-copy" data-copy="hi" lang="hi" hidden>

    <p class="product-stock ${available ? "available" : ""}">
      ${escapeHtml(stockLabelHi)}
    </p>

    ${visiblePrice}

    ${brandLine("ब्रांड", brandNameHi)}

    <div class="product-description">${markdownToHtml(descriptionHi)}</div>
${specsTable("विशेषताएँ", true)}

    <div class="product-actions">
      <a
        class="button button-primary"
        href="${escapeHtml(hindiWhatsappUrl)}"
        target="_blank"
        rel="noopener noreferrer"
      >WhatsApp पर कीमत पूछें</a>

      <a class="button" href="/products.html">सभी उत्पाद देखें</a>
    </div>
  </div>

  <a class="back-link" href="/products.html" data-back-link>
    ← Back to product catalogue
  </a>

</section>
</div>
</main>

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
        ? "← सभी उत्पादों की सूची"
        : "← Back to product catalogue";
    }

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

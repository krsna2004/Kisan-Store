/* Homepage: product and buying-guide carousels populated from the CMS data files. */
(function () {
  "use strict";

  // Icons from the shared sprite (/assets/icons/sprite.svg); decorative.
  const icon = (name, extra = "") =>
    '<svg class="icon' + (extra ? " " + extra : "") + '" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-' + name + '"></use></svg>';

  const PRODUCTS_URL = "content/products.json";
  const BLOGS_URL = "content/blog-home.json";
  const WHATSAPP_URL = "https://wa.me/919667540112"; // kisan:whatsapp-number (set from content/settings/business.json by the build)
  const isHindi = () => document.documentElement.lang === "hi";

  function safeText(value, maxLength = 240) {
    return String(value == null ? "" : value).trim().slice(0, maxLength);
  }

  // Cuts at a word, with "…", so a card never ends in half a word.
  function shorten(value, maxLength) {
    const text = String(value == null ? "" : value).trim();
    if (text.length <= maxLength) return text;
    return text.slice(0, maxLength).replace(/\s+\S*$/, "").replace(/[\s,;:–-]+$/, "") + "…";
  }

  // Product descriptions are Markdown (product pages render it). A card shows a
  // plain excerpt: heading lines dropped, list, link and emphasis marks removed.
  // Same as plainExcerpt() in scripts/build-homepage.mjs.
  function plainExcerpt(value, maxLength) {
    const lines = String(value == null ? "" : value).split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean);
    const body = lines.filter(function (line) { return !/^#{1,6}\s/.test(line); });
    const text = (body.length ? body : lines).map(function (line) {
      return line.replace(/^#{1,6}\s+/, "").replace(/^(?:[-*+]|\d+[.)])\s+/, "").replace(/^>\s?/, "");
    }).join(" ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__)(.+?)\1/g, "$2")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\s+/g, " ");
    return shorten(text, maxLength);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      })[char];
    });
  }

  function localized(en, hi) {
    return isHindi() ? (hi || en) : en;
  }

  // Smaller photo versions for phones, written by the build (scripts/lib/images.mjs).
  const validSrcset = value => typeof value === "string" && /^[A-Za-z0-9_\-\/., ]+$/.test(value);
  const srcsetAttr = value => validSrcset(value) ? ' srcset="' + value + '" sizes="(max-width: 860px) and (min-resolution: 2.5dppx) 150px, (max-width: 860px) 200px, 300px"' : "";

  function normalizedCategory(product) {
    return safeText(product.category, 100).toLowerCase();
  }

  function isHardware(product) {
    const category = normalizedCategory(product);
    return /hardware|tools?|fasteners?|locks?|hinges?|paint|building|repair|general/.test(category);
  }

  function isPlumbingSanitary(product) {
    const category = normalizedCategory(product);
    return /plumb|sanitary|sanit(ar|er)y|bathroom|water|pipe|tap|faucet|basin|tank|shower|fitting/.test(category);
  }

  function productCard(product) {
    const name = safeText(isHindi() ? (product.name_hi || product.name) : product.name, 140);
    const category = safeText(isHindi() ? (product.category_hi || product.category) : product.category, 80);
    const description = plainExcerpt(isHindi() ? (product.description_hi || product.description) : product.description, 220);
    const rawImage = safeText(product.image, 300);
    const safeImage = rawImage && !/^(?:[a-z]+:|\/\/|\/)/i.test(rawImage) && !rawImage.split("/").includes("..");
    const available = product.available === true || product.available === "true";
    const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(product.slug || "")) ? product.slug : "";
    const imageMarkup = safeImage
      ? '<img src="' + escapeHtml(rawImage) + '"' + srcsetAttr(product.image_srcset) + ' alt="' + escapeHtml(name) + '" loading="lazy" onerror="this.hidden=true">'
      : '<div class="product-preview-placeholder" aria-hidden="true">' + icon("package") + '</div>';
    const message = encodeURIComponent(localized("Namaste, please tell me about " + name + ".", "नमस्ते, कृपया " + name + " के बारे में बताएं।"));
    return '<article class="product-preview-card">' +
      '<div class="product-preview-image">' + imageMarkup + '</div>' +
      '<div class="product-preview-copy">' +
      (category ? '<p class="card-kicker">' + escapeHtml(category) + '</p>' : '') +
      '<h4>' + (slug ? '<a class="product-preview-link" href="/products/' + escapeHtml(slug) + '/">' + escapeHtml(name) + '</a>' : escapeHtml(name)) + '</h4>' +
      (description ? '<p>' + escapeHtml(description) + '</p>' : '') +
      '<p class="product-availability' + (available ? '' : ' is-unavailable') + '">' + escapeHtml(available ? localized("Available", "उपलब्ध है") : localized("Currently unavailable", "फिलहाल उपलब्ध नहीं")) + '</p>' +
      '<a class="inline-link" href="' + WHATSAPP_URL + '?text=' + message + '" target="_blank" rel="noopener noreferrer">' +
      icon("whatsapp", "icon-wa") + '<span>' + escapeHtml(localized("Ask for price", "कीमत पूछें")) + '</span></a>' +
      '</div></article>';
  }

  // The last card of each product row opens the catalogue (same markup as
  // scripts/build-homepage.mjs), so a short row does not end in empty space.
  function moreProductsCard() {
    const title = ["See all products", "सभी उत्पाद देखें"];
    const text = ["Browse the full catalogue by category, or search it.", "पूरा कैटलॉग श्रेणी के अनुसार देखें या खोजें।"];
    const span = (tag, pair) => '<' + tag + ' data-en="' + pair[0] + '" data-hi="' + pair[1] + '">' + localized(pair[0], pair[1]) + '</' + tag + '>';
    return '<a class="product-preview-more" href="/products.html">' +
      '<span class="product-preview-more-icon" aria-hidden="true">' + icon("arrow-right", "icon-arrow") + '</span>' +
      span("strong", title) + span("span", text) + '</a>';
  }

  // Carousel settings written by the build (Pages CMS "Homepage" > Products Section):
  // data-categories = category names, data-featured = product slugs shown first.
  function carouselSetting(target, name) {
    try {
      const value = JSON.parse(target.getAttribute("data-" + name) || "null");
      return Array.isArray(value) ? value.map(String) : null;
    } catch (_) { return null; }
  }

  function renderCategory(targetId, statusId, products, predicate, emptyMessageEn, emptyMessageHi) {
    const target = document.getElementById(targetId);
    const status = document.getElementById(statusId);
    if (!target) return;

    const isAvailable = product => product && product.name && (product.available === true || product.available === "true");
    const categories = carouselSetting(target, "categories");
    const featured = carouselSetting(target, "featured") || [];
    const inCarousel = categories ? product => categories.indexOf(String(product.category || "")) !== -1 : predicate;
    const picked = featured
      .map(slug => products.find(product => product && product.slug === slug))
      .filter(isAvailable);
    const matching = picked.concat(products.filter(function (product) {
      return isAvailable(product) && inCarousel(product) && picked.indexOf(product) === -1;
    })).slice(0, 10);

    if (!matching.length) {
      target.innerHTML = '<p class="carousel-empty">' + escapeHtml(localized(emptyMessageEn, emptyMessageHi)) + '</p>';
      if (status) status.textContent = "";
      return;
    }

    target.innerHTML = matching.map(productCard).join("") + moreProductsCard();
    if (status) status.textContent = localized(
      matching.length + (matching.length === 1 ? " product shown." : " products shown."),
      matching.length + " उत्पाद दिखाए जा रहे हैं।"
    );
  }

  // Fetch each data file once; language switches re-render from memory.
  const cache = {};
  function getJson(url) {
    if (!cache[url]) {
      cache[url] = fetch(url).then(response => {
        if (!response.ok) throw new Error("Could not load " + url);
        return response.json();
      });
      cache[url].catch(() => { delete cache[url]; });
    }
    return cache[url];
  }

  async function loadProducts() {
    try {
      const products = await getJson(PRODUCTS_URL);
      if (!Array.isArray(products)) throw new Error("Product catalogue must be a JSON array");

      renderCategory("hardware-carousel", "hardware-carousel-status", products, isHardware,
        "Hardware products will appear here soon.",
        "हार्डवेयर उत्पाद जल्द ही यहाँ दिखाई देंगे।");
      renderCategory("plumbing-carousel", "plumbing-carousel-status", products, isPlumbingSanitary,
        "Plumbing and sanitary products will appear here soon.",
        "प्लंबिंग और सैनिटरी उत्पाद जल्द ही यहाँ दिखाई देंगे।");
    } catch (error) {
      ["hardware-carousel", "plumbing-carousel"].forEach(function (id) {
        const target = document.getElementById(id);
        if (target) target.innerHTML = '<p class="carousel-empty">' +
          escapeHtml(localized("Products could not load right now. Please visit the full catalogue.", "अभी उत्पाद लोड नहीं हो सके। कृपया पूरी उत्पाद सूची देखें।")) +
          '</p>';
      });
      console.error("Homepage product catalogue error:", error);
    }
  }

  function blogCard(post) {
    const card = document.createElement("article");
    card.className = "blog-preview-card";

    const imagePath = safeText(post.image, 300);
    const safeImage = imagePath && !/^(?:[a-z]+:|\/\/|\/)/i.test(imagePath) && !imagePath.split("/").includes("..");
    if (safeImage) {
      const cardSizes = "(max-width: 860px) and (min-resolution: 2.5dppx) 150px, (max-width: 860px) 200px, 300px";
      const image = document.createElement("img");
      image.src = imagePath;
      if (validSrcset(post.image_srcset)) { image.srcset = post.image_srcset; image.sizes = cardSizes; }
      if (post.image_w && post.image_h) { image.width = Number(post.image_w); image.height = Number(post.image_h); }
      image.alt = safeText(post.image_alt || post.title || "The Kisan Store buying guide", 180);
      image.loading = "lazy";
      if (validSrcset(post.image_avif) && validSrcset(post.image_webp)) {
        const pic = document.createElement("picture");
        const sAvif = document.createElement("source");
        sAvif.type = "image/avif"; sAvif.srcset = post.image_avif; sAvif.sizes = cardSizes;
        const sWebp = document.createElement("source");
        sWebp.type = "image/webp"; sWebp.srcset = post.image_webp; sWebp.sizes = cardSizes;
        pic.append(sAvif, sWebp, image);
        card.appendChild(pic);
      } else {
        card.appendChild(image);
      }
    }

    const copy = document.createElement("div");
    copy.className = "blog-preview-copy";
    const kicker = document.createElement("p");
    kicker.className = "card-kicker";
    kicker.textContent = safeText(localized(post.category, post.category_hi) || localized("BUYING GUIDE", "खरीदारी गाइड"), 60);
    const heading = document.createElement("h3");
    heading.textContent = safeText(localized(post.title, post.title_hi) || localized("Buying guide", "खरीदारी गाइड"), 140);
    const description = document.createElement("p");
    description.textContent = shorten(localized(post.description, post.description_hi) || localized("Read practical advice from The Kisan Store.", "द किसान स्टोर की उपयोगी सलाह पढ़ें।"), 220);
    const link = document.createElement("a");
    link.className = "inline-link";
    link.href = typeof post.url === "string" && /^\/blog\/[a-z0-9-]+\/$/.test(post.url)
      ? post.url
      : "/blog/" + encodeURIComponent(safeText(post.slug, 180)) + "/";
    link.innerHTML = '<span>' + escapeHtml(localized("Read article", "लेख पढ़ें")) + '</span>' + icon("arrow-right", "icon-arrow");
    copy.append(kicker, heading, description, link);
    card.appendChild(copy);
    return card;
  }

  async function loadBlogs() {
    const carousel = document.getElementById("blog-carousel");
    const status = document.getElementById("blog-carousel-status");
    if (!carousel) return;

    try {
      const posts = await getJson(BLOGS_URL);
      const all = Array.isArray(posts)
        ? posts.filter(post => post && post.status === "Published" && post.slug && post.title)
        : [];
      // Featured guides (Pages CMS "Homepage" > Buying Guides Section) first, then the newest.
      const featured = carouselSetting(carousel, "featured") || [];
      const picked = featured.map(slug => all.find(post => post.slug === slug)).filter(Boolean);
      const published = picked.concat(all.filter(post => picked.indexOf(post) === -1)).slice(0, 8);

      if (!published.length) {
        carousel.innerHTML = '<p class="carousel-empty">' +
          escapeHtml(localized("Published blog posts will appear here automatically.", "प्रकाशित ब्लॉग यहाँ अपने आप दिखाई देंगे।")) +
          '</p>';
        if (status) status.textContent = localized("Visit the blog page for all guides.", "सभी गाइड के लिए ब्लॉग पेज देखें।");
        return;
      }

      carousel.replaceChildren();
      published.forEach(post => carousel.appendChild(blogCard(post)));
      if (status) status.textContent = localized("Latest published articles from The Kisan Store.", "द किसान स्टोर के नवीनतम प्रकाशित लेख।");
    } catch (error) {
      if (status) status.textContent = localized("Visit the blog page to explore published guides.", "प्रकाशित गाइड देखने के लिए ब्लॉग पेज पर जाएँ।");
      console.error("Homepage blog index error:", error);
    }
  }

  // Announcement banner: hidden once its Store Update has expired, even before the
  // next daily rebuild removes it.
  const announcement = document.getElementById("home-announcement");
  if (announcement) {
    const expiry = announcement.getAttribute("data-expiry");
    const now = new Date();
    const today = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
    if (expiry && today > expiry) announcement.hidden = true;
  }

  function refreshDynamicContent() {
    loadProducts();
    loadBlogs();
  }

  // The build has already written the English cards into the page, so the data
  // files are only downloaded for Hindi (and to go back to English afterwards).
  let rendered = "en";
  function onLanguage() {
    const language = isHindi() ? "hi" : "en";
    if (language === rendered) return;
    rendered = language;
    refreshDynamicContent();
  }
  onLanguage();
  document.addEventListener("kisan:language-change", onLanguage);
})();

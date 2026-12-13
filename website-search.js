/* The Kisan Store – website-wide search.
   Adds a search box (wide screens) or search button (narrow screens) to the
   header. The search index is built lazily on first use, so pages do not
   download anything extra until a visitor actually searches. */
(() => {
  "use strict";

  if (document.getElementById("kisanSearchRoot")) return;

  // Pages whose visible text is searchable.
  const STATIC_PAGES = [
    ["/", "pages"], ["/products.html", "pages"], ["/trade-partners.html", "pages"],
    ["/blog.html", "pages"], ["/media.html", "pages"], ["/updates.html", "pages"],
    ["/contact.html", "pages"], ["/reviews.html", "pages"], ["/astawan/", "pages"]
  ];

  // CMS-generated content indexes.
  const CONTENT_INDEXES = [
    ["/content/products-index.json", "products"],
    ["/content/blog-index.json", "blog"],
    ["/content/updates-index.json", "updates"],
    ["/content/media-index.json", "media"],
    ["/content/astawan-index.json", "astawan"]
  ];

  const root = document.createElement("div");
  root.id = "kisanSearchRoot";
  root.innerHTML = `
    <div class="ks-header-search">
      <form class="ks-desktop-form" role="search">
        <label class="ks-sr-only" for="ksDesktopInput">Search the whole website</label>
        <svg class="icon ks-search-icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-search"></use></svg>
        <input id="ksDesktopInput" type="search" autocomplete="off" placeholder="Search the site…">
        <button type="submit" aria-label="Search"><svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-arrow-right"></use></svg></button>
      </form>
      <div class="ks-desktop-results" id="ksDesktopResults" hidden></div>
      <button class="ks-mobile-trigger" type="button" aria-label="Open website search" aria-haspopup="dialog">
        <svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-search"></use></svg>
      </button>
    </div>
    <section class="ks-search-overlay" id="ksSearchOverlay" aria-hidden="true">
      <div class="ks-search-panel" role="dialog" aria-modal="true" aria-labelledby="ksSearchTitle">
        <div class="ks-search-panel-head">
          <div class="ks-search-brand">
            <span class="ks-search-brand-mark" aria-hidden="true">KH</span>
            <span><strong id="ksSearchTitle">Search The Kisan Store</strong><small>Pages, guides, updates and media</small></span>
          </div>
          <button class="ks-close" type="button" aria-label="Close search"><svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-close"></use></svg></button>
        </div>
        <form class="ks-mobile-form" role="search">
          <svg class="icon ks-search-icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-search"></use></svg>
          <label class="ks-sr-only" for="ksMobileInput">Search the whole website</label>
          <input id="ksMobileInput" type="search" autocomplete="off" placeholder="Search anything on The Kisan Store…">
          <button type="submit" aria-label="Submit search"><svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-arrow-right"></use></svg></button>
        </form>
        <p class="ks-search-hint" id="ksSearchHint">Search across the entire website.</p>
        <div class="ks-results" id="ksOverlayResults" aria-live="polite"></div>
        <div class="ks-search-footer"><span class="ks-yellow-dot"></span> The Kisan Store · Hardware &amp; Sanitary</div>
      </div>
    </section>`;
  document.body.appendChild(root);

  const headerSearch = root.querySelector(".ks-header-search");
  document.querySelector(".site-header .header-actions")?.prepend(headerSearch);

  const desktopForm = headerSearch.querySelector(".ks-desktop-form");
  const desktopInput = document.getElementById("ksDesktopInput");
  const desktopResults = document.getElementById("ksDesktopResults");
  const mobileTrigger = headerSearch.querySelector(".ks-mobile-trigger");
  const overlay = document.getElementById("ksSearchOverlay");
  const panel = overlay.querySelector(".ks-search-panel");
  const mobileForm = overlay.querySelector(".ks-mobile-form");
  const mobileInput = document.getElementById("ksMobileInput");
  const overlayResults = document.getElementById("ksOverlayResults");
  const hint = document.getElementById("ksSearchHint");
  const closeButton = overlay.querySelector(".ks-close");

  const searchItems = [];
  const seen = new Set();
  let loadPromise = null;
  let lastFocus = null;

  const lang = () => (document.documentElement.lang === "hi" ? "hi" : "en");
  const TEXT = {
    hi: {
      desktop: "साइट पर खोजें…", mobile: "द किसान स्टोर पर कुछ भी खोजें…",
      title: "द किसान स्टोर खोजें", subtitle: "पेज, जानकारी, अपडेट और मीडिया",
      hint: "पूरी वेबसाइट में खोजें।", start: "खोजने के लिए कुछ लिखें।",
      none: "कोई परिणाम नहीं मिला। दूसरे शब्द आज़माएँ।", loading: "वेबसाइट खोज तैयार हो रही है…",
      results: "परिणाम",
      pages: "पेज", blog: "जानकारी", updates: "अपडेट", media: "मीडिया", products: "उत्पाद", astawan: "अस्तावन"
    },
    en: {
      desktop: "Search the site…", mobile: "Search anything on The Kisan Store…",
      title: "Search The Kisan Store", subtitle: "Pages, guides, updates and media",
      hint: "Search across the entire website.", start: "Start typing to search the website.",
      none: "No results found. Try different words.", loading: "Preparing website search…",
      results: "results",
      pages: "Page", blog: "Guide", updates: "Update", media: "Media", products: "Product", astawan: "Astawan"
    }
  };
  const words = () => TEXT[lang()];
  const ICONS = { blog: "book", updates: "bell", media: "image", products: "package", pages: "home", astawan: "map", reviews: "star" };
  const iconSvg = name => `<svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-${name}"></use></svg>`;

  function updateLanguageText() {
    const w = words();
    desktopInput.placeholder = w.desktop;
    mobileInput.placeholder = w.mobile;
    document.getElementById("ksSearchTitle").textContent = w.title;
    overlay.querySelector(".ks-search-brand small").textContent = w.subtitle;
    hint.textContent = w.hint;
  }

  const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);

  function firstString(obj, keys) {
    for (const key of keys) {
      const value = obj?.[key];
      if ((typeof value === "string" || typeof value === "number") && String(value).trim()) {
        return String(value).trim();
      }
    }
    return "";
  }

  // CMS descriptions are Markdown. Results show plain body text without the
  // headings (same rules as plainExcerpt() in home.js).
  function plainText(value) {
    const lines = String(value || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const body = lines.filter(line => !/^#{1,6}\s/.test(line));
    return (body.length ? body : lines)
      .map(line => line.replace(/^#{1,6}\s+/, "").replace(/^(?:[-*+]|\d+[.)])\s+/, "").replace(/^>\s?/, ""))
      .join(" ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__)(.+?)\1/g, "$2").replace(/`([^`]+)`/g, "$1")
      .replace(/\s+/g, " ").trim();
  }

  function addItem({ title, description = "", type = "pages", url, keywords = "", titleHi = "", descriptionHi = "" }) {
    if (!title || !url) return;
    const key = `${url}|${title}`.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    searchItems.push({ title, description, titleHi, descriptionHi, type, url, text: `${title} ${description} ${keywords}`.toLowerCase() });
  }

  function addStaticPage(url, html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const title = doc.querySelector("title")?.textContent?.trim() || url;
    const description = doc.querySelector('meta[name="description"]')?.content || "";
    const main = doc.querySelector("main") || doc.body;
    const text = (main?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 1400);
    addItem({ title, description: `${description} ${text}`.trim(), url });
  }

  function addContentItem(item, type) {
    if (!item || typeof item !== "object") return;

    const status = firstString(item, ["status"]);
    if (status && status.toLowerCase() !== "published") return;
    if (type === "products" && item.available === false) return;

    const title = firstString(item, ["title", "name", "caption"]);
    const titleHi = firstString(item, ["title_hi", "name_hi", "caption_hi"]);
    if (!title && !titleHi) return;

    const slug = firstString(item, ["slug"]);
    let url = firstString(item, ["url"]);
    if (!url || /^javascript:/i.test(url)) {
      url = {
        blog: slug ? `/blog/${encodeURIComponent(slug)}/` : "/blog.html",
        products: slug ? `/products/${encodeURIComponent(slug)}/` : "/products.html",
        astawan: slug ? `/astawan/${encodeURIComponent(slug)}/` : "/astawan/",
        updates: "/updates.html",
        media: "/media.html"
      }[type] || "/";
    }

    const tags = Array.isArray(item.tags) ? item.tags.join(" ") : firstString(item, ["tags"]);
    const keywords = Array.isArray(item.search_keywords) ? item.search_keywords.join(" ") : firstString(item, ["search_keywords"]);

    const descriptionHi = plainText(firstString(item, ["description_hi", "message_hi", "caption_hi"]));
    addItem({
      title: title || titleHi,
      description: plainText(firstString(item, ["description", "message", "caption", "image_alt"])),
      titleHi,
      descriptionHi,
      type,
      url,
      keywords: [
        titleHi,
        descriptionHi,
        firstString(item, ["category"]), firstString(item, ["category_hi"]),
        firstString(item, ["brand"]), tags, keywords
      ].filter(Boolean).join(" ")
    });
  }

  function loadSearchIndex() {
    if (loadPromise) return loadPromise;

    const pages = STATIC_PAGES.map(async ([url]) => {
      try {
        const response = await fetch(url);
        if (response.ok) addStaticPage(url, await response.text());
      } catch (_) { /* skip unavailable pages */ }
    });

    const indexes = CONTENT_INDEXES.map(async ([url, type]) => {
      try {
        const response = await fetch(url);
        if (!response.ok) return;
        const text = await response.text();
        const data = text.trim() ? JSON.parse(text) : [];
        (Array.isArray(data) ? data : []).forEach(item => addContentItem(item, type));
      } catch (_) { /* skip unavailable or invalid indexes */ }
    });

    loadPromise = Promise.all([...pages, ...indexes]);
    return loadPromise;
  }

  function rank(item, tokens) {
    let score = 0;
    const title = item.title.toLowerCase();
    for (const token of tokens) {
      if (!item.text.includes(token)) return 0;
      score += 2;
      if (title === token) score += 12;
      else if (title.includes(token)) score += 7;
    }
    return score;
  }

  function resultMarkup(item) {
    const w = words();
    const hindi = lang() === "hi";
    const title = (hindi && item.titleHi) || item.title;
    const desc = ((hindi && item.descriptionHi) || item.description).slice(0, 180);
    return `<a class="ks-result" href="${escapeHtml(item.url)}">
      <span class="ks-result-icon" aria-hidden="true">${iconSvg(ICONS[item.type] || "search")}</span>
      <span class="ks-result-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(w[item.type] || w.pages)}${desc ? " · " + escapeHtml(desc) : ""}</small></span>
      <span class="ks-result-arrow" aria-hidden="true">${iconSvg("chevron-right")}</span>
    </a>`;
  }

  function renderResults(query, target) {
    const w = words();
    const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);

    if (!tokens.length) {
      target.innerHTML = `<p class="ks-result-message">${w.start}</p>`;
    } else {
      const results = searchItems
        .map(item => ({ item, score: rank(item, tokens) }))
        .filter(entry => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 10)
        .map(entry => entry.item);

      const label = lang() === "hi" ? w.results : (results.length === 1 ? "result" : w.results);
      target.innerHTML = results.length
        ? `<div class="ks-result-count">${results.length} ${label}</div>${results.map(resultMarkup).join("")}`
        : `<p class="ks-result-message">${w.none}</p>`;
    }
    target.hidden = false;
  }

  async function search(query, target) {
    if (!loadPromise) {
      target.innerHTML = `<p class="ks-result-message">${words().loading}</p>`;
      target.hidden = false;
    }
    await loadSearchIndex();
    renderResults(query, target);
  }

  function debounce(fn, delay) {
    let timer = 0;
    return (...args) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fn(...args), delay);
    };
  }

  /* Overlay (narrow screens) */
  function openOverlay() {
    lastFocus = document.activeElement;
    overlay.classList.add("is-open");
    overlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("ks-search-open");
    mobileInput.value = desktopInput.value;
    search(mobileInput.value, overlayResults);
    window.setTimeout(() => mobileInput.focus(), 30);
  }

  function closeOverlay() {
    overlay.classList.remove("is-open");
    overlay.setAttribute("aria-hidden", "true");
    document.body.classList.remove("ks-search-open");
    lastFocus?.focus?.();
  }

  const isOverlayOpen = () => overlay.classList.contains("is-open");

  /* Events */
  desktopInput.addEventListener("focus", () => loadSearchIndex(), { once: true });
  desktopInput.addEventListener("input", debounce(() => search(desktopInput.value, desktopResults), 120));
  mobileInput.addEventListener("input", debounce(() => search(mobileInput.value, overlayResults), 120));

  desktopForm.addEventListener("submit", event => {
    event.preventDefault();
    if (desktopInput.value.trim()) search(desktopInput.value, desktopResults);
    else desktopInput.focus();
  });

  mobileForm.addEventListener("submit", event => {
    event.preventDefault();
    if (mobileInput.value.trim()) search(mobileInput.value, overlayResults);
    else mobileInput.focus();
  });

  mobileTrigger.addEventListener("click", openOverlay);
  closeButton.addEventListener("click", closeOverlay);
  overlay.addEventListener("click", event => {
    if (event.target === overlay) closeOverlay();
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      if (isOverlayOpen()) closeOverlay();
      desktopResults.hidden = true;
    } else if (event.key === "Tab" && isOverlayOpen()) {
      // Keep focus inside the search dialog.
      const focusable = [...panel.querySelectorAll("a[href], button, input")].filter(el => el.getClientRects().length);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  document.addEventListener("click", event => {
    if (!headerSearch.contains(event.target)) desktopResults.hidden = true;
  });

  document.addEventListener("kisan:language-change", updateLanguageText);
  updateLanguageText();
})();

(() => {
  "use strict";
  // ES2018-compatible client script for /schemes/ (no optional chaining, nullish coalescing, flatMap, etc.).
  const validSet = value => typeof value === "string" && /^[A-Za-z0-9_\-\/., ]+$/.test(value);
  const srcsetAttr = (value, sizes) => validSet(value) ? ' srcset="' + value + '" sizes="' + sizes + '"' : "";
  const CHEVRON = side => '<svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-chevron-' + side + '"></use></svg>';

  const INDEX_URL = "/content/schemes-index.json";
  const PAGE_SIZE = 12;
  const BLOG_CARD_SIZES = "(max-width: 860px) and (min-resolution: 2.5dppx) 54vw, (max-width: 640px) 75vw, (max-width: 1000px) 46vw, 660px";
  const ARTICLE_CARD_SIZES = "(max-width: 860px) and (min-resolution: 2.5dppx) 54vw, (max-width: 640px) 75vw, (max-width: 1000px) 46vw, 380px";

  const list = document.getElementById("schemesList");
  const featured = document.getElementById("schemesFeatured");
  const pagination = document.getElementById("schemesPagination");
  const search = document.getElementById("schemesSearch");
  const picker = document.getElementById("schemesCategoryPicker");
  const trigger = document.getElementById("schemesCategoryTrigger");
  const label = document.getElementById("schemesCategoryLabel");
  const menu = document.getElementById("schemesCategoryMenu");
  const status = document.getElementById("schemesStatus");

  if (!list || !featured || !picker || !trigger || !label || !menu) return;

  let articles = [];
  let loaded = false;
  let selectedCategory = "";
  const pageMatch = location.pathname.match(/\/page\/(\d+)\//);
  let currentPage = pageMatch ? Math.max(1, parseInt(pageMatch[1], 10)) : 1;

  const escapeHTML = value => String(value == null ? "" : value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  function assetUrl(path) {
    const value = String(path || "").trim();
    if (/^(https?:)?\/\//i.test(value) || value.startsWith("/")) return value;
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return "";
    return "/" + value.replace(/^\.\//, "");
  }
  const isHindi = () => document.documentElement.lang === "hi";
  const t = (en, hi) => (isHindi() ? hi : en);
  const pick = (post, key) => (isHindi() && post[key + "_hi"] ? post[key + "_hi"] : post[key] || "");
  const dateLabel = value => {
    if (!value) return "";
    const d = new Date(value + "T00:00:00");
    return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString(isHindi() ? "hi-IN" : "en-IN", { day: "numeric", month: isHindi() ? "long" : "short", year: "numeric" });
  };
  const postURL = post => (typeof post.url === "string" && /^\/schemes\/[a-z0-9-]+\/$/.test(post.url))
    ? post.url
    : "/schemes/" + encodeURIComponent(post.slug || "") + "/";

  function imageMarkup(post, sizes) {
    if (!post.image) return "";
    const dims = post.image_w && post.image_h ? ' width="' + Number(post.image_w) + '" height="' + Number(post.image_h) + '"' : "";
    const img = '<img src="' + escapeHTML(assetUrl(post.image)) + '"' + srcsetAttr(post.image_srcset, sizes) + ' alt="' + escapeHTML(post.image_alt || post.title) + '"' + dims + ' loading="lazy">';
    if (validSet(post.image_avif) && validSet(post.image_webp)) {
      return '<picture><source type="image/avif" srcset="' + post.image_avif + '" sizes="' + sizes + '"><source type="image/webp" srcset="' + post.image_webp + '" sizes="' + sizes + '">' + img + '</picture>';
    }
    return img;
  }

  function card(post) {
    return '<article class="astawan-article-card">' + imageMarkup(post, ARTICLE_CARD_SIZES) +
      '<div class="astawan-article-copy"><p class="astawan-article-category">' + escapeHTML(pick(post, "category") || t("Government Schemes", "सरकारी योजनाएँ")) +
      '</p><h3><a href="' + postURL(post) + '">' + escapeHTML(pick(post, "title")) +
      '</a></h3><p>' + escapeHTML(pick(post, "description")) +
      '</p><div class="astawan-article-meta"><span>' + escapeHTML(dateLabel(post.date)) + '</span>' +
      (post.author ? '<span>' + escapeHTML(post.author) + '</span>' : '') + '</div></div></article>';
  }

  function setMenuOpen(open) {
    menu.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
  }

  function chooseCategory(value) {
    selectedCategory = value;
    currentPage = 1;
    const selectedOption = [...menu.querySelectorAll("[data-category]")].find(option => option.dataset.category === value);
    label.textContent = selectedOption ? selectedOption.firstChild.textContent.trim() : t("All categories", "सभी श्रेणियाँ");

    menu.querySelectorAll("[data-category]").forEach(option => {
      const selected = option.dataset.category === value;
      option.classList.toggle("is-selected", selected);
      option.setAttribute("aria-selected", String(selected));
      const check = option.querySelector(".catalog-category-check");
      if (check) check.textContent = selected ? "✓" : "";
    });

    setMenuOpen(false);
    render();
  }

  const configuredCategories = [...menu.querySelectorAll("[data-category]")]
    .filter(option => option.dataset.category)
    .map(option => ({
      name: option.dataset.category,
      en: option.dataset.labelEn || option.dataset.category,
      hi: option.dataset.labelHi || option.dataset.labelEn || option.dataset.category
    }));

  function renderCategoryOptions() {
    const byName = new Map();
    configuredCategories.forEach(cat => {
      byName.set(cat.name, { en: cat.en, hi: cat.hi });
    });
    articles.forEach(post => {
      if (post.category && !byName.has(post.category)) {
        byName.set(post.category, { en: post.category, hi: post.category_hi || post.category });
      } else if (post.category && post.category_hi) {
        const cur = byName.get(post.category);
        cur.hi = post.category_hi;
      }
    });
    const values = [...byName.keys()];
    const labelFor = value => {
      const entry = byName.get(value);
      return entry ? (isHindi() ? entry.hi : entry.en) : value;
    };
    const selected = value => value === selectedCategory;
    menu.innerHTML = '<button type="button" class="catalog-category-option' + (selected("") ? " is-selected" : "") + '" role="option" aria-selected="' + selected("") + '" data-category="">' + t("All categories", "सभी श्रेणियाँ") + '<span class="catalog-category-check">' + (selected("") ? "✓" : "") + '</span></button>' +
      values.map(value => '<button type="button" class="catalog-category-option' + (selected(value) ? " is-selected" : "") + '" role="option" aria-selected="' + selected(value) + '" data-category="' + escapeHTML(value) + '" data-label-en="' + escapeHTML(byName.get(value).en) + '" data-label-hi="' + escapeHTML(byName.get(value).hi) + '">' + escapeHTML(labelFor(value)) + '<span class="catalog-category-check">' + (selected(value) ? "✓" : "") + '</span></button>').join("");
    label.textContent = selectedCategory ? labelFor(selectedCategory) : t("All categories", "सभी श्रेणियाँ");
  }

  function renderPagination(totalPages) {
    if (!pagination) return;
    pagination.setAttribute("aria-label", t("Scheme pages", "योजना पृष्ठ"));
    if (totalPages <= 1) {
      pagination.innerHTML = "";
      pagination.hidden = true;
      return;
    }
    pagination.hidden = false;
    pagination.innerHTML =
      '<button type="button" data-page="' + (currentPage - 1) + '"' + (currentPage <= 1 ? " disabled" : "") + '>' +
      CHEVRON("left") + '<span>' + t("Previous", "पिछला") + '</span></button>' +
      '<span class="catalog-page-number">' + t("Page", "पृष्ठ") + ' ' + currentPage + ' ' + t("of", "में से") + ' ' + totalPages + '</span>' +
      '<button type="button" data-page="' + (currentPage + 1) + '"' + (currentPage >= totalPages ? " disabled" : "") + '>' +
      '<span>' + t("Next", "अगला") + '</span>' + CHEVRON("right") + '</button>';
  }

  function render() {
    if (!loaded && document.querySelector("#schemesList article, #schemesFeatured article")) return;
    const q = ((search && search.value) || "").trim().toLowerCase();
    const filtered = articles.filter(post =>
      (!selectedCategory || post.category === selectedCategory) &&
      (!q || [post.title, post.title_hi, post.description, post.description_hi, post.category, post.category_hi, Array.isArray(post.tags) ? post.tags.join(" ") : (post.tags || "")].join(" ").toLowerCase().includes(q))
    );

    const lead = filtered.find(post => post.featured);
    const rest = filtered.filter(post => post !== lead);
    const totalPages = Math.max(1, Math.ceil(rest.length / PAGE_SIZE));
    currentPage = Math.min(Math.max(1, currentPage), totalPages);
    const start = (currentPage - 1) * PAGE_SIZE;
    const pageItems = rest.slice(start, start + PAGE_SIZE);

    featured.innerHTML = (lead && currentPage === 1)
      ? '<article class="astawan-featured">' + imageMarkup(lead, BLOG_CARD_SIZES) + '<div class="astawan-featured-copy"><p class="astawan-article-category">' + t("Featured · ", "विशेष · ") + escapeHTML(pick(lead, "category") || t("Government Schemes", "सरकारी योजनाएँ")) + '</p><h3><a href="' + postURL(lead) + '">' + escapeHTML(pick(lead, "title")) + '</a></h3><p>' + escapeHTML(pick(lead, "description")) + '</p><p class="article-more"><a class="inline-link" href="' + postURL(lead) + '"><span>' + t("Read scheme details", "योजना विवरण पढ़ें") + '</span><svg class="icon icon-arrow" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-arrow-right"></use></svg></a></p></div></article>'
      : "";

    list.innerHTML = pageItems.length
      ? pageItems.map(card).join("")
      : filtered.length
        ? ""
        : '<p class="astawan-empty">' + (!articles.length
            ? t("Verified government scheme guides will appear here soon.", "सत्यापित सरकारी योजनाओं की जानकारी जल्द ही यहाँ दिखाई देगी।")
            : q
              ? t("No schemes match your search. Try another keyword or category.", "आपकी खोज से कोई योजना नहीं मिली। कोई दूसरा शब्द या श्रेणी चुनें।")
              : t("No schemes in this category yet.", "इस श्रेणी में अभी कोई योजना नहीं है।")) + '</p>';

    renderPagination(totalPages);
    if (status) {
      status.textContent = !filtered.length
        ? t("0 published schemes", "0 प्रकाशित योजनाएँ")
        : isHindi()
          ? filtered.length + " प्रकाशित योजनाएँ"
          : filtered.length + (filtered.length === 1 ? " published scheme" : " published schemes");
    }
  }

  trigger.addEventListener("click", () => setMenuOpen(menu.hidden));
  menu.addEventListener("click", event => {
    const option = event.target.closest("[data-category]");
    if (option) chooseCategory(option.dataset.category);
  });
  if (pagination) pagination.addEventListener("click", event => {
    const btn = event.target.closest("button[data-page]");
    if (!btn || btn.disabled) return;
    currentPage = Math.max(1, parseInt(btn.dataset.page, 10) || 1);
    render();
    const target = document.getElementById("schemesArticles");
    if (target && target.scrollIntoView) target.scrollIntoView({ behavior: "smooth" });
  });

  document.addEventListener("click", event => {
    if (!picker.contains(event.target)) setMenuOpen(false);
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) {
      setMenuOpen(false);
      trigger.focus();
    }
  });

  if (search) search.addEventListener("input", () => {
    currentPage = 1;
    render();
  });
  document.querySelectorAll("[data-category-link]").forEach(link => {
    link.addEventListener("click", () => chooseCategory(link.dataset.categoryLink));
  });

  async function init() {
    try {
      const response = await fetch(INDEX_URL, { cache: "no-cache" });
      if (!response.ok) throw new Error("Schemes index unavailable");
      const data = await response.json();
      articles = Array.isArray(data) ? data.filter(post => post && post.status === "Published" && post.slug && post.title) : [];
      loaded = true;
      renderCategoryOptions();
      render();
    } catch (error) {
      if (!list.querySelector("article") && !featured.querySelector("article")) {
        list.innerHTML = '<p class="astawan-empty">' + t("Government schemes could not be loaded right now. Please try again later.", "सरकारी योजनाएँ अभी लोड नहीं हो सकीं। कृपया बाद में फिर कोशिश करें।") + "</p>";
      }
      console.error(error);
    }
  }

  document.addEventListener("kisan:language-change", () => {
    if (!loaded) return;
    renderCategoryOptions();
    render();
  });

  init();
})();

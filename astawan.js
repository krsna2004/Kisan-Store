(() => {
  "use strict";
  // Smaller photo versions for phones, written by the build (scripts/lib/images.mjs).
  const srcsetAttr = (value, sizes) => typeof value === "string" && /^[A-Za-z0-9_\-\/., ]+$/.test(value) ? ' srcset="' + value + '" sizes="' + sizes + '"' : "";

  const INDEX_URL = "/content/astawan-index.json";
  const list = document.getElementById("astawanList");
  const featured = document.getElementById("astawanFeatured");
  const search = document.getElementById("astawanSearch");
  const picker = document.getElementById("astawanCategoryPicker");
  const trigger = document.getElementById("astawanCategoryTrigger");
  const label = document.getElementById("astawanCategoryLabel");
  const menu = document.getElementById("astawanCategoryMenu");
  const status = document.getElementById("astawanStatus");

  if (!list || !featured || !picker || !trigger || !label || !menu) return;

  let articles = [];
  let selectedCategory = "";

  const escapeHTML = value => String(value == null ? "" : value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  // CMS image paths are stored relative to the site root ("assets/images/x.webp");
  // resolve them from "/" so they also work on /astawan/ URLs.
  function assetUrl(path) {
    const value = String(path || "").trim();
    if (/^(https?:)?\/\//i.test(value) || value.startsWith("/")) return value;
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return "";
    return "/" + value.replace(/^\.\//, "");
  }
  // Language: follows the site-wide switch (script.js). Hindi fields are used when filled in.
  const isHindi = () => document.documentElement.lang === "hi";
  const t = (en, hi) => (isHindi() ? hi : en);
  const pick = (post, key) => (isHindi() && post[key + "_hi"] ? post[key + "_hi"] : post[key] || "");
  const dateLabel = value => {
    if (!value) return "";
    const d = new Date(value + "T00:00:00");
    return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString(isHindi() ? "hi-IN" : "en-IN",{day:"numeric",month:isHindi() ? "long" : "short",year:"numeric"});
  };

  function card(post) {
    const image = post.image ? '<img src="' + escapeHTML(assetUrl(post.image)) + '"' + srcsetAttr(post.image_srcset, "(max-width: 860px) and (min-resolution: 2.5dppx) 54vw, (max-width: 640px) 75vw, (max-width: 1000px) 46vw, 380px") + ' alt="' + escapeHTML(post.image_alt || post.title) + '" loading="lazy">' : "";
    return '<article class="astawan-article-card">' + image + '<div class="astawan-article-copy"><p class="astawan-article-category">' + escapeHTML(pick(post, "category") || t("Astawan", "अस्तावन")) + '</p><h3><a href="/astawan/' + encodeURIComponent(post.slug) + '/">' + escapeHTML(pick(post, "title")) + '</a></h3><p>' + escapeHTML(pick(post, "description")) + '</p><div class="astawan-article-meta"><span>' + escapeHTML(dateLabel(post.date)) + '</span>' + (post.author ? '<span>' + escapeHTML(post.author) + '</span>' : '') + '</div></div></article>';
  }

  function setMenuOpen(open) {
    menu.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
  }

  function chooseCategory(value) {
    selectedCategory = value;
    const selectedOption = [...menu.querySelectorAll("[data-category]")].find(option => option.dataset.category === value);
    label.textContent = selectedOption ? selectedOption.firstChild.textContent.trim() : t("All categories", "सभी विषय");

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

  function renderCategoryOptions() {
    const values = [...new Set(articles.map(post => post.category).filter(Boolean))].sort();
    const labelFor = value => { const post = articles.find(p => p.category === value); return post ? pick(post, "category") : value; };
    const selected = value => value === selectedCategory;
    menu.innerHTML = '<button type="button" class="catalog-category-option' + (selected("") ? " is-selected" : "") + '" role="option" aria-selected="' + selected("") + '" data-category="">' + t("All categories", "सभी विषय") + '<span class="catalog-category-check">' + (selected("") ? "✓" : "") + '</span></button>' +
      values.map(value => '<button type="button" class="catalog-category-option' + (selected(value) ? " is-selected" : "") + '" role="option" aria-selected="' + selected(value) + '" data-category="' + escapeHTML(value) + '">' + escapeHTML(labelFor(value)) + '<span class="catalog-category-check">' + (selected(value) ? "✓" : "") + '</span></button>').join("");
    label.textContent = selectedCategory ? labelFor(selectedCategory) : t("All categories", "सभी विषय");
  }

  function render() {
    // Until the index has loaded, the articles that came with the page stay.
    if (!articles.length && document.querySelector("#astawanList article, #astawanFeatured article")) return;
    const q = ((search && search.value) || "").trim().toLowerCase();
    const filtered = articles.filter(post =>
      (!selectedCategory || post.category === selectedCategory) &&
      (!q || [post.title,post.title_hi,post.description,post.description_hi,post.category,post.tags].join(" ").toLowerCase().includes(q))
    );

    const lead = filtered.find(post => post.featured);
    featured.innerHTML = lead
      ? '<article class="astawan-featured">' + (lead.image ? '<img src="' + escapeHTML(assetUrl(lead.image)) + '"' + srcsetAttr(lead.image_srcset, "(max-width: 860px) and (min-resolution: 2.5dppx) 54vw, (max-width: 640px) 75vw, (max-width: 1000px) 46vw, 660px") + ' alt="' + escapeHTML(lead.image_alt || lead.title) + '" loading="lazy">' : '') + '<div class="astawan-featured-copy"><p class="astawan-article-category">' + t("Featured · ", "विशेष · ") + escapeHTML(pick(lead, "category") || t("Astawan", "अस्तावन")) + '</p><h3><a href="/astawan/' + encodeURIComponent(lead.slug) + '/">' + escapeHTML(pick(lead, "title")) + '</a></h3><p>' + escapeHTML(pick(lead, "description")) + '</p><p class="article-more"><a class="inline-link" href="/astawan/' + encodeURIComponent(lead.slug) + '/">' + '<span>' + t("Read the story", "पूरी खबर पढ़ें") + '</span><svg class="icon icon-arrow" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-arrow-right"></use></svg></a></p></div></article>'
      : "";

    // Only say "no articles" when nothing matches: a lone featured story leaves the list empty.
    const rest = filtered.filter(post => post !== lead);
    list.innerHTML = rest.length
      ? rest.map(card).join("")
      : filtered.length
        ? ""
        : '<p class="astawan-empty">' + (!articles.length
            ? t("Astawan articles will appear here soon.", "अस्तावन के लेख जल्द ही यहाँ दिखाई देंगे।")
            : q
              ? t("No articles match your search. Try another keyword or topic.", "आपकी खोज से कोई लेख नहीं मिला। कोई दूसरा शब्द या विषय चुनें।")
              : t("No articles in this topic yet.", "इस विषय में अभी कोई लेख नहीं है।")) + '</p>';

    if (status) status.textContent = isHindi() ? filtered.length + " प्रकाशित लेख" : filtered.length + (filtered.length === 1 ? " published article" : " published articles");
  }

  trigger.addEventListener("click", () => setMenuOpen(menu.hidden));
  menu.addEventListener("click", event => {
    const option = event.target.closest("[data-category]");
    if (option) chooseCategory(option.dataset.category);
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

  if (search) search.addEventListener("input", render);
  document.querySelectorAll("[data-category-link]").forEach(link => {
    link.addEventListener("click", () => chooseCategory(link.dataset.categoryLink));
  });

  async function init() {
    try {
      const response = await fetch(INDEX_URL, {cache:"no-cache"});
      if (!response.ok) throw new Error("Astawan index unavailable");
      const data = await response.json();
      articles = Array.isArray(data) ? data.filter(post => post && post.status === "Published" && post.slug && post.title) : [];
      renderCategoryOptions();
      render();
    } catch (error) {
      // The articles written into the page stay readable when the index fails.
      if (!list.querySelector("article") && !featured.querySelector("article")) list.innerHTML = '<p class="astawan-empty">' + t("Astawan articles could not be loaded right now. Please try again later.", "अस्तावन के लेख अभी लोड नहीं हो सके। कृपया बाद में फिर कोशिश करें।") + "</p>";
      console.error(error);
    }
  }

  // Re-render cards and filter labels when the visitor switches language.
  document.addEventListener("kisan:language-change", () => {
    if (!articles.length) return;
    renderCategoryOptions();
    render();
  });

  init();
})();

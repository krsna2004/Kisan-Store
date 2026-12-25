(() => {
  "use strict";
  // ES2018-compatible client script for blog.html, /blog/, and /blog/page/<n>/.
  const INDEX_URL = "/content/blog-index.json";
  const PAGE_SIZE = 12;
  const BLOG_CARD_SIZES = "(max-width: 860px) and (min-resolution: 2.5dppx) 54vw, (max-width: 640px) 75vw, (max-width: 1000px) 46vw, 660px";
  const validSet = value => typeof value === "string" && /^[A-Za-z0-9_\-\/., ]+$/.test(value);
  const CHEVRON = side => '<svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-chevron-' + side + '"></use></svg>';

  const list = document.getElementById("blogList");
  const featured = document.getElementById("featuredBlog");
  const pagination = document.getElementById("blogPagination");
  const search = document.getElementById("blogSearch");
  const categoryButton = document.getElementById("blogCategoryButton");
  const categoryMenu = document.getElementById("blogCategoryMenu");
  const categoryLabel = document.getElementById("blogCategoryLabel");
  const status = document.getElementById("blogStatus");

  if (!list || !featured) return;

  let blogs = [];
  let loaded = false;
  let selectedCategory = "";
  const pageMatch = location.pathname.match(/\/page\/(\d+)\//);
  let currentPage = pageMatch ? Math.max(1, parseInt(pageMatch[1], 10)) : 1;
  let language = document.documentElement.lang === "hi" ? "hi" : "en";

  function field(post, english, hindi) {
    if (language === "hi" && post[hindi]) return post[hindi];
    return post[english] || "";
  }

  function escapeHTML(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function postURL(post) {
    if (typeof post.url === "string" && /^\/blog\/[a-z0-9-]+\/$/.test(post.url)) return post.url;
    return "/blog/" + encodeURIComponent(post.slug || "") + "/";
  }

  function assetUrl(value) {
    const p = String(value || "").trim();
    if (/^(https?:)?\/\//i.test(p) || p.startsWith("/")) return p;
    if (/^[a-z][a-z0-9+.-]*:/i.test(p)) return "";
    return "/" + p.replace(/^\.\//, "");
  }

  function imageMarkup(post, title) {
    if (!post.image) return "";
    const dims = post.image_w && post.image_h ? ' width="' + Number(post.image_w) + '" height="' + Number(post.image_h) + '"' : "";
    const srcset = validSet(post.image_srcset) ? ' srcset="' + post.image_srcset + '" sizes="' + BLOG_CARD_SIZES + '"' : "";
    const img = '<img class="blog-card-image" src="' + escapeHTML(assetUrl(post.image)) + '"' + srcset + ' alt="' + escapeHTML(post.image_alt || title) + '"' + dims + ' loading="lazy">';
    if (validSet(post.image_avif) && validSet(post.image_webp)) {
      return '<picture><source type="image/avif" srcset="' + post.image_avif + '" sizes="' + BLOG_CARD_SIZES + '"><source type="image/webp" srcset="' + post.image_webp + '" sizes="' + BLOG_CARD_SIZES + '">' + img + '</picture>';
    }
    return img;
  }

  function card(post) {
    const title = field(post, "title", "title_hi");
    const description = field(post, "description", "description_hi");
    const image = imageMarkup(post, title);

    return `
      <article class="article-card">
        <div class="blog-card-media">${image}</div>
        <div class="article-body">
          <p class="card-kicker">${escapeHTML(field(post, "category", "category_hi") || "Guide")}</p>
          <h3><a href="${postURL(post)}">${escapeHTML(title)}</a></h3>
          <p>${escapeHTML(description)}</p>
          <p class="article-more"><a class="inline-link" href="${postURL(post)}"><span>${language === "hi" ? "पूरा लेख पढ़ें" : "Read article"}</span><svg class="icon icon-arrow" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-arrow-right"></use></svg></a></p>
        </div>
      </article>`;
  }

  function categoryText(value) {
    if (!value) {
      return language === "hi" ? "सभी श्रेणियाँ" : "All categories";
    }
    const post = blogs.find((item) => item.category === value);
    return post ? field(post, "category", "category_hi") : value;
  }

  function renderCategoryMenu(categories) {
    if (!categoryMenu) return;

    const options = ["", ...categories];

    categoryMenu.innerHTML = options.map((value) => `
      <button
        class="blog-category-option${value === selectedCategory ? " is-selected" : ""}"
        type="button"
        role="option"
        aria-selected="${value === selectedCategory}"
        data-category="${escapeHTML(value)}">
        <span>${escapeHTML(categoryText(value))}</span>
        <span class="blog-category-check" aria-hidden="true">
          ${value === selectedCategory ? "✓" : ""}
        </span>
      </button>
    `).join("");

    if (categoryLabel) {
      categoryLabel.textContent = categoryText(selectedCategory);
    }
  }

  function closeCategoryMenu() {
    if (!categoryMenu || !categoryButton) return;
    categoryMenu.hidden = true;
    categoryButton.setAttribute("aria-expanded", "false");
  }

  function renderPagination(totalPages) {
    if (!pagination) return;
    pagination.setAttribute("aria-label", language === "hi" ? "लेख पृष्ठ" : "Article pages");
    if (totalPages <= 1) {
      pagination.innerHTML = "";
      pagination.hidden = true;
      return;
    }
    pagination.hidden = false;
    pagination.innerHTML =
      '<button type="button" data-page="' + (currentPage - 1) + '"' + (currentPage <= 1 ? " disabled" : "") + '>' +
      CHEVRON("left") + '<span>' + (language === "hi" ? "पिछला" : "Previous") + '</span></button>' +
      '<span class="catalog-page-number">' + (language === "hi" ? "पृष्ठ " : "Page ") + currentPage + (language === "hi" ? " / " : " of ") + totalPages + '</span>' +
      '<button type="button" data-page="' + (currentPage + 1) + '"' + (currentPage >= totalPages ? " disabled" : "") + '>' +
      '<span>' + (language === "hi" ? "अगला" : "Next") + '</span>' + CHEVRON("right") + '</button>';
  }

  function render() {
    if (!loaded) return;
    const query = ((search && search.value) || "").trim().toLowerCase();

    const filtered = blogs.filter((post) => {
      const searchable = [
        post.title,
        post.title_hi,
        post.description,
        post.description_hi,
        post.category,
        post.category_hi,
        ...(Array.isArray(post.tags) ? post.tags : [post.tags || ""])
      ].join(" ").toLowerCase();

      return (!query || searchable.includes(query)) &&
        (!selectedCategory || post.category === selectedCategory);
    });

    const featuredPost = filtered.find((post) => post.featured);
    const remaining = filtered.filter((post) => post !== featuredPost);
    const totalPages = Math.max(1, Math.ceil(remaining.length / PAGE_SIZE));
    currentPage = Math.min(Math.max(1, currentPage), totalPages);
    const start = (currentPage - 1) * PAGE_SIZE;
    const pageItems = remaining.slice(start, start + PAGE_SIZE);

    featured.innerHTML = (featuredPost && currentPage === 1)
      ? `<h2>${language === "hi" ? "विशेष लेख" : "Featured article"}</h2>${card(featuredPost)}`
      : "";

    list.innerHTML = pageItems.length
      ? pageItems.map(card).join("")
      : filtered.length
        ? ""
        : `<p class="list-empty">${language === "hi" ? "कोई लेख नहीं मिला।" : "No articles found."}</p>`;

    renderPagination(totalPages);

    if (status) {
      status.textContent = language === "hi"
        ? `${filtered.length} लेख`
        : `${filtered.length} ${filtered.length === 1 ? "article" : "articles"}`;
    }
  }

  async function init() {
    try {
      const response = await fetch(INDEX_URL);
      if (!response.ok) throw new Error("Blog index could not be loaded.");

      blogs = await response.json();
      if (!Array.isArray(blogs)) throw new Error("Invalid blog index.");

      blogs = blogs.filter((post) => post.status === "Published");
      loaded = true;

      const categories = [...new Set(
        blogs.map((post) => post.category).filter(Boolean)
      )].sort((a, b) => a.localeCompare(b));

      renderCategoryMenu(categories);
      render();
    } catch (error) {
      if (!list.querySelector("article")) list.innerHTML = `<p>${
        language === "hi"
          ? "लेख अभी लोड नहीं हो सके। कृपया बाद में फिर कोशिश करें।"
          : "Articles could not be loaded. Please try again later."
      }</p>`;
      console.error(error);
    }
  }

  if (categoryButton) categoryButton.addEventListener("click", () => {
    const isOpen = categoryButton.getAttribute("aria-expanded") === "true";
    if (isOpen) {
      closeCategoryMenu();
    } else {
      categoryMenu.hidden = false;
      categoryButton.setAttribute("aria-expanded", "true");
    }
  });

  if (categoryMenu) categoryMenu.addEventListener("click", (event) => {
    const option = event.target.closest("[data-category]");
    if (!option) return;

    selectedCategory = option.dataset.category || "";
    currentPage = 1;

    renderCategoryMenu(
      [...new Set(blogs.map((post) => post.category).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b))
    );

    closeCategoryMenu();
    render();
  });

  if (pagination) pagination.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-page]");
    if (!btn || btn.disabled) return;
    currentPage = Math.max(1, parseInt(btn.dataset.page, 10) || 1);
    render();
    if (list.scrollIntoView) list.scrollIntoView({ behavior: "smooth" });
  });

  document.addEventListener("click", (event) => {
    if (
      categoryButton &&
      categoryMenu &&
      !categoryButton.contains(event.target) &&
      !categoryMenu.contains(event.target)
    ) {
      closeCategoryMenu();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeCategoryMenu();
  });

  if (search) search.addEventListener("input", () => {
    currentPage = 1;
    render();
  });

  document.addEventListener("kisan:language-change", () => {
    language = document.documentElement.lang === "hi" ? "hi" : "en";
    renderCategoryMenu(
      [...new Set(blogs.map((post) => post.category).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b))
    );
    render();
  });

  init();
})();

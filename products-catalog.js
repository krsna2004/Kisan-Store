(() => {
  "use strict";

  const WA_ICON = '<svg class="icon icon-wa" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-whatsapp"></use></svg>';
  const CHEVRON = side => `<svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-chevron-${side}"></use></svg>`;

  const INDEX_URL = "/content/products-index.json";
  const PAGE_SIZE = 12;
  const WHATSAPP_NUMBER = "919667540112"; // kisan:whatsapp-number (set from content/settings/business.json by the build)

  const grid = document.getElementById("cms-products-grid");
  const status = document.getElementById("catalog-status");
  const searchInput = document.getElementById("product-search");
  const categoryPicker = document.getElementById("catalog-category-picker");
  const categoryTrigger = document.getElementById("product-category-trigger");
  const categoryLabel = document.getElementById("product-category-label");
  const categoryMenu = document.getElementById("product-category-menu");

  if (!grid || !status) return;

  let products = [];
  let state = "loading"; // "loading", "ready" or "failed"
  let selectedCategory = "";
  let currentPage = 1;

  const isHindi = () => document.documentElement.lang === "hi";
  const text = (en, hi) => isHindi() ? hi : en;

  const escapeHtml = value =>
    String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  const getSlug = product => {
    const slug = String(product.slug || "").trim();

    return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
      ? slug
      : String(product.name || "")
          .normalize("NFKD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "");
  };

  // Smaller photo versions for phones, written by the build (scripts/lib/images.mjs).
  const srcset = (value, sizes) =>
    typeof value === "string" && /^[A-Za-z0-9_\-\/., ]+$/.test(value)
      ? ` srcset="${value}" sizes="${sizes}"`
      : "";

  const isAvailable = product =>
    product.available === true ||
    product.available === "true";

  function makeCard(product) {
    const name = String(
      isHindi()
        ? product.name_hi || product.name
        : product.name
    ).trim();

    const category = String(
      isHindi()
        ? product.category_hi || product.category || "हार्डवेयर"
        : product.category || "Hardware"
    ).trim();

    const slug = getSlug(product);
    const available = isAvailable(product);
    const rawImage = String(product.image || "").trim();

    const safeImage =
      rawImage &&
      !/^(?:[a-z]+:|\/\/|\/)/i.test(rawImage) &&
      !rawImage.split("/").includes("..");

    const image = safeImage
      ? `<img
          class="catalog-product-image"
          src="/${escapeHtml(rawImage.replace(/^\.\//, ""))}"${srcset(product.image_srcset, "(max-width: 860px) and (min-resolution: 2.5dppx) 36vw, (max-width: 699px) 46vw, (max-width: 1099px) 30vw, 270px")}
          alt="${escapeHtml(
            isHindi()
              ? product.image_alt_hi || product.image_alt || name
              : product.image_alt || name
          )}"
          width="600"
          height="600"
          loading="lazy"
          decoding="async"
          onerror="this.hidden=true">`
      : `<div class="product-symbol symbol-red" aria-hidden="true">▦</div>`;

    const message = encodeURIComponent(
      isHindi()
        ? `नमस्ते, कृपया ${name} की कीमत और जानकारी बताएं।`
        : `Namaste, please share the price and details for ${name}.`
    );

    return `
      <article class="product-card catalog-product-card">
        <a class="catalog-image-wrap"
           href="/products/${escapeHtml(slug)}/"
           tabindex="-1"
           aria-hidden="true">
          ${image}
        </a>

        <div class="product-content">
          <p class="product-kicker">${escapeHtml(category)}</p>

          <h3>
            <a class="catalog-name-link"
               href="/products/${escapeHtml(slug)}/">
              ${escapeHtml(name)}
            </a>
          </h3>

          <span class="stock-pill ${available ? "in-stock" : "out-stock"}">
            ${available
              ? text("Available", "उपलब्ध है")
              : text("Currently unavailable", "फिलहाल उपलब्ध नहीं")}
          </span>

          <a class="inline-link"
             target="_blank"
             rel="noopener noreferrer"
             href="https://wa.me/${WHATSAPP_NUMBER}?text=${message}">
            ${WA_ICON}<span>${text("Ask for price", "कीमत पूछें")}</span>
          </a>
        </div>
      </article>`;
  }

  function getFilteredProducts() {
    const query = String((searchInput && searchInput.value) || "")
      .trim()
      .toLocaleLowerCase();

    return products.filter(product => {
      if (!product || !product.name) return false;

      if (
        selectedCategory &&
        String(product.category || "") !== selectedCategory
      ) {
        return false;
      }

      const keywords = Array.isArray(product.search_keywords)
        ? product.search_keywords.join(" ")
        : String(product.search_keywords || "");

      const searchable = [
        product.name,
        product.name_hi,
        product.category,
        product.category_hi,
        product.description,
        product.description_hi,
        keywords,
        product.brand,
        product.sku
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase();

      // Every word must appear, in any order ("pipe boring" finds Boring Pipes).
      return !query || query.split(/\s+/).every(word => searchable.includes(word));
    });
  }

  function renderPagination(totalPages) {
    let pagination = document.getElementById("catalog-pagination");

    if (!pagination) {
      pagination = document.createElement("nav");
      pagination.id = "catalog-pagination";
      pagination.className = "catalog-pagination";
      grid.insertAdjacentElement("afterend", pagination);
    }
    pagination.setAttribute("aria-label", text("Product pages", "उत्पाद पृष्ठ"));

    if (totalPages <= 1) {
      pagination.innerHTML = "";
      pagination.hidden = true;
      return;
    }

    pagination.hidden = false;

    const previousDisabled = currentPage <= 1;
    const nextDisabled = currentPage >= totalPages;

    pagination.innerHTML = `
      <button type="button"
        data-page="${currentPage - 1}"
        ${previousDisabled ? "disabled" : ""}>
        ${CHEVRON("left")}<span>${text("Previous", "पिछला")}</span>
      </button>

      <span class="catalog-page-number">
        ${escapeHtml(text("Page", "पृष्ठ"))}
        ${currentPage} ${text("of", "में से")} ${totalPages}
      </span>

      <button type="button"
        data-page="${currentPage + 1}"
        ${nextDisabled ? "disabled" : ""}>
        <span>${text("Next", "अगला")}</span>${CHEVRON("right")}
      </button>`;
  }

  function renderProducts() {
    // Until the list has loaded, the cards that came with the page stay.
    if (state !== "ready") {
      status.textContent = state === "failed"
        ? text("Products could not load. Please try again later.", "उत्पाद लोड नहीं हो सके। कृपया बाद में फिर प्रयास करें।")
        : text("Loading products…", "उत्पाद लोड हो रहे हैं…");
      return;
    }

    const filtered = getFilteredProducts();
    const totalPages = Math.ceil(filtered.length / PAGE_SIZE);

    if (totalPages === 0) {
      currentPage = 1;
    } else {
      currentPage = Math.min(currentPage, totalPages);
    }

    const start = (currentPage - 1) * PAGE_SIZE;
    const visibleProducts = filtered.slice(start, start + PAGE_SIZE);

    grid.innerHTML = visibleProducts.length
      ? visibleProducts.map(makeCard).join("")
      : emptyState();

    const total = filtered.length;
    const end = Math.min(start + PAGE_SIZE, total);

    // Same wording as the build (scripts/build-catalogue-page.mjs statusText).
    status.textContent = !total
      ? text("No products found", "कोई उत्पाद नहीं मिला")
      : total <= PAGE_SIZE
        ? text(`${total} ${total === 1 ? "product" : "products"}`, `${total} उत्पाद`)
        : text(`Showing ${start + 1}–${end} of ${total} products`, `${total} में से ${start + 1}–${end} उत्पाद`);

    renderPagination(totalPages);
  }

  // No match: most stock is not listed online, so the next step is to ask the store.
  function emptyState() {
    const query = String((searchInput && searchInput.value) || "").trim();
    const subject = query || (selectedCategory ? selectedCategory : "");
    const message = encodeURIComponent(
      subject
        ? text(`Namaste, do you have ${subject}?`, `नमस्ते, क्या आपके पास ${subject} है?`)
        : text("Namaste, I am looking for a product.", "नमस्ते, मुझे एक सामान चाहिए।")
    );

    return `
      <div class="catalog-empty">
        <p class="catalog-empty-title">${escapeHtml(query
          ? text(`Nothing listed online for “${query}”.`, `“${query}” ऑनलाइन सूची में नहीं है।`)
          : text("No products listed in this category yet.", "इस श्रेणी में अभी कोई उत्पाद सूची में नहीं है।"))}</p>
        <p>${text(
          "Not every item in the shop is listed online. Ask the store and we will check for you.",
          "दुकान का हर सामान ऑनलाइन नहीं है। दुकान से पूछें, हम देखकर बताएँगे।"
        )}</p>
        <div class="catalog-empty-actions">
          <a class="button button-primary" href="https://wa.me/${WHATSAPP_NUMBER}?text=${message}" target="_blank" rel="noopener noreferrer">${WA_ICON}<span>${text("Ask on WhatsApp", "व्हाट्सऐप पर पूछें")}</span></a>
          <button class="button button-light" type="button" data-catalog-reset>${text("Show all products", "सभी उत्पाद देखें")}</button>
        </div>
      </div>`;
  }

  grid.addEventListener("click", event => {
    if (!event.target.closest("[data-catalog-reset]")) return;
    if (searchInput) searchInput.value = "";
    selectedCategory = "";
    currentPage = 1;
    populateCategories();
    renderProducts();
    if (searchInput) searchInput.focus();
  });

  function populateCategories() {
    if (!categoryPicker || !categoryMenu || !categoryLabel) return;

    const categories = [...new Set(
      products
        .map(product => String((product && product.category) || "").trim())
        .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b));

    const options = [
      { value: "", label: text("All categories", "सभी श्रेणियाँ") },
      ...categories.map(category => {
        const sample = products.find(
          product => product.category === category
        );

        return {
          value: category,
          label: isHindi()
            ? (sample && sample.category_hi) || category
            : category
        };
      })
    ];

    if (!options.some(option => option.value === selectedCategory)) {
      selectedCategory = "";
    }

    const selected = options.find(
      option => option.value === selectedCategory
    );

    categoryLabel.textContent =
      (selected && selected.label) || text("All categories", "सभी श्रेणियाँ");

    categoryMenu.innerHTML = options.map(option => {
      const active = option.value === selectedCategory;

      return `
        <button
          type="button"
          class="catalog-category-option${active ? " is-selected" : ""}"
          role="option"
          aria-selected="${active}"
          data-category="${escapeHtml(option.value)}">
          <span>${escapeHtml(option.label)}</span>
          <span class="catalog-category-check" aria-hidden="true">
            ${active ? "✓" : ""}
          </span>
        </button>`;
    }).join("");
  }

  async function loadProducts() {
    renderProducts();

    try {
      // "no-cache": the browser asks whether the list changed and reuses its copy if not.
      const response = await fetch(INDEX_URL, { cache: "no-cache" });

      if (!response.ok) {
        throw new Error("Could not load product index");
      }

      const data = await response.json();

      if (!Array.isArray(data)) {
        throw new Error("Expected a JSON array");
      }

      products = data;
      state = "ready";
      populateCategories();
      renderProducts();
    } catch (error) {
      state = "failed";
      renderProducts();
      console.error("Product catalogue error:", error);
    }
  }

  // /products.html?q=… (from the website search) opens the catalogue filtered.
  const initialQuery = new URLSearchParams(location.search).get("q");
  if (searchInput && initialQuery) searchInput.value = initialQuery.trim().slice(0, 80);

  if (searchInput) searchInput.addEventListener("input", () => {
    currentPage = 1;
    renderProducts();
  });

  if (categoryTrigger) categoryTrigger.addEventListener("click", () => {
    const open =
      categoryTrigger.getAttribute("aria-expanded") === "true";

    categoryTrigger.setAttribute("aria-expanded", String(!open));
    categoryMenu.hidden = open;
  });

  if (categoryMenu) categoryMenu.addEventListener("click", event => {
    const option = event.target.closest("[data-category]");
    if (!option) return;

    selectedCategory = option.dataset.category || "";
    currentPage = 1;

    categoryTrigger.setAttribute("aria-expanded", "false");
    categoryMenu.hidden = true;

    populateCategories();
    renderProducts();
  });

  document.addEventListener("click", event => {
    if (categoryPicker && !categoryPicker.contains(event.target)) {
      categoryMenu.hidden = true;
      if (categoryTrigger) categoryTrigger.setAttribute("aria-expanded", "false");
    }
  });

  if (categoryPicker) categoryPicker.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      categoryMenu.hidden = true;
      if (categoryTrigger) categoryTrigger.setAttribute("aria-expanded", "false");
      if (categoryTrigger) categoryTrigger.focus();
    }
  });

  // The pagination element is created after the first render, so clicks are
  // handled by a delegated listener on the grid's parent.
  if (grid.parentElement) grid.parentElement.addEventListener("click", event => {
    const button = event.target.closest(
      "#catalog-pagination [data-page]"
    );

    if (!button || button.disabled) return;

    currentPage = Number(button.dataset.page) || 1;
    renderProducts();

    grid.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  });

  document.addEventListener("kisan:language-change", () => {
    populateCategories();
    renderProducts();
  });

  loadProducts();
})();

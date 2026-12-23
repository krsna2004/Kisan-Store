(() => {
  "use strict";

  // Gallery page (media.html).
  //   /media.html                  folder cards + recent photos
  //   /media.html?album=<id>       one folder: filter, grid and full-screen viewer
  // Data: content/media-index.json and content/gallery-albums.json, written by
  // scripts/build-blog-index.mjs (folders are defined in scripts/lib/gallery.mjs).
  const INDEX_URL = "content/media-index.json";
  const ALBUMS_URL = "content/gallery-albums.json";
  const RECENT_COUNT = 8;

  const $ = (id) => document.getElementById(id);
  const landing = [$("galleryLanding"), $("galleryRecent")].filter(Boolean);
  const albumView = $("galleryAlbumView");
  const albumsEl = $("galleryAlbums");
  const recentGrid = $("galleryRecentGrid");
  const recentLinks = $("galleryRecentLinks");
  const gallery = $("mediaGallery");
  const toolbar = $("mediaToolbar");
  const categoryButton = $("mediaCategoryButton");
  const categoryMenu = $("mediaCategoryMenu");
  const categoryLabel = $("mediaCategoryLabel");
  const status = $("mediaStatus");

  if (!gallery || !albumView) return;

  const baseTitle = document.title;
  let items = [];
  let loaded = false;
  let albums = [];
  let currentAlbum = "";
  let selectedCategory = "";
  let language = document.documentElement.lang === "hi" ? "hi" : "en";

  // Full-screen viewer state: the photos of the grid it was opened from.
  let viewerImages = [];
  let activeImageIndex = 0;
  let lastFocusedElement = null;
  let lightboxOpen = false;
  let historyEntryAdded = false;

  const hi = () => language === "hi";
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
  const assetUrl = (value) => {
    const v = String(value || "").trim();
    if (!v) return "";
    return /^(https?:)?\/\//i.test(v) || v.startsWith("/") ? v : `/${v}`;
  };
  const safeSrcset = (value) =>
    typeof value === "string" && /^[A-Za-z0-9_\-\/., ]+$/.test(value) ? value : "";

  const caption = (item) => (hi() && item.caption_hi ? item.caption_hi : (item.caption || ""));
  const albumName = (album) => (album ? (hi() ? album.hi || album.en : album.en) : "");
  const albumById = (id) => albums.find((a) => a.id === id);
  const isVideo = (item) => {
    const type = String(item.media_type || "Image").toLowerCase();
    return Boolean(item.video_url) || type === "video" || type === "video url";
  };
  const isPhoto = (item) => Boolean(item.image) && !isVideo(item);
  const plural = (n, en1, enN, hiWord) => (hi() ? `${n} ${hiWord}` : `${n} ${n === 1 ? en1 : enN}`);

  function albumCountText(album) {
    return plural(album.count, "item", "items", "आइटम");
  }

  // ------------------------------------------------------------------ tiles
  const tilesFor = (list) => list.map((item) => ({ item, group: [item] }));

  function sortItems(list) {
    return list.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  }

  function tileHtml(tile, firstPhotoIndex, { showAlbum = false } = {}) {
    const item = tile.item;
    const text = caption(item);
    let media = "";

    if (isVideo(item)) {
      const url = String(item.video_url || "").trim();
      const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,})/);
      if (yt) {
        media = `<div class="gallery-video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(yt[1])}" title="${esc(text || item.title || "Store video")}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>`;
      } else if (/^https:\/\/.+/i.test(url)) {
        media = `<a class="gallery-video-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${hi() ? "वीडियो देखें ↗" : "Watch video ↗"}</a>`;
      }
    } else if (item.image) {
      const alt = item.image_alt || text || item.title || (hi() ? "दुकान की गैलरी की फोटो" : "Store gallery photo");
      const srcset = safeSrcset(item.image_srcset);
      media = `<button class="gallery-image-open" type="button" data-gallery-image-index="${firstPhotoIndex}" aria-label="${esc(hi() ? "फोटो को पूरी स्क्रीन पर देखें" : "View image full screen")}">
            <img src="${esc(assetUrl(item.image))}"${srcset ? ` srcset="${srcset}" sizes="(max-width: 860px) and (min-resolution: 2.5dppx) 36vw, (max-width: 540px) 45vw, 280px"` : ""} alt="${esc(alt)}" loading="lazy">
            <span class="gallery-image-expand" aria-hidden="true"></span>
          </button>`;
    }

    const photo = isPhoto(item);
    const label = showAlbum ? albumName(albumById(item.album)) : item.category;

    return `<article class="gallery-item">
  <div class="gallery-item-media${photo ? " has-gallery-image" : ""}">
    ${media || `<div class="gallery-media-missing">${hi() ? "मीडिया उपलब्ध नहीं है" : "Media unavailable"}</div>`}
    ${photo && (text || label) ? `<span class="gallery-item-overlay">${text ? `<span class="gallery-item-caption">${esc(text)}</span>` : ""}${label ? `<span class="gallery-item-category">${esc(label)}</span>` : ""}</span>` : ""}
  </div>
  ${text && !photo ? `<div class="gallery-item-caption">${esc(text)}</div>` : ""}
  ${label && !photo ? `<span class="gallery-item-category">${esc(label)}</span>` : ""}
</article>`;
  }

  /** Renders tiles into a grid; returns the photos the viewer steps through. */
  function renderGrid(target, tiles, options) {
    const photos = [];
    target.innerHTML = tiles.map((tile) => {
      const first = photos.length;
      photos.push(...tile.group.filter(isPhoto));
      return tileHtml(tile, first, options);
    }).join("");
    target._photos = photos;
  }

  // ------------------------------------------------------------------ landing
  function renderLanding() {
    if (albumsEl) {
      albumsEl.innerHTML = albums.map((album) => {
        const srcset = safeSrcset(album.cover_srcset);
        const description = hi() ? album.description_hi || album.description_en : album.description_en;
        const cover = album.cover
          ? `<img src="${esc(assetUrl(album.cover))}"${srcset ? ` srcset="${srcset}" sizes="(max-width: 860px) and (min-resolution: 2.5dppx) 38vw, (max-width: 540px) 75vw, 560px"` : ""} alt="" loading="lazy">`
          : `<span class="gallery-album-empty" aria-hidden="true"><svg class="icon" focusable="false"><use href="/assets/icons/sprite.svg#i-image"></use></svg></span>`;
        return `<a class="gallery-album-card" href="/media.html?album=${encodeURIComponent(album.id)}" data-album="${esc(album.id)}">
  <span class="gallery-album-cover">${cover}</span>
  <span class="gallery-album-body">
    <span class="gallery-album-text">
      <span class="gallery-album-name">${esc(albumName(album))}</span>
      ${description ? `<span class="gallery-album-desc">${esc(description)}</span>` : ""}
    </span>
    <span class="gallery-album-meta"><span class="tabular">${esc(albumCountText(album))}</span><svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-arrow-right"></use></svg></span>
  </span>
</a>`;
      }).join("");
    }

    if (recentGrid) {
      const tiles = tilesFor(items).filter((tile) => isPhoto(tile.item)).slice(0, RECENT_COUNT);
      const section = $("galleryRecent");
      if (section) section.hidden = !tiles.length;
      renderGrid(recentGrid, tiles, { showAlbum: true });
    }

    if (recentLinks) {
      recentLinks.innerHTML = albums.filter((a) => a.count).map((album) =>
        `<a class="kh-link" href="/media.html?album=${encodeURIComponent(album.id)}" data-album="${esc(album.id)}"><span>${esc(hi() ? `${albumName(album)} में सब देखें` : `See all ${albumName(album)}`)}</span><svg class="icon icon-arrow" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-arrow-right"></use></svg></a>`
      ).join("");
    }
  }

  // ------------------------------------------------------------------ folder view
  function albumItems() {
    return items.filter((item) => item.album === currentAlbum);
  }

  function renderAlbum() {
    const album = albumById(currentAlbum);
    const name = albumName(album);
    $("galleryAlbumCrumb").textContent = name;
    $("galleryAlbumHeading").textContent = name;
    const description = $("galleryAlbumDescription");
    description.textContent = album ? (hi() ? album.description_hi || album.description_en : album.description_en) || "" : "";
    document.title = `${album ? album.en : ""} | ${baseTitle}`;

    const own = albumItems();
    const filtered = own.filter((item) => !selectedCategory || item.category === selectedCategory);
    const tiles = tilesFor(filtered);

    if (!tiles.length) {
      gallery.innerHTML = `<p class="list-empty">${hi() ? "इस फ़ोल्डर में अभी कुछ नहीं है।" : "Nothing in this folder yet."}</p>`;
      gallery._photos = [];
    } else {
      renderGrid(gallery, tiles);
    }

    if (status) {
      status.textContent = plural(tiles.length, "item", "items", "मीडिया आइटम");
    }
  }

  function buildCategoryOptions() {
    const categories = [...new Set(albumItems().map((item) => item.category).filter(Boolean))].sort();
    if (toolbar) toolbar.hidden = categories.length < 2;
    const options = ["", ...categories];
    const allLabel = hi() ? "सभी मीडिया" : "All media";

    if (categoryMenu) {
      categoryMenu.innerHTML = options.map((value) => `
        <button class="blog-category-option${value === selectedCategory ? " is-selected" : ""}"
          type="button" role="option" aria-selected="${value === selectedCategory}"
          data-category="${esc(value)}">
          <span>${esc(value || allLabel)}</span>
          <span class="blog-category-check" aria-hidden="true">${value === selectedCategory ? "✓" : ""}</span>
        </button>
      `).join("");
    }
    if (categoryLabel) categoryLabel.textContent = selectedCategory || allLabel;
  }

  function closeCategoryMenu() {
    if (!categoryMenu || !categoryButton) return;
    categoryMenu.hidden = true;
    categoryButton.setAttribute("aria-expanded", "false");
  }

  // ------------------------------------------------------------------ routing
  function albumFromUrl() {
    const id = new URLSearchParams(location.search).get("album") || "";
    return albumById(id) ? id : "";
  }

  function show() {
    const inAlbum = Boolean(currentAlbum);
    landing.forEach((el) => { el.hidden = inAlbum; });
    albumView.hidden = !inAlbum;
    if (inAlbum) {
      buildCategoryOptions();
      renderAlbum();
    } else {
      document.title = baseTitle;
      renderLanding();
    }
  }

  function goTo(albumId, { focus = true } = {}) {
    if (albumId === currentAlbum) return;
    currentAlbum = albumId;
    selectedCategory = "";
    const url = albumId ? `/media.html?album=${encodeURIComponent(albumId)}` : "/media.html";
    history.pushState({ kisanGalleryAlbum: albumId }, "", url);
    show();
    const target = albumId ? $("galleryAlbumHeading") : $("galleryFoldersHeading");
    window.scrollTo(0, 0);
    if (focus && target) {
      target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    }
  }

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const albumLink = event.target.closest("[data-album]");
    const homeLink = event.target.closest("[data-gallery-home]");
    if (albumLink && albumById(albumLink.dataset.album)) {
      event.preventDefault();
      goTo(albumLink.dataset.album);
    } else if (homeLink) {
      event.preventDefault();
      goTo("");
    }
  });

  // ------------------------------------------------------------------ viewer
  function ensureLightbox() {
    if ($("mediaLightbox")) return;

    const lightbox = document.createElement("div");
    lightbox.id = "mediaLightbox";
    lightbox.className = "media-lightbox";
    lightbox.hidden = true;
    lightbox.setAttribute("role", "dialog");
    lightbox.setAttribute("aria-modal", "true");
    lightbox.innerHTML = `
      <div class="media-lightbox-topbar">
        <span id="mediaLightboxCounter" class="media-lightbox-counter"></span>
        <button class="media-lightbox-close" type="button" aria-label="Close full-screen image" title="Close">×</button>
      </div>
      <button class="media-lightbox-nav media-lightbox-prev" type="button" aria-label="Previous image" title="Previous image">‹</button>
      <figure class="media-lightbox-figure">
        <img id="mediaLightboxImage" alt="">
        <figcaption id="mediaLightboxCaption"></figcaption>
      </figure>
      <button class="media-lightbox-nav media-lightbox-next" type="button" aria-label="Next image" title="Next image">›</button>
    `;
    document.body.appendChild(lightbox);

    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) closeLightbox();
    });
    lightbox.querySelector(".media-lightbox-close").addEventListener("click", () => closeLightbox());
    lightbox.querySelector(".media-lightbox-prev").addEventListener("click", () => moveImage(-1));
    lightbox.querySelector(".media-lightbox-next").addEventListener("click", () => moveImage(1));
  }

  // Names of the viewer and its buttons, in the current language.
  function labelLightbox() {
    const lightbox = $("mediaLightbox");
    lightbox.setAttribute("aria-label", hi() ? "फोटो पूरी स्क्रीन पर" : "Full-screen photo");
    [[".media-lightbox-close", "Close", "बंद करें"],
     [".media-lightbox-prev", "Previous photo", "पिछली फोटो"],
     [".media-lightbox-next", "Next photo", "अगली फोटो"]].forEach(([selector, en, hindi]) => {
      const button = lightbox.querySelector(selector);
      button.title = hi() ? hindi : en;
      button.setAttribute("aria-label", button.title);
    });
  }

  function showLightboxImage() {
    const item = viewerImages[activeImageIndex];
    if (!item) return;

    labelLightbox();
    const image = $("mediaLightboxImage");
    const captionElement = $("mediaLightboxCaption");
    const text = caption(item);
    image.src = assetUrl(item.image);
    image.alt = item.image_alt || text || item.title || (hi() ? `फोटो ${activeImageIndex + 1}` : `Photo ${activeImageIndex + 1}`);
    captionElement.textContent = text;
    captionElement.hidden = !text;
    $("mediaLightboxCounter").textContent = `${activeImageIndex + 1} / ${viewerImages.length}`;

    const multiple = viewerImages.length > 1;
    document.querySelector(".media-lightbox-prev").hidden = !multiple;
    document.querySelector(".media-lightbox-next").hidden = !multiple;
  }

  function openLightbox(photos, index) {
    if (!photos || !photos[index]) return;
    ensureLightbox();

    viewerImages = photos;
    activeImageIndex = index;
    lastFocusedElement = document.activeElement;
    lightboxOpen = true;
    const lightbox = $("mediaLightbox");
    lightbox.hidden = false;
    document.body.classList.add("media-lightbox-active");
    showLightboxImage();

    // A history entry so the phone/browser Back button closes the viewer first.
    historyEntryAdded = true;
    history.pushState({ ...(history.state || {}), kisanGalleryLightbox: true }, "");
    lightbox.querySelector(".media-lightbox-close").focus();
  }

  function closeLightbox(fromPopState = false) {
    if (!lightboxOpen) return;

    if (!fromPopState && historyEntryAdded && history.state && history.state.kisanGalleryLightbox) {
      historyEntryAdded = false;
      history.back();
      return;
    }

    lightboxOpen = false;
    historyEntryAdded = false;
    const lightbox = $("mediaLightbox");
    if (lightbox) lightbox.hidden = true;
    document.body.classList.remove("media-lightbox-active");

    const image = $("mediaLightboxImage");
    if (image) image.removeAttribute("src");

    if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
      lastFocusedElement.focus();
    }
  }

  function moveImage(direction) {
    if (!viewerImages.length) return;
    activeImageIndex = (activeImageIndex + direction + viewerImages.length) % viewerImages.length;
    showLightboxImage();
  }

  window.addEventListener("popstate", () => {
    if (lightboxOpen) {
      closeLightbox(true);
      return;
    }
    const albumId = albumFromUrl();
    if (albumId !== currentAlbum) {
      currentAlbum = albumId;
      selectedCategory = "";
      show();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeCategoryMenu();
    if (!lightboxOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeLightbox();
    } else if (event.key === "Tab") {
      // Keep the keyboard inside the viewer while it covers the page.
      const buttons = [...$("mediaLightbox").querySelectorAll("button:not([hidden])")];
      const at = buttons.indexOf(document.activeElement);
      event.preventDefault();
      const nextButton = buttons[(at + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length];
      if (nextButton) nextButton.focus();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveImage(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      moveImage(1);
    }
  });

  [gallery, recentGrid].filter(Boolean).forEach((grid) => {
    grid.addEventListener("click", (event) => {
      const button = event.target.closest("[data-gallery-image-index]");
      if (!button) return;
      openLightbox(grid._photos || [], Number(button.dataset.galleryImageIndex));
    });
  });

  // ------------------------------------------------------------------ filter
  if (categoryButton) categoryButton.addEventListener("click", () => {
    const open = categoryButton.getAttribute("aria-expanded") === "true";
    if (categoryMenu) categoryMenu.hidden = open;
    categoryButton.setAttribute("aria-expanded", String(!open));
  });

  if (categoryMenu) categoryMenu.addEventListener("click", (event) => {
    const option = event.target.closest("[data-category]");
    if (!option) return;
    selectedCategory = option.dataset.category || "";
    buildCategoryOptions();
    closeCategoryMenu();
    renderAlbum();
  });

  document.addEventListener("click", (event) => {
    if (categoryButton && categoryMenu &&
        !categoryButton.contains(event.target) &&
        !categoryMenu.contains(event.target)) {
      closeCategoryMenu();
    }
  });

  document.addEventListener("kisan:language-change", () => {
    language = document.documentElement.lang === "hi" ? "hi" : "en";
    if (loaded) show();
    if (lightboxOpen) showLightboxImage();
  });

  // ------------------------------------------------------------------ start
  async function loadJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} could not be loaded.`);
    return response.json();
  }

  async function init() {
    try {
      const [data, albumData] = await Promise.all([
        loadJson(INDEX_URL),
        loadJson(ALBUMS_URL).catch(() => null)
      ]);
      if (!Array.isArray(data)) throw new Error("Invalid media index.");

      items = sortItems(data
        .filter((item) => item.status === "Published")
        .map((item) => ({ ...item, album: item.album || "store-images" })));

      albums = Array.isArray(albumData) && albumData.length
        ? albumData
        : [...new Set(items.map((i) => i.album))].map((id) => ({ id, en: id, hi: id, count: items.filter((i) => i.album === id).length }));

      loaded = true;
      currentAlbum = albumFromUrl();
      history.replaceState({ ...(history.state || {}), kisanGalleryAlbum: currentAlbum }, "");
      show();
    } catch (error) {
      const message = `<p>${hi() ? "गैलरी अभी लोड नहीं हो सकी। कृपया बाद में फिर कोशिश करें।" : "The gallery could not be loaded. Please try again later."}</p>`;
      if (albumsEl) albumsEl.innerHTML = message;
      gallery.innerHTML = message;
      console.error(error);
    }
  }

  init();
})();

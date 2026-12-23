/* The Kisan Store – shared site behaviour: language switch, navigation, footer year. */
(() => {
  "use strict";

  /* Two browser functions older phones lack. This file runs before every other
     script of the site, so they can all use them. */
  if (!Element.prototype.replaceChildren) {
    Element.prototype.replaceChildren = function (...nodes) {
      while (this.lastChild) this.removeChild(this.lastChild);
      this.append(...nodes);
    };
  }
  if (window.MediaQueryList && !MediaQueryList.prototype.addEventListener) {
    MediaQueryList.prototype.addEventListener = function (type, listener) { this.addListener(listener); };
  }

  const STORAGE_KEY = "kisan-hardware-language";
  const GLOBE_ICON = '<svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-globe"></use></svg>';
  const root = document.documentElement;
  const languageButton = document.getElementById("langBtn");
  let currentLanguage = root.lang === "hi" ? "hi" : "en";

  /* ---------------------------------------------------------------------
   * Language
   * ------------------------------------------------------------------- */
  function applyLanguage(language) {
    currentLanguage = language === "hi" ? "hi" : "en";
    root.lang = currentLanguage;

    document.querySelectorAll("[data-en][data-hi]").forEach(element => {
      const translated = element.getAttribute(`data-${currentLanguage}`);
      if (translated !== null) element.textContent = translated;
    });

    // Form placeholders that have both language variants.
    document.querySelectorAll("[data-placeholder-en][data-placeholder-hi]").forEach(element => {
      element.placeholder = element.getAttribute(`data-placeholder-${currentLanguage}`) || "";
    });

    // CMS-authored blocks that exist once per language (Astawan articles).
    document.querySelectorAll("[data-language-content]").forEach(element => {
      element.hidden = element.getAttribute("data-language-content") !== currentLanguage;
    });

    if (languageButton) {
      const toHindi = currentLanguage === "en";
      // "English" gets a compact "EN" label on narrow phones (see style.css).
      languageButton.innerHTML = GLOBE_ICON + (toHindi
        ? "<span>हिन्दी</span>"
        : '<span class="lang-label-full">English</span><span class="lang-label-short" aria-hidden="true">EN</span>');
      languageButton.lang = toHindi ? "hi" : "en";
      // The accessible name starts with the visible label (WCAG 2.5.3 "label in name").
      languageButton.setAttribute("aria-label", toHindi ? "हिन्दी – Switch website to Hindi" : "EN – English – Switch website to English");
    }

    try { localStorage.setItem(STORAGE_KEY, currentLanguage); } catch (_) { /* storage unavailable */ }

    // Page scripts re-render their dynamic content when this fires.
    document.dispatchEvent(new CustomEvent("kisan:language-change", {
      detail: { language: currentLanguage }
    }));
  }

  // Shared controller used by generated product pages.
  window.setKisanLanguage = applyLanguage;

  if (languageButton) languageButton.addEventListener("click", () => {
    applyLanguage(currentLanguage === "en" ? "hi" : "en");
  });

  /* ---------------------------------------------------------------------
   * Liquid Glass (style.css section 20): only where it stays smooth. Simple
   * phones, data saver and "reduce transparency" keep solid colours.
   * ------------------------------------------------------------------- */
  (() => {
    let level = "";
    try { level = sessionStorage.getItem("kisan-glass") || ""; } catch (_) { /* decided anew on each page */ }
    const blur = window.CSS && CSS.supports && (CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)"));
    const connection = navigator.connection || {};
    const simple = navigator.deviceMemory < 4 || navigator.hardwareConcurrency < 4 || connection.saveData === true;
    if (level === "off" || !blur || simple || window.matchMedia("(prefers-reduced-transparency: reduce)").matches) return;
    root.classList.add("liquid");
    window.addEventListener("load", () => {
      const script = document.createElement("script");
      script.src = "/liquid-glass.js";
      document.head.appendChild(script);
    });
  })();

  /* ---------------------------------------------------------------------
   * Navigation: desktop dropdown + mobile drawer
   * ------------------------------------------------------------------- */
  const header = document.querySelector(".site-header");
  const nav = document.getElementById("site-nav");
  const menuButton = document.getElementById("menuBtn");
  const desktopQuery = window.matchMedia("(min-width: 1024px)");
  const hoverQuery = window.matchMedia("(hover: hover) and (pointer: fine)");

  function setHeaderHeight() {
    if (header) root.style.setProperty("--header-height", `${Math.round(header.getBoundingClientRect().height)}px`);
  }

  /* Submenus ---------------------------------------------------------- */
  const submenuItems = nav ? [...nav.querySelectorAll(".has-submenu")] : [];

  function setSubmenu(item, open) {
    const toggle = item.querySelector(".nav-submenu-toggle");
    if (!toggle) return;
    toggle.setAttribute("aria-expanded", String(open));
    item.classList.toggle("is-open", open);
  }

  function closeSubmenus(except) {
    submenuItems.forEach(item => { if (item !== except) setSubmenu(item, false); });
  }

  submenuItems.forEach(item => {
    const toggle = item.querySelector(".nav-submenu-toggle");
    const links = () => [...item.querySelectorAll(".nav-submenu a")];
    let closeTimer = 0;

    if (toggle) toggle.addEventListener("click", () => {
      // A mouse click on a menu that hover has just opened keeps it open
      // instead of immediately closing it again.
      if (item.dataset.hoverOpen === "true") {
        delete item.dataset.hoverOpen;
        return;
      }
      const open = toggle.getAttribute("aria-expanded") !== "true";
      if (desktopQuery.matches) closeSubmenus(item);
      setSubmenu(item, open);
    });

    if (toggle) toggle.addEventListener("keydown", event => {
      if (event.key === "ArrowDown" && desktopQuery.matches) {
        event.preventDefault();
        setSubmenu(item, true);
        const first = links()[0];
        if (first) first.focus();
      }
    });

    item.addEventListener("keydown", event => {
      if (!desktopQuery.matches || event.target === toggle) return;
      const list = links();
      const index = list.indexOf(document.activeElement);
      if (event.key === "Escape" && item.classList.contains("is-open")) {
        event.stopPropagation();
        setSubmenu(item, false);
        toggle.focus();
      } else if (index !== -1 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        const next = (index + (event.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
        list[next].focus();
      }
    });

    // Close the dropdown once keyboard focus leaves it (desktop only).
    item.addEventListener("focusout", event => {
      if (desktopQuery.matches && !item.contains(event.relatedTarget)) setSubmenu(item, false);
    });

    // Mouse users on desktop can open the dropdown by hovering.
    item.addEventListener("mouseenter", () => {
      if (!desktopQuery.matches || !hoverQuery.matches) return;
      window.clearTimeout(closeTimer);
      if (!item.classList.contains("is-open")) item.dataset.hoverOpen = "true";
      closeSubmenus(item);
      setSubmenu(item, true);
    });
    item.addEventListener("mouseleave", () => {
      if (!desktopQuery.matches || !hoverQuery.matches) return;
      delete item.dataset.hoverOpen;
      closeTimer = window.setTimeout(() => setSubmenu(item, false), 180);
    });
  });

  /* Drawer ------------------------------------------------------------ */
  let backdrop = null;
  let lastFocus = null;

  function isDrawerOpen() {
    return root.classList.contains("nav-open");
  }

  // Focus order inside the open drawer: its links/buttons, then the close button.
  function focusableInDrawer() {
    if (!nav) return [];
    return [...nav.querySelectorAll("a[href], button:not([disabled])"), menuButton]
      .filter(element => element && element.getClientRects().length > 0);
  }

  function openDrawer() {
    if (!nav || !menuButton || desktopQuery.matches) return;
    setHeaderHeight();
    lastFocus = document.activeElement;
    root.classList.add("nav-open");
    nav.classList.add("is-open");
    menuButton.setAttribute("aria-expanded", "true");
    menuButton.setAttribute("aria-label", "Close menu");
    if (backdrop) backdrop.hidden = false;

    // Expand the section that contains the current page.
    submenuItems.forEach(item => {
      if (item.querySelector('[aria-current="page"]')) setSubmenu(item, true);
    });

    const firstLink = nav.querySelector(".nav-link, .nav-sublink");
    if (firstLink) firstLink.focus({ preventScroll: true });
  }

  function closeDrawer(restoreFocus = true) {
    if (!nav || !menuButton || !isDrawerOpen()) return;
    root.classList.remove("nav-open");
    nav.classList.remove("is-open");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", "Open menu");
    if (backdrop) backdrop.hidden = true;
    if (restoreFocus) (lastFocus && document.contains(lastFocus) ? lastFocus : menuButton).focus({ preventScroll: true });
  }

  if (nav && menuButton) {
    backdrop = document.createElement("div");
    backdrop.className = "nav-backdrop";
    backdrop.hidden = true;
    backdrop.addEventListener("click", () => closeDrawer());
    document.body.appendChild(backdrop);

    menuButton.addEventListener("click", () => {
      if (isDrawerOpen()) closeDrawer();
      else openDrawer();
    });

    // Close after choosing a destination (including same-page anchors).
    nav.addEventListener("click", event => {
      if (event.target.closest("a[href]")) {
        closeDrawer(false);
        closeSubmenus();
      }
    });

    // Keep keyboard focus inside the open drawer. The close button sits after
    // the drawer in the DOM, so focus is moved explicitly rather than relying
    // on the browser's natural tab order.
    document.addEventListener("keydown", event => {
      if (!isDrawerOpen() || event.key !== "Tab") return;
      const focusable = focusableInDrawer();
      if (!focusable.length) return;
      event.preventDefault();
      const index = focusable.indexOf(document.activeElement);
      const step = event.shiftKey ? -1 : 1;
      const next = index === -1 ? 0 : (index + step + focusable.length) % focusable.length;
      focusable[next].focus();
    });
  }

  // Escape closes whichever navigation layer is open.
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (isDrawerOpen()) {
      closeDrawer();
    } else if (submenuItems.some(item => item.classList.contains("is-open"))) {
      const openItem = submenuItems.find(item => item.classList.contains("is-open"));
      closeSubmenus();
      if (openItem && openItem.contains(document.activeElement)) openItem.querySelector(".nav-submenu-toggle").focus();
    }
  });

  // Clicking anywhere outside the navigation closes the desktop dropdown.
  document.addEventListener("click", event => {
    if (desktopQuery.matches && nav && !nav.contains(event.target)) closeSubmenus();
  });

  // Switching between drawer and desktop layouts resets the navigation state.
  desktopQuery.addEventListener("change", () => {
    closeDrawer(false);
    closeSubmenus();
  });

  window.addEventListener("resize", setHeaderHeight, { passive: true });
  window.addEventListener("load", setHeaderHeight); // older browsers run this file before the styles arrive
  setHeaderHeight();

  /* ---------------------------------------------------------------------
   * Scroll-linked chrome
   * - the header is a little whiter once the page has scrolled, and clear glass
   *   while a photo at the top of the page is behind it;
   * - product pages: the WhatsApp/call bar ([data-sticky-cta]) appears on
   *   phones after the price card ([data-sticky-anchor]) has scrolled away,
   *   and hides again while the footer is on screen.
   * One passive listener, one layout read per frame.
   * ------------------------------------------------------------------- */
  const stickyBar = document.querySelector("[data-sticky-cta]");
  const stickyAnchors = stickyBar ? [...document.querySelectorAll("[data-sticky-anchor]")] : [];
  const footer = document.querySelector(".site-footer");
  const photoHead = document.querySelector("main > .kh-hero:first-child, main > .page-hero.has-photo:first-child");
  // White product tiles inside the section: white text cannot pass over them.
  const photoTiles = photoHead && photoHead.querySelector(".kh-hero-visual");
  let scrollFrame = 0;

  function updateScrollState() {
    scrollFrame = 0;
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 2);
    if (header && photoHead) {
      const photo = photoHead.getBoundingClientRect();
      header.classList.toggle("is-over-photo", photo.top <= 8 && photo.bottom > 40 &&
        !(photoTiles && photoTiles.getBoundingClientRect().top < 68));
    }
    if (!stickyBar) return;
    const anchor = stickyAnchors.find(element => element.getClientRects().length > 0);
    const passed = anchor ? anchor.getBoundingClientRect().bottom < 0 : window.scrollY > 600;
    const footerInView = footer ? footer.getBoundingClientRect().top < window.innerHeight : false;
    const show = passed && !footerInView && !isDrawerOpen();
    stickyBar.classList.toggle("is-visible", show);
    if (show) stickyBar.removeAttribute("inert"); else stickyBar.setAttribute("inert", "");
  }

  window.addEventListener("scroll", () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScrollState);
  }, { passive: true });
  document.addEventListener("kisan:language-change", () => requestAnimationFrame(updateScrollState));
  updateScrollState();

  /* ---------------------------------------------------------------------
   * Footer year + saved language
   * ------------------------------------------------------------------- */
  const year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());

  try {
    const savedLanguage = localStorage.getItem(STORAGE_KEY);
    if (savedLanguage === "hi") applyLanguage("hi");
  } catch (_) { /* the site works without local storage */ }
})();

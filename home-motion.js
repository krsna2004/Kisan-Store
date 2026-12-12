/* Homepage motion and interaction (index.html only).
   1. Scroll reveal   2. Carousel arrows   3. Hero depth   4. Card spotlight

   Progressive enhancement: the page is complete without this file. It changes no
   text and no layout; everything it animates is transform or opacity (see home.css,
   "6. Motion"). With "reduce motion" switched on in the device settings, only the
   carousel arrows are added. */
(() => {
  "use strict";

  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const motionAllowed = () => !reduceMotion.matches;

  /* 1. Scroll reveal ---------------------------------------------------
     Only blocks that start below the visible screen are hidden, so nothing the
     visitor has already seen disappears, and the first paint is unchanged. */
  const REVEAL = [
    ".trust-item",
    "#products > .container > .section-heading",
    ".carousel-section",
    ".top-brands h2", ".top-brands-subtitle", ".brand-marquee",
    ".reviews-heading", ".reviews-carousel", ".review-write-area",
    ".home-panel",
    ".home-section .section-heading.centered",
    ".home-card",
    "#latest-guides .carousel-heading", "#blog-carousel", "#latest-guides .carousel-footer",
    ".location-panel",
    ".cta-card"
  ].join(",");
  const STAGGER_MS = 90;

  function setupReveal() {
    if (!motionAllowed() || !("IntersectionObserver" in window)) return;

    const fold = window.innerHeight;
    const pending = [...document.querySelectorAll(REVEAL)]
      .filter(element => element.getBoundingClientRect().top >= fold);
    if (!pending.length) return;

    // Siblings revealed together follow each other in a short cascade.
    const order = new Map();
    pending.forEach(element => {
      const index = order.get(element.parentElement) || 0;
      order.set(element.parentElement, index + 1);
      element.style.setProperty("--reveal-delay", `${Math.min(index, 4) * STAGGER_MS}ms`);
      element.classList.add("reveal");
    });

    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const element = entry.target;
        observer.unobserve(element);
        element.classList.add("is-revealed");
        // Afterwards the element gets its own hover transitions back.
        const delay = parseFloat(element.style.getPropertyValue("--reveal-delay")) || 0;
        window.setTimeout(() => {
          element.classList.remove("reveal", "is-revealed");
          element.style.removeProperty("--reveal-delay");
        }, delay + 1200);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });

    pending.forEach(element => observer.observe(element));
  }

  /* 2. Carousel arrows -------------------------------------------------
     Touch screens swipe; mouse and keyboard users get previous/next buttons.
     The buttons only appear when the cards do not all fit on the screen. */
  const CHEVRON = '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">' +
    '<path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function arrowButton(carousel, direction) {
    const en = direction < 0 ? "Show previous items" : "Show next items";
    const hi = direction < 0 ? "पिछले देखें" : "अगले देखें";
    const button = document.createElement("button");
    button.type = "button";
    button.className = `carousel-arrow carousel-arrow-${direction < 0 ? "prev" : "next"}`;
    button.setAttribute("aria-controls", carousel.id);
    // data-en/data-hi: script.js translates the label with the rest of the page.
    button.innerHTML = `${CHEVRON}<span class="visually-hidden" data-en="${en}" data-hi="${hi}">${root.lang === "hi" ? hi : en}</span>`;
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-disabled") === "true") return;
      carousel.scrollBy({
        left: direction * Math.max(carousel.clientWidth * 0.8, 220),
        behavior: motionAllowed() ? "smooth" : "auto"
      });
    });
    return button;
  }

  function setupCarousel(carousel) {
    const host = carousel && carousel.previousElementSibling;
    if (!host || !host.classList.contains("carousel-heading") || !carousel.id) return;

    const previous = arrowButton(carousel, -1);
    const next = arrowButton(carousel, 1);
    const controls = document.createElement("div");
    controls.className = "carousel-controls";
    controls.hidden = true;
    controls.append(previous, next);
    host.appendChild(controls);

    let frame = 0;
    function update() {
      frame = 0;
      const max = carousel.scrollWidth - carousel.clientWidth;
      controls.hidden = max <= 4;
      previous.setAttribute("aria-disabled", String(carousel.scrollLeft <= 4));
      next.setAttribute("aria-disabled", String(carousel.scrollLeft >= max - 4));
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };

    carousel.addEventListener("scroll", schedule, { passive: true });
    if ("ResizeObserver" in window) new ResizeObserver(schedule).observe(carousel);
    else window.addEventListener("resize", schedule, { passive: true });
    // home.js re-renders the cards after loading the catalogue and on language change.
    new MutationObserver(schedule).observe(carousel, { childList: true });
    schedule();
  }

  /* 3. Hero depth --------------------------------------------------------
     The owner photo, shapes and cards follow the mouse by a few pixels, each by a
     different amount, which reads as depth. Mouse only. */
  function setupHero() {
    const hero = document.querySelector(".owner-hero");
    const visual = hero && hero.querySelector(".owner-visual");
    if (!hero || !visual) return;

    // The ambient loops (home.css section 6) pause while their section is off screen.
    if ("IntersectionObserver" in window) {
      const loops = new IntersectionObserver(entries => {
        entries.forEach(entry => entry.target.classList.toggle("is-paused", !entry.isIntersecting));
      });
      [hero, document.querySelector(".home-bottom-cta")].forEach(section => section && loops.observe(section));
    }

    let frame = 0;
    let x = 0;
    let y = 0;
    function apply() {
      frame = 0;
      visual.style.setProperty("--px", x.toFixed(3));
      visual.style.setProperty("--py", y.toFixed(3));
    }

    hero.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse" || !finePointer.matches || !motionAllowed()) return;
      // Position on the screen, -1 to 1 on each axis: no layout reads needed.
      x = (event.clientX / window.innerWidth) * 2 - 1;
      y = (event.clientY / window.innerHeight) * 2 - 1;
      if (!frame) frame = requestAnimationFrame(apply);
    }, { passive: true });

    hero.addEventListener("pointerleave", () => {
      x = 0;
      y = 0;
      if (!frame) frame = requestAnimationFrame(apply);
    });
  }

  /* 4. Card spotlight -----------------------------------------------------
     A soft light follows the mouse across the large cards. */
  const SPOTLIGHT = ".home-card, .home-panel, .map-link-card";

  function setupSpotlight() {
    const main = document.querySelector("main");
    if (!main) return;

    let frame = 0;
    let card = null;
    let pointerX = 0;
    let pointerY = 0;
    function apply() {
      frame = 0;
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${Math.round(pointerX - box.left)}px`);
      card.style.setProperty("--my", `${Math.round(pointerY - box.top)}px`);
    }

    main.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse" || !finePointer.matches || !motionAllowed()) return;
      card = event.target.closest(SPOTLIGHT);
      if (!card) return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (!frame) frame = requestAnimationFrame(apply);
    }, { passive: true });
  }

  document.querySelectorAll(".product-carousel, .blog-carousel").forEach(setupCarousel);
  setupReveal();
  setupHero();
  setupSpotlight();
})();

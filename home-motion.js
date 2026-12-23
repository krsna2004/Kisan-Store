/* Homepage motion and interaction (index.html only).
   1. Scroll reveal   2. Card galleries   3. Statement fill

   Progressive enhancement: the page is complete without this file. It changes no
   text and no layout; everything it animates is transform or opacity, except the
   statement fill (one heading's background size). With "reduce motion" switched
   on in the device settings, only the gallery controls are added. */
(() => {
  "use strict";

  // Its styles are added from here, so they never delay the first paint.
  const styles = document.createElement("link");
  styles.rel = "stylesheet";
  styles.href = "/home-motion.css";
  document.head.appendChild(styles);

  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motionAllowed = () => !reduceMotion.matches;

  /* 1. Scroll reveal ---------------------------------------------------
     Only blocks that start below the visible screen are hidden, so nothing the
     visitor has already seen disappears, and the first paint is unchanged. */
  const REVEAL = [
    ".kh-facts-list > li",
    ".kh-head",
    ".kh-rail",
    ".kh-brands-head", ".kh-brands .brand-marquee",
    ".kh-statement .kh-eyebrow", ".kh-statement-text", ".kh-steps > li", ".kh-statement .kh-actions",
    ".kh-trade-photo", ".kh-trade-copy",
    ".kh-index-row",
    ".reviews-carousel", ".review-write-area",
    ".kh-visit-copy", ".kh-visit-card",
    ".kh-cta .container > *"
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
        }, delay + 1300);
      });
    }, { rootMargin: "0px 0px -10% 0px", threshold: 0.06 });

    pending.forEach(element => observer.observe(element));
  }

  /* 2. Card galleries ---------------------------------------------------
     Under each strip: a scroll progress line and previous/next buttons.
     Touch screens swipe; the buttons serve mouse and keyboard users. Both only
     appear when the cards do not all fit on the screen. */
  const CHEVRON = '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">' +
    '<path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function arrowButton(strip, direction) {
    const en = direction < 0 ? "Show previous items" : "Show next items";
    const hi = direction < 0 ? "पिछले देखें" : "अगले देखें";
    const button = document.createElement("button");
    button.type = "button";
    button.className = `carousel-arrow carousel-arrow-${direction < 0 ? "prev" : "next"}`;
    button.setAttribute("aria-controls", strip.id);
    // data-en/data-hi: script.js translates the label with the rest of the page.
    button.innerHTML = `${CHEVRON}<span class="visually-hidden" data-en="${en}" data-hi="${hi}">${root.lang === "hi" ? hi : en}</span>`;
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-disabled") === "true") return;
      const card = strip.firstElementChild;
      const step = card ? card.getBoundingClientRect().width + 20 : 300;
      const visible = Math.max(1, Math.floor(strip.clientWidth / step));
      strip.scrollBy({ left: direction * step * visible, behavior: motionAllowed() ? "smooth" : "auto" });
    });
    return button;
  }

  function setupGallery(foot) {
    const strip = document.getElementById(foot.getAttribute("data-rail-for"));
    if (!strip) return;

    const progress = document.createElement("div");
    progress.className = "kh-rail-progress";
    progress.setAttribute("aria-hidden", "true");
    const bar = document.createElement("span");
    progress.appendChild(bar);

    const previous = arrowButton(strip, -1);
    const next = arrowButton(strip, 1);
    const controls = document.createElement("div");
    controls.className = "kh-rail-controls";
    controls.append(previous, next);
    progress.hidden = controls.hidden = true;
    foot.append(progress, controls);

    let frame = 0;
    function update() {
      frame = 0;
      const max = strip.scrollWidth - strip.clientWidth;
      const scrollable = max > 4;
      progress.hidden = controls.hidden = !scrollable;
      if (!scrollable) return;
      // The visible share of the strip, growing to full width at the end.
      const share = strip.clientWidth / strip.scrollWidth;
      bar.style.setProperty("--p", (share + (1 - share) * Math.min(1, strip.scrollLeft / max)).toFixed(3));
      previous.setAttribute("aria-disabled", String(strip.scrollLeft <= 4));
      next.setAttribute("aria-disabled", String(strip.scrollLeft >= max - 4));
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };

    strip.addEventListener("scroll", schedule, { passive: true });
    if ("ResizeObserver" in window) new ResizeObserver(schedule).observe(strip);
    else window.addEventListener("resize", schedule, { passive: true });
    // home.js and reviews.js re-render the cards after loading and on language change.
    new MutationObserver(schedule).observe(strip, { childList: true });
    schedule();
  }

  /* 3. Statement fill ----------------------------------------------------
     The statement heading fills in from grey to ink while it moves from the
     lower part of the screen to the upper third. Computers only: work on every
     scroll step makes simple phones stutter. */
  function setupStatement() {
    const section = document.querySelector(".kh-statement");
    const text = section && section.querySelector(".kh-fill");
    if (!text || !window.matchMedia("(min-width: 861px)").matches || !motionAllowed() || !("IntersectionObserver" in window)) return;

    let frame = 0;
    let active = false;
    function update() {
      frame = 0;
      const box = text.getBoundingClientRect();
      const viewport = window.innerHeight;
      const start = viewport * 0.85;  // heading top here: nothing filled
      const end = viewport * 0.3;     // heading bottom here: all filled
      const progress = (start - box.top) / (start - end + box.height);
      text.style.setProperty("--fill", `${(Math.max(0, Math.min(1, progress)) * 100).toFixed(1)}%`);
    }
    const schedule = () => { if (active && !frame) frame = requestAnimationFrame(update); };

    new IntersectionObserver(entries => {
      active = entries[0].isIntersecting;
      schedule();
    }, { rootMargin: "20% 0px" }).observe(section);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    update();
    section.classList.add("is-fill-ready");
    if (reduceMotion.addEventListener) reduceMotion.addEventListener("change", () => section.classList.toggle("is-fill-ready", motionAllowed()));
  }

  document.querySelectorAll(".kh-rail-foot[data-rail-for]").forEach(setupGallery);
  setupReveal();
  setupStatement();
})();

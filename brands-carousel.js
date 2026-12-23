/* Homepage "Top Brands" marquee: a continuous, single-set logo strip.
   Logos come from content/brands.json (generated from assets/brands/). */
(() => {
  "use strict";

  const section = document.querySelector(".top-brands");
  const track = document.getElementById("brand-track");
  if (!section || !track) return;

  const SPEED = 45; // pixels per second
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let frame = 0;
  let previousTime = 0;
  let offset = 0;
  let firstWidth = 0; // cached width of the first logo (avoids layout reads every frame)
  let visible = false;
  let paused = false;   // the visitor pressed Pause
  let hovering = false; // a mouse is over the logos

  function measureFirst() {
    const first = track.firstElementChild;
    firstWidth = first ? first.getBoundingClientRect().width : 0;
  }

  function step(time) {
    if (previousTime) offset += SPEED * Math.min((time - previousTime) / 1000, 0.05);
    previousTime = time;

    // Move the first logo to the end once it has scrolled out of view.
    if (firstWidth > 0 && offset >= firstWidth) {
      offset -= firstWidth;
      track.appendChild(track.firstElementChild);
      measureFirst();
    }

    track.style.transform = `translate3d(${-offset}px, 0, 0)`;
    frame = requestAnimationFrame(step);
  }

  function start() {
    if (frame || paused || hovering || !visible || document.hidden || reducedMotion.matches || !track.children.length) return;
    previousTime = 0;
    frame = requestAnimationFrame(step);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function render(brands) {
    const fragment = document.createDocumentFragment();

    brands.forEach(brand => {
      const item = document.createElement("div");
      item.className = "brand-item";

      const img = document.createElement("img");
      const small = /^\/assets\/resized\/[A-Za-z0-9_-]+\.webp$/.test(brand.small || "") ? brand.small : "";
      img.src = small || `/assets/brands/${brand.image}`;
      img.alt = ""; // the visible brand name below is the accessible label
      img.width = 100;
      img.height = 100;
      img.loading = "lazy";
      img.decoding = "async";

      const label = document.createElement("span");
      label.textContent = brand.name;

      item.append(img, label);
      fragment.appendChild(item);
    });

    track.replaceChildren(fragment);
    section.hidden = false;
    syncControl();
    requestAnimationFrame(() => { measureFirst(); start(); });
  }

  async function loadBrands() {
    try {
      const response = await fetch("/content/brands.json");
      if (!response.ok) throw new Error("Unable to load brands");
      const brands = await response.json();

      const valid = Array.isArray(brands) ? brands.filter(brand =>
        brand &&
        typeof brand.name === "string" &&
        typeof brand.image === "string" &&
        /^[a-zA-Z0-9 _-]+\.(png|webp|jpe?g|svg)$/i.test(brand.image)
      ) : [];

      if (!valid.length) {
        section.hidden = true;
        return;
      }
      render(valid);
    } catch (error) {
      console.error("Brand carousel:", error);
      section.hidden = true;
    }
  }

  // Animate only while the strip is on screen and the tab is visible.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (visible) start(); else stop();
    }, { rootMargin: "100px" }).observe(section);
  } else {
    visible = true;
  }

  // With reduced motion the strip becomes a scroll area (style.css section 17):
  // keyboard users must be able to focus it to scroll it.
  const marquee = section.querySelector(".brand-marquee");
  function syncScrollArea() {
    if (!marquee) return;
    if (reducedMotion.matches) {
      marquee.tabIndex = 0;
      marquee.setAttribute("role", "region");
      marquee.setAttribute("aria-labelledby", "top-brands-title");
    } else {
      ["tabindex", "role", "aria-labelledby"].forEach(name => marquee.removeAttribute(name));
    }
  }
  syncScrollArea();

  // Moving content must be pausable (WCAG 2.2.2): the strip stops while a mouse
  // is over it, and a Pause / Play button stops it for keyboard and touch users.
  const isHindi = () => document.documentElement.lang === "hi";
  const control = document.createElement("button");
  control.type = "button";
  control.className = "brand-marquee-control";
  control.hidden = true;
  const controlWrap = document.createElement("div");
  controlWrap.className = "brand-marquee-controls container";
  controlWrap.appendChild(control);
  if (marquee) marquee.after(controlWrap);

  const controlIcon = document.createElement("span");
  controlIcon.setAttribute("aria-hidden", "true");
  const controlText = document.createElement("span");
  control.append(controlIcon, controlText);

  function syncControl() {
    control.hidden = reducedMotion.matches || !track.children.length;
    control.classList.toggle("is-paused", paused);
    controlIcon.textContent = paused ? "▶" : "❚❚";
    controlText.textContent = paused ? (isHindi() ? "चलाएँ" : "Play") : (isHindi() ? "रोकें" : "Pause");
    // The name keeps the visible word and says what it controls.
    control.setAttribute("aria-label", paused
      ? (isHindi() ? "ब्रांड लोगो चलाएँ" : "Play brand logos")
      : (isHindi() ? "ब्रांड लोगो रोकें" : "Pause brand logos"));
  }

  control.addEventListener("click", () => {
    paused = !paused;
    if (paused) stop(); else start();
    syncControl();
  });

  if (marquee) marquee.addEventListener("pointerenter", event => {
    if (event.pointerType !== "mouse") return;
    hovering = true;
    stop();
  });
  if (marquee) marquee.addEventListener("pointerleave", event => {
    if (event.pointerType !== "mouse") return;
    hovering = false;
    start();
  });

  document.addEventListener("kisan:language-change", syncControl);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  if (reducedMotion.addEventListener) reducedMotion.addEventListener("change", () => {
    syncScrollArea();
    syncControl();
    if (reducedMotion.matches) stop(); else start();
  });
  window.addEventListener("resize", measureFirst, { passive: true });

  loadBrands();
})();

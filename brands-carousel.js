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
    if (frame || !visible || document.hidden || reducedMotion.matches || !track.children.length) return;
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
      img.src = `/assets/brands/${brand.image}`;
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

  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  reducedMotion.addEventListener?.("change", () => {
    syncScrollArea();
    if (reducedMotion.matches) stop(); else start();
  });
  window.addEventListener("resize", measureFirst, { passive: true });

  loadBrands();
})();

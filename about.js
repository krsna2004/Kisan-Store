/* About page motion (about.html only). Styles: about.css › Motion.

   Progressive enhancement: the page is complete without this file. It only adds
   classes (and one custom property for the owner's line), animates transform,
   opacity and clip-path, and does nothing when "reduce motion" is on.
   1. Scroll reveal   2. Photo wipe   3. Road draw   4. Owner's line fill */
(() => {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduceMotion.matches || !("IntersectionObserver" in window)) return;

  const STAGGER_MS = 110;
  const fold = window.innerHeight;
  // Only blocks that start below the visible screen are hidden, so nothing the
  // visitor has already seen disappears and the first paint is unchanged.
  const below = element => element.getBoundingClientRect().top >= fold * 0.92;

  /** Hide each element with `hideClass`, then add .is-in as it scrolls into view. */
  function onArrive(elements, hideClass, { stagger = true, keepClass = false, margin = "-10%" } = {}) {
    const pending = elements.filter(below);
    if (!pending.length) return;

    const order = new Map();
    pending.forEach(element => {
      if (stagger) {
        const index = order.get(element.parentElement) || 0;
        order.set(element.parentElement, index + 1);
        element.style.setProperty("--ab-delay", `${Math.min(index, 4) * STAGGER_MS}ms`);
      }
      element.classList.add(hideClass);
    });

    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const element = entry.target;
        observer.unobserve(element);
        element.classList.add("is-in");
        if (keepClass) return;
        // Afterwards the element is plain again (its hover effects come back).
        const delay = parseFloat(element.style.getPropertyValue("--ab-delay")) || 0;
        window.setTimeout(() => {
          element.classList.remove(hideClass, "is-in");
          element.style.removeProperty("--ab-delay");
        }, delay + 2000);
      });
    }, { rootMargin: `0px 0px ${margin} 0px`, threshold: 0.08 });

    pending.forEach(element => observer.observe(element));
  }

  /* 1–3 */
  onArrive([...document.querySelectorAll("[data-ab-reveal]")], "ab-reveal");
  onArrive([...document.querySelectorAll("[data-ab-photo]")], "ab-wipe");
  onArrive([...document.querySelectorAll(".ab-route")], "ab-draw", { stagger: false, keepClass: true, margin: "-15%" });

  /* 4. The owner's line fills from grey to ink while it moves from the lower
     part of the screen to the upper third (computers only). */
  const quote = document.querySelector(".ab-quote");
  const text = quote && quote.querySelector(".ab-fill");
  if (text && window.matchMedia("(min-width: 861px)").matches) {
    let frame = 0;
    let active = false;
    const update = () => {
      frame = 0;
      const box = text.getBoundingClientRect();
      const viewport = window.innerHeight;
      const start = viewport * 0.85;   // top of the line here: nothing filled
      const end = viewport * 0.35;     // bottom of the line here: all filled
      const progress = (start - box.top) / (start - end + box.height);
      text.style.setProperty("--fill", `${(Math.max(0, Math.min(1, progress)) * 100).toFixed(1)}%`);
    };
    const schedule = () => { if (active && !frame) frame = requestAnimationFrame(update); };

    new IntersectionObserver(entries => {
      active = entries[0].isIntersecting;
      schedule();
    }, { rootMargin: "20% 0px" }).observe(quote);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    update();
    quote.classList.add("is-fill-ready");
  }

  // If "reduce motion" is switched on while the page is open, show everything.
  if (reduceMotion.addEventListener) reduceMotion.addEventListener("change", event => {
    if (!event.matches) return;
    document.querySelectorAll(".ab-reveal,.ab-wipe,.ab-draw").forEach(element => element.classList.add("is-in"));
    if (quote) quote.classList.remove("is-fill-ready");
  });
})();

/* Loads Cloudflare Turnstile only when a review form is about to be used,
   instead of on every page view. Shared by index.html and reviews.html.

   window.kisanTurnstile.load()  – inject the script and render the widget(s)
   window.kisanTurnstile.reset() – reset the rendered widget(s) after a submit */
(() => {
  "use strict";

  const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=kisanTurnstileReady";
  const containers = () => [...document.querySelectorAll(".cf-turnstile")];
  const widgetIds = [];
  let requested = false;

  window.kisanTurnstileReady = () => {
    containers().forEach(container => {
      if (container.dataset.rendered) return;
      container.dataset.rendered = "true";
      widgetIds.push(window.turnstile.render(container, {
        sitekey: container.dataset.sitekey,
        theme: container.dataset.theme || "light"
      }));
    });
  };

  function load() {
    if (requested || !containers().length) return;
    requested = true;
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }

  function reset() {
    if (!window.turnstile) return;
    widgetIds.forEach(id => window.turnstile.reset(id));
  }

  window.kisanTurnstile = { load, reset };

  // Load when the visitor opens, focuses or scrolls near a review form.
  document.querySelectorAll(".review-form-details").forEach(details => {
    details.addEventListener("toggle", () => { if (details.open) load(); });
  });

  containers().forEach(container => {
    const form = container.closest("form");
    if (form) form.addEventListener("focusin", load, { once: true });
    if (!container.closest("details") && "IntersectionObserver" in window) {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer.disconnect();
          load();
        }
      }, { rootMargin: "600px 0px" });
      observer.observe(container);
    }
  });
})();

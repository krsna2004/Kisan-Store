/* Contact page product-enquiry form → store Google Sheet (Apps Script). */
(() => {
  "use strict";

  const ENDPOINT =
    "https://script.google.com/macros/s/AKfycbyv66Z94EiaxqKNQCfIgqQl9tKJNL3SGzcZajDMxkySWaLwJkjN05g-y4qrgot0m2u2/exec";

  const form = document.getElementById("ks-contact-form");
  const status = document.getElementById("ks-contact-status");
  if (!form || !status) return;

  const button = form.querySelector('button[type="submit"]');
  const isHindi = () => document.documentElement.lang === "hi";

  function showStatus(type, en, hi) {
    status.textContent = isHindi() ? hi : en;
    status.className = `ks-form-status ${type}`;
    status.hidden = false;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (form.elements.website.value) return; // honeypot: silently ignore bots
    if (button.disabled) return;

    status.hidden = true;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");

    const data = new URLSearchParams();
    ["customerName", "phone", "locality", "product"].forEach(key => {
      data.set(key, form.elements[key].value.trim());
    });
    data.set("enquiryConsent", form.elements.enquiryConsent.checked ? "yes" : "no");
    data.set("marketingConsent", form.elements.marketingConsent.checked ? "yes" : "no");
    data.set("website", "");
    data.set("pageUrl", location.href);

    try {
      // Apps Script responses are opaque (no CORS), so success means "sent".
      await fetch(ENDPOINT, { method: "POST", mode: "no-cors", body: data });
      form.reset();
      showStatus(
        "success",
        "Thank you! Your enquiry was submitted. Please call us if you need an immediate response.",
        "धन्यवाद! आपकी पूछताछ भेज दी गई है। तुरंत जवाब के लिए कृपया कॉल करें।"
      );
    } catch (_) {
      showStatus(
        "error",
        "We could not submit your enquiry. Please call or WhatsApp +91 96675 40112.", // kisan:phone-display
        "आपकी पूछताछ नहीं भेजी जा सकी। कृपया +91 96675 40112 पर कॉल या व्हाट्सऐप करें।" // kisan:phone-display
      );
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  });
})();

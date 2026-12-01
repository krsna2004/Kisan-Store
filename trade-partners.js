/* Trade Partner registration: records the application in the store's Google
   Sheet (Apps Script) and opens WhatsApp with the details pre-filled. */
(() => {
  "use strict";

  const SCRIPT_URL =
    "https://script.google.com/macros/s/AKfycbz1MukerA3rkKCoQEXxWbyuPqksVyeVF1eRR7QGJFc5TiPJeJRQgD-vV22TWkSnJLwu/exec";
  const WHATSAPP_NUMBER = "919667540112"; // kisan:whatsapp-number (set from content/settings/business.json by the build)

  const form = document.getElementById("tpPartnerForm");
  const status = document.getElementById("tpFormStatus");
  if (!form) return;

  const isHindi = () => document.documentElement.lang === "hi";

  function setStatus(en, hi, isError = false) {
    if (!status) return;
    status.textContent = isHindi() ? hi : en;
    status.classList.toggle("is-error", isError);
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const button = form.querySelector('button[type="submit"]');
    if (button.disabled) return;

    const data = new FormData(form);
    const value = key => String(data.get(key) || "").trim();
    const phone = value("phone");
    const digits = phone.replace(/\D/g, "");

    if (digits.length < 8 || digits.length > 15) {
      setStatus(
        "Please enter a valid phone number, including the country code if needed.",
        "कृपया सही फ़ोन नंबर लिखें (ज़रूरत हो तो देश का कोड भी)।",
        true
      );
      form.elements.phone.focus();
      return;
    }

    const message = [
      "Hello Kisan Hardware & Sanitary Store,",
      "",
      "I would like to register my interest in the Trade Partner Programme.",
      "",
      `Name: ${value("name")}`,
      `Mobile / WhatsApp: ${phone}`,
      `Programme: ${value("partnerType")}`,
      `Profession / Shop: ${value("trade")}`,
      `Village / Town / City: ${value("location")}`,
      `Additional details: ${value("message") || "Not provided"}`,
      "",
      "Please let me know the next steps. Thank you."
    ].join("\n");

    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

    // Open the tab synchronously (inside the click) so pop-up blockers allow it;
    // its address is set once the registration request has been sent.
    const whatsappWindow = window.open("about:blank", "_blank");

    button.disabled = true;
    setStatus("Submitting your registration…", "आपका रजिस्ट्रेशन भेजा जा रहा है…");

    try {
      // Apps Script does not return CORS headers, so the response is opaque:
      // reaching this point means the request was sent, not that it was saved.
      await fetch(SCRIPT_URL, { method: "POST", body: new URLSearchParams(data), mode: "no-cors" });
    } catch (_) {
      // The WhatsApp message below still delivers the registration.
    } finally {
      button.disabled = false;
    }

    if (whatsappWindow && !whatsappWindow.closed) {
      whatsappWindow.opener = null;
      whatsappWindow.location.href = whatsappUrl;
    } else {
      // Pop-up blocked: continue in the current tab instead.
      window.location.href = whatsappUrl;
    }

    setStatus(
      "WhatsApp is opening with your details. Please review the message and tap Send.",
      "आपकी जानकारी के साथ व्हाट्सऐप खुल रहा है। संदेश जाँचें और भेजें दबाएँ।"
    );
  });
})();

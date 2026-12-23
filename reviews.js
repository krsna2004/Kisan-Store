
(function () {
  "use strict";

  const url = SUPABASE_URL.replace(/\/$/, "");
  const key = SUPABASE_ANON_KEY;

  // Replace this with your exact Cloudflare Worker URL.
  const WORKER_URL = "https://kisan-store-review-api.krishnayadav422004.workers.dev/";

  const carousel = document.getElementById("reviews-carousel");
  const form = document.getElementById("customer-review-form");
  const statusMessage = document.getElementById("review-form-status");

  if (!carousel || !form) return;

  const headers = {
    "apikey": key,
    "Authorization": "Bearer " + key,
    "Content-Type": "application/json"
  };

  // Messages follow the site language (script.js sets <html lang>).
  const isHindi = () => document.documentElement.lang === "hi";
  const tr = (en, hi) => (isHindi() ? hi : en);
  let lastMessage = null;

  function setMessage(en, hi, isError) {
    if (!statusMessage) return;
    lastMessage = { en, hi, isError };
    statusMessage.textContent = tr(en, hi);
    statusMessage.style.color = isError ? "#b91c1c" : "#267342";
  }

  function resetCaptcha() {
    if (window.kisanTurnstile) window.kisanTurnstile.reset();
    else if (window.turnstile) window.turnstile.reset();
  }
  
// Custom homepage rating dropdown

(function () {
  const dropdown = document.getElementById("form-rating-dropdown");
  const trigger = document.getElementById("review-rating-trigger");
  const menu = document.getElementById("review-rating-options");
  const valueInput = document.getElementById("review-rating");
  const valueLabel = document.getElementById("review-rating-value");

  if (!dropdown || !trigger || !menu || !valueInput || !valueLabel) {
    return;
  }

  const options = Array.from(
    menu.querySelectorAll("button[data-value]")
  );

  function closeMenu(returnFocus) {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");

    if (returnFocus) trigger.focus();
  }

  trigger.addEventListener("click", function () {
    const opening = menu.hidden;

    menu.hidden = !opening;
    trigger.setAttribute("aria-expanded", String(opening));
  });

  options.forEach(function (option) {
    option.addEventListener("click", function () {
      valueInput.value = option.dataset.value;

      showChoice(option);

      options.forEach(function (item) {
        const selected = item === option;

        item.classList.toggle("is-selected", selected);
        item.setAttribute(
          "aria-selected",
          selected ? "true" : "false"
        );
      });

      closeMenu(false);
    });
  });

  document.addEventListener("click", function (event) {
    if (!dropdown.contains(event.target)) {
      closeMenu(false);
    }
  });

  trigger.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      closeMenu(true);
    }
  });

  // The trigger shows the chosen option: its drawn stars (reviews.css), then its label.
  function showChoice(option) {
    valueLabel.textContent = "";
    if (!option) {
      valueLabel.textContent = tr("Select your rating", "अपनी रेटिंग चुनें");
      return;
    }
    const starsEl = option.querySelector(".rating-stars");
    const label = option.querySelectorAll("span")[1];
    if (starsEl) valueLabel.append(starsEl.cloneNode(true), " ");
    valueLabel.append(label ? label.textContent.trim() : "");
  }
  function showSelected() {
    showChoice(options.find(item => item.dataset.value === valueInput.value));
  }
  showSelected();
  document.addEventListener("kisan:language-change", showSelected);

  // Reset the custom dropdown when the form is reset.
  form.addEventListener("reset", function () {
    valueInput.value = "";
    valueLabel.textContent = tr("Select your rating", "अपनी रेटिंग चुनें");

    options.forEach(function (option) {
      option.classList.remove("is-selected");
      option.setAttribute("aria-selected", "false");
    });

    closeMenu(false);
  });
})();
  

  function createReviewCard(review) {
    const card = document.createElement("article");
    card.className = "review-card";

    // Five drawn stars (reviews.css); --r is how many are filled.
    const rating = Math.max(0, Math.min(5, Math.round(Number(review.rating) || 0)));
    const stars = document.createElement("div");
    stars.className = "review-stars";
    stars.setAttribute("role", "img");
    stars.style.setProperty("--r", String(rating));
    stars.setAttribute(
      "aria-label",
      tr(rating + " out of 5 stars", "5 में से " + rating + " स्टार")
    );

    const name = document.createElement("h3");
    name.textContent = review.customer_name;

    const location = document.createElement("div");
    location.className = "review-location";
    location.textContent = review.location || tr("Customer", "ग्राहक");

    const message = document.createElement("p");
    message.className = "review-message";
    message.textContent = review.review_text;

    // Initial in a circle beside the name and place.
    const avatar = document.createElement("span");
    avatar.className = "review-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = (Array.from(String(review.customer_name || "").trim())[0] || "•").toLocaleUpperCase();

    const who = document.createElement("div");
    who.className = "review-who";
    who.append(name, location);

    const identity = document.createElement("div");
    identity.className = "review-identity";
    identity.append(avatar, who);

    card.append(stars, message, identity);
    return card;
  }

  async function loadReviews() {
    carousel.setAttribute("aria-busy", "true");

    try {
      const params = new URLSearchParams({
        select: "customer_name,location,rating,review_text,created_at",
        status: "eq.approved",
        order: "created_at.desc",
        limit: "12"
      });

      const response = await fetch(
        url + "/rest/v1/reviews?" + params.toString(),
        { headers: headers }
      );

      if (!response.ok) {
        throw new Error("Could not load customer reviews.");
      }

      const reviews = await response.json();
      carousel.replaceChildren();

      if (!reviews.length) {
        const empty = document.createElement("p");
        empty.className = "review-empty";
        empty.dataset.en = "Customer reviews will appear here as they are approved.";
        empty.dataset.hi = "ग्राहक समीक्षाएँ स्वीकृत होने के बाद यहाँ दिखाई देंगी।";
        empty.textContent = tr(empty.dataset.en, empty.dataset.hi);
        carousel.appendChild(empty);
        return;
      }

      reviews.forEach(function (review) {
        carousel.appendChild(createReviewCard(review));
      });

    } catch (error) {
      console.error("Review loading error:", error);

      const empty = document.createElement("p");
      empty.className = "review-empty";
      empty.dataset.en = "Reviews could not load right now. Please try again later.";
      empty.dataset.hi = "अभी समीक्षाएँ लोड नहीं हो सकीं। कृपया बाद में फिर से देखें।";
      empty.textContent = tr(empty.dataset.en, empty.dataset.hi);
      carousel.replaceChildren(empty);

    } finally {
      carousel.setAttribute("aria-busy", "false");
    }
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();

    const submitButton = form.querySelector('[type="submit"]');
    if (submitButton.disabled) return;

    const customerName =
      form.elements.customer_name.value.trim();

    const location =
      form.elements.location.value.trim();

    const rating =
      Number(form.elements.rating.value);

    const reviewText =
      form.elements.review_text.value.trim();

    const captchaField =
      form.querySelector('[name="cf-turnstile-response"]');

    const turnstileToken = captchaField
      ? captchaField.value
      : "";

    if (
      customerName.length < 2 ||
      customerName.length > 80 ||
      !Number.isInteger(rating) ||
      rating < 1 ||
      rating > 5 ||
      reviewText.length < 10 ||
      reviewText.length > 1000 ||
      location.length > 100
    ) {
      setMessage("Please check your details and try again.", "कृपया अपनी जानकारी जाँचें और फिर से कोशिश करें।", true);
      return;
    }

    if (!turnstileToken) {
      if (window.kisanTurnstile) window.kisanTurnstile.load();
      setMessage("Please complete the security verification.", "कृपया सुरक्षा जाँच पूरी करें।", true);
      return;
    }

    if (WORKER_URL === "PASTE_YOUR_WORKER_URL_HERE") {
      setMessage("Review submission is not configured yet.", "समीक्षा भेजने की सुविधा अभी जुड़ी नहीं है।", true);
      return;
    }

    submitButton.disabled = true;
    setMessage("Submitting your review…", "आपकी समीक्षा भेजी जा रही है…", false);

    try {
      const response = await fetch(WORKER_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          customer_name: customerName,
          location: location || null,
          rating: rating,
          review_text: reviewText,
          turnstileToken: turnstileToken
        })
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "Review submission failed."
        );
      }

      form.reset();
      resetCaptcha();

      setMessage(
        "Thank you! Your review has been submitted and is awaiting approval.",
        "धन्यवाद! आपकी समीक्षा भेज दी गई है और स्वीकृति के बाद दिखाई देगी।",
        false
      );

    } catch (error) {
      console.error("Review submission error:", error);

      // The worker's own error text is English; Hindi readers get the general message.
      setMessage(
        error.message || "Sorry, your review could not be submitted. Please try again.",
        "माफ़ कीजिए, आपकी समीक्षा नहीं भेजी जा सकी। कृपया फिर से कोशिश करें।",
        true
      );

      resetCaptcha();

    } finally {
      submitButton.disabled = false;
    }
  });

  // Language switch: refresh the texts this script wrote.
  document.addEventListener("kisan:language-change", function () {
    if (lastMessage && statusMessage && statusMessage.textContent) {
      statusMessage.textContent = tr(lastMessage.en, lastMessage.hi);
    }
    carousel.querySelectorAll(".review-empty[data-en]").forEach(function (el) {
      el.textContent = tr(el.dataset.en, el.dataset.hi);
    });
  });

  loadReviews();
})();
    

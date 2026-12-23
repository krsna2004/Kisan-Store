
(function () {
  "use strict";

  const SUPABASE_ROOT = String(SUPABASE_URL || "").replace(/\/$/, "");
  const SUPABASE_KEY = SUPABASE_ANON_KEY;
  const WORKER_URL = "https://kisan-store-review-api.krishnayadav422004.workers.dev/";
  const PAGE_SIZE = 12;

  const grid = document.getElementById("reviews-page-grid");
  const averageEl = document.getElementById("reviews-average");
  const averageStarsEl = document.getElementById("reviews-average-stars");
  const totalEl = document.getElementById("reviews-total");
  const breakdownEl = document.getElementById("rating-breakdown");
  const filterWrap = document.getElementById("reviews-filter");
  const filterTrigger = document.getElementById("reviews-filter-trigger");
  const filterMenu = document.getElementById("reviews-filter-menu");
  const filterValue = document.getElementById("reviews-filter-value");
  const filterOptions = Array.from(
    document.querySelectorAll(".custom-filter-option")
  );
  const moreButton = document.getElementById("reviews-load-more");
  const status = document.getElementById("reviews-page-status");
  const resultsLabel = document.getElementById("reviews-results-label");
  const form = document.getElementById("customer-review-form");
  const formStatus = document.getElementById("review-form-status");

  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: "Bearer " + SUPABASE_KEY
  };

  let offset = 0;
  let selectedRating = "all";
  let loading = false;
  let requestId = 0; // drops the answer of an older request (filter or language changed meanwhile)
  let finished = false;

  // Texts follow the site language (script.js sets <html lang> and fires
  // "kisan:language-change"; the handler at the end re-renders).
  const isHindi = () => document.documentElement.lang === "hi";
  const tr = (en, hi) => (isHindi() ? hi : en);
  let lastFormMessage = null;

  function setFormMessage(en, hi, isError) {
    if (!formStatus) return;

    lastFormMessage = { en, hi, isError };
    formStatus.textContent = tr(en, hi);
    formStatus.style.color = isError ? "#b91c1c" : "#267342";
  }

  function resetCaptcha() {
    if (window.turnstile) {
      try {
        if (window.kisanTurnstile) window.kisanTurnstile.reset();
        else window.turnstile.reset();
      } catch (error) {
        console.warn("Turnstile reset could not be completed:", error);
      }
    }
  }

  // Custom rating dropdown for filtering reviews.
  function closeFilter(returnFocus) {
    if (!filterMenu || !filterTrigger) return;

    filterMenu.hidden = true;
    filterTrigger.setAttribute("aria-expanded", "false");

    if (returnFocus) filterTrigger.focus();
  }

  function openFilter() {
    if (!filterMenu || !filterTrigger) return;

    filterMenu.hidden = false;
    filterTrigger.setAttribute("aria-expanded", "true");

    const selected = filterMenu.querySelector('[aria-selected="true"]');

    if (selected) selected.focus();
  }

  function chooseRating(value, option) {
    selectedRating = value;
    filterValue.textContent = option.textContent.replace(/\s+/g, " ").trim();

    filterOptions.forEach(function (item) {
      const active = item.dataset.value === value;

      item.classList.toggle("is-selected", active);
      item.setAttribute("aria-selected", active ? "true" : "false");
    });

    closeFilter(false);
    loadReviews(true);
  }

  if (filterTrigger && filterMenu) {
    filterTrigger.addEventListener("click", function () {
      const isOpen =
        filterTrigger.getAttribute("aria-expanded") === "true";

      if (isOpen) {
        closeFilter(false);
      } else {
        openFilter();
      }
    });

    filterOptions.forEach(function (option) {
      option.addEventListener("click", function () {
        chooseRating(option.dataset.value, option);
      });

      option.addEventListener("keydown", function (event) {
        const currentIndex = filterOptions.indexOf(option);

        if (
          event.key === "ArrowDown" ||
          event.key === "ArrowUp"
        ) {
          event.preventDefault();

          const direction =
            event.key === "ArrowDown" ? 1 : -1;

          filterOptions[
            (currentIndex + direction + filterOptions.length) %
              filterOptions.length
          ].focus();

        } else if (event.key === "Escape") {
          event.preventDefault();
          closeFilter(true);
        }
      });
    });

    document.addEventListener("click", function (event) {
      if (filterWrap && !filterWrap.contains(event.target)) {
        closeFilter(false);
      }
    });

    filterTrigger.addEventListener("keydown", function (event) {
      // Enter and Space already press the button, which opens or closes the list.
      if (event.key === "ArrowDown") {
        event.preventDefault();
        openFilter();
      } else if (event.key === "Escape") {
        closeFilter(false);
      }
    });
  }

  // Custom rating dropdown for review submission.
  (function () {
    const dropdown = document.getElementById("form-rating-dropdown");
    const trigger = document.getElementById("review-rating-trigger");
    const menu = document.getElementById("review-rating-options");
    const valueInput = document.getElementById("review-rating");
    const valueLabel = document.getElementById("review-rating-value");

    if (!dropdown || !trigger || !menu || !valueInput) return;

    const options = menu.querySelectorAll("button[data-value]");

    function closeMenu() {
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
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
          item.classList.remove("is-selected");
          item.setAttribute("aria-selected", "false");
        });

        option.classList.add("is-selected");
        option.setAttribute("aria-selected", "true");

        closeMenu();
      });
    });

    document.addEventListener("click", function (event) {
      if (!dropdown.contains(event.target)) {
        closeMenu();
      }
    });

    trigger.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeMenu();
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
      valueLabel.append((label || option).textContent.replace(/\s+/g, " ").trim());
    }

    function syncLabel() {
      showChoice(menu.querySelector('button[data-value="' + valueInput.value + '"]'));
    }
    syncLabel();
    document.addEventListener("kisan:language-change", syncLabel);

    const reviewForm = document.getElementById("customer-review-form");

    if (reviewForm) {
      reviewForm.addEventListener("reset", function () {
        valueInput.value = "";
        valueLabel.textContent = tr("Select your rating", "अपनी रेटिंग चुनें");

        options.forEach(function (option) {
          option.classList.remove("is-selected");
          option.setAttribute("aria-selected", "false");
        });

        closeMenu();
      });
    }
  })();

  // Create clean, cream-coloured customer review cards.
  function createReviewCard(review) {
    const card = document.createElement("article");
    card.className = "review-card";

    const rating = Math.max(
      1,
      Math.min(5, Number(review.rating) || 0)
    );

    const header = document.createElement("div");
    header.className = "review-card-header";

    const identity = document.createElement("div");
    identity.className = "review-card-identity";

    const name = document.createElement("h3");
    name.className = "review-card-name";
    name.textContent = review.customer_name || tr("Customer", "ग्राहक");

    identity.appendChild(name);

    if (review.location && review.location.trim()) {
      const location = document.createElement("div");
      location.className = "review-location";
      location.textContent = review.location.trim();

      identity.appendChild(location);
    }

    // Five drawn stars (reviews.css); --r is how many are filled.
    const stars = document.createElement("div");
    stars.className = "review-stars";
    stars.setAttribute("role", "img");
    stars.style.setProperty("--r", String(Math.round(rating)));

    stars.setAttribute(
      "aria-label",
      tr(rating + " out of 5 stars", "5 में से " + rating + " स्टार")
    );

    const avatar = document.createElement("span");
    avatar.className = "review-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = (Array.from(String(review.customer_name || "").trim())[0] || "•").toLocaleUpperCase();
    identity.prepend(avatar);

    header.append(identity, stars);

    const message = document.createElement("p");
    message.className = "review-message";
    message.textContent = review.review_text || "";

    card.append(header, message);

    return card;
  }

  // Load overall rating and rating breakdown.
  async function loadSummary() {
    const counts = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0
    };

    let total = 0;
    let pageOffset = 0;

    while (true) {
      const params = new URLSearchParams({
        select: "rating",
        status: "eq.approved",
        order: "created_at.desc",
        limit: "1000",
        offset: String(pageOffset)
      });

      const response = await fetch(
        SUPABASE_ROOT + "/rest/v1/reviews?" + params,
        { headers: headers }
      );

      if (!response.ok) {
        throw new Error("Could not load rating summary.");
      }

      const rows = await response.json();

      rows.forEach(function (row) {
        const rating = Number(row.rating);

        if (Object.prototype.hasOwnProperty.call(counts, rating)) {
          counts[rating] += 1;
          total += 1;
        }
      });

      if (rows.length < 1000) break;

      pageOffset += rows.length;
    }

    const weightedTotal = Object.keys(counts).reduce(
      function (sum, rating) {
        return sum + Number(rating) * counts[rating];
      },
      0
    );

    const average = total ? weightedTotal / total : 0;

    // With no reviews, "—" above five empty stars reads like a zero rating:
    // say there are none yet and point to the form instead.
    if (averageEl) {
      averageEl.textContent = total ? average.toFixed(1) : tr("No reviews yet", "अभी कोई समीक्षा नहीं");
      averageEl.classList.toggle("is-empty", !total);
      averageEl.classList.remove("is-pending");
    }

    if (averageStarsEl) {
      const rounded = Math.round(average);

      averageStarsEl.hidden = !total;
      averageStarsEl.textContent = "";
      averageStarsEl.setAttribute("role", "img");
      averageStarsEl.style.setProperty("--r", String(rounded));
      averageStarsEl.setAttribute("aria-label", tr(average.toFixed(1) + " out of 5 stars", "5 में से " + average.toFixed(1) + " स्टार"));
    }

    if (totalEl) {
      if (total) {
        totalEl.textContent = tr(
          total + " approved customer " + (total === 1 ? "review" : "reviews"),
          total + " स्वीकृत ग्राहक " + (total === 1 ? "समीक्षा" : "समीक्षाएँ")
        );
      } else {
        const link = document.createElement("a");
        link.href = "#write-a-review";
        link.textContent = tr("Be the first to write one", "पहली समीक्षा आप लिखें");
        totalEl.replaceChildren(link);
      }
    }

    if (breakdownEl) {
      breakdownEl.replaceChildren();

      [5, 4, 3, 2, 1].forEach(function (rating) {
        const row = document.createElement("div");
        row.className = "rating-row";

        const label = document.createElement("span");
        label.textContent = tr(rating + " star", rating + " स्टार");

        const track = document.createElement("div");
        track.className = "rating-track";
        track.setAttribute("role", "img");

        track.setAttribute(
          "aria-label",
          tr(counts[rating] + " of " + total + " reviews", total + " में से " + counts[rating] + " समीक्षाएँ")
        );

        const fill = document.createElement("div");
        fill.className = "rating-fill";

        fill.style.width = total
          ? (counts[rating] / total * 100) + "%"
          : "0%";

        track.appendChild(fill);

        const count = document.createElement("span");
        count.textContent = String(counts[rating]);

        row.append(label, track, count);
        breakdownEl.appendChild(row);
      });
    }
  }

  // Grey placeholder cards shown while the first page of reviews loads.
  // Hidden from screen readers: the status line announces the loading.
  function placeholderCards() {
    return [1, 2, 3].map(function () {
      const card = document.createElement("div");
      card.className = "review-card review-placeholder";
      card.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 5; i += 1) card.appendChild(document.createElement("span"));
      return card;
    });
  }

  function emptyState() {
    const box = document.createElement("div");
    box.className = "review-empty";

    const text = document.createElement("p");

    if (selectedRating !== "all") {
      text.textContent = tr("There are no approved reviews with this star rating yet.", "इस स्टार रेटिंग की कोई स्वीकृत समीक्षा अभी नहीं है।");
      box.appendChild(text);
      return box;
    }

    text.textContent = tr("No reviews yet. Be the first to share your experience.", "अभी कोई समीक्षा नहीं है। अपना अनुभव लिखने वाले पहले ग्राहक बनें।");

    const link = document.createElement("a");
    link.className = "button button-primary";
    link.href = "#write-a-review";
    link.textContent = tr("Write a review", "समीक्षा लिखें");

    box.append(text, link);
    return box;
  }

  // Load approved reviews with rating filters and pagination.
  async function loadReviews(reset) {
    // "Load more" waits its turn; a new filter or language always starts again.
    if (!grid || (!reset && (loading || finished))) {
      return;
    }
    const id = ++requestId;

    if (reset) {
      offset = 0;
      finished = false;
      grid.replaceChildren(...placeholderCards());

      if (moreButton) {
        moreButton.hidden = true;
      }
    }

    loading = true;
    grid.setAttribute("aria-busy", "true");

    if (moreButton) {
      moreButton.disabled = true;
      moreButton.textContent = tr("Loading…", "लोड हो रहा है…");
    }

    if (status) {
      status.textContent = tr("Loading approved reviews…", "स्वीकृत समीक्षाएँ लोड हो रही हैं…");
    }

    try {
      const params = new URLSearchParams({
        select: "customer_name,location,rating,review_text,created_at",
        status: "eq.approved",
        order: "created_at.desc",
        limit: String(PAGE_SIZE),
        offset: String(offset)
      });

      if (selectedRating !== "all") {
        params.set("rating", "eq." + selectedRating);
      }

      const response = await fetch(
        SUPABASE_ROOT + "/rest/v1/reviews?" + params,
        { headers: headers }
      );

      if (!response.ok) {
        throw new Error("Could not load customer reviews.");
      }

      const reviews = await response.json();
      if (id !== requestId) return;

      if (reset) grid.replaceChildren();

      if (reset && reviews.length === 0) {
        grid.appendChild(emptyState());

      } else {
        reviews.forEach(function (review) {
          grid.appendChild(createReviewCard(review));
        });
      }

      offset += reviews.length;
      finished = reviews.length < PAGE_SIZE;

      if (moreButton) {
        moreButton.hidden = finished;
      }

      if (resultsLabel) {
        resultsLabel.textContent =
          selectedRating === "all"
            ? tr("Latest approved reviews", "नवीनतम स्वीकृत समीक्षाएँ")
            : tr("Showing " + selectedRating + "-star reviews", selectedRating + "-स्टार समीक्षाएँ");
      }

      if (status) {
        status.textContent = reviews.length
          ? tr(
              "Showing " + offset + " review" + (offset === 1 ? "" : "s") + " in this view.",
              offset + (offset === 1 ? " समीक्षा दिखाई जा रही है।" : " समीक्षाएँ दिखाई जा रही हैं।")
            )
          : "";
      }

    } catch (error) {
      if (id !== requestId) return;
      console.error("Reviews page loading error:", error);

      if (reset) {
        const empty = document.createElement("p");
        empty.className = "review-empty";

        empty.textContent = tr(
          "Reviews could not load right now. Please refresh the page and try again.",
          "अभी समीक्षाएँ लोड नहीं हो सकीं। कृपया पेज दोबारा खोलें।"
        );

        grid.replaceChildren(empty);
      }

      if (status) {
        status.textContent = tr("Unable to load reviews at the moment.", "अभी समीक्षाएँ लोड नहीं हो पा रही हैं।");
      }

    } finally {
      if (id === requestId) {
        loading = false;
        grid.setAttribute("aria-busy", "false");

        if (moreButton) {
          moreButton.disabled = false;
          moreButton.textContent = tr("Load more reviews", "और समीक्षाएँ देखें");
        }
      }
    }
  }

  // Submit reviews through the existing Cloudflare Worker.
  function setupReviewForm() {
    if (!form) return;

    form.addEventListener("submit", async function (event) {
      event.preventDefault();

      const submitButton = form.querySelector('[type="submit"]');

      if (!submitButton || submitButton.disabled) {
        return;
      }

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
        setFormMessage(
          "Please check your details and try again.",
          "कृपया अपनी जानकारी जाँचें और फिर से कोशिश करें।",
          true
        );
        return;
      }

      if (!turnstileToken) {
        if (window.kisanTurnstile) window.kisanTurnstile.load();
        setFormMessage(
          "Please complete the security verification.",
          "कृपया सुरक्षा जाँच पूरी करें।",
          true
        );
        return;
      }

      submitButton.disabled = true;

      setFormMessage("Submitting your review…", "आपकी समीक्षा भेजी जा रही है…", false);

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

        const result = await response.json().catch(function () {
          return {};
        });

        if (!response.ok || !result.success) {
          throw new Error(
            result.error || "Review submission failed."
          );
        }

        form.reset();
        resetCaptcha();

        setFormMessage(
          "Thank you! Your review has been submitted and is awaiting approval.",
          "धन्यवाद! आपकी समीक्षा भेज दी गई है और स्वीकृति के बाद दिखाई देगी।",
          false
        );

      } catch (error) {
        console.error("Review submission error:", error);

        // The worker's own error text is English; Hindi readers get the general message.
        setFormMessage(
          error.message ||
            "Sorry, your review could not be submitted. Please try again.",
          "माफ़ कीजिए, आपकी समीक्षा नहीं भेजी जा सकी। कृपया फिर से कोशिश करें।",
          true
        );

        resetCaptcha();

      } finally {
        submitButton.disabled = false;
      }
    });
  }

  // Load more reviews.
  if (moreButton) {
    moreButton.addEventListener("click", function () {
      loadReviews(false);
    });
  }

  // Initialize the page.
  setupReviewForm();

  function summaryError(error) {
    console.error("Review summary error:", error);

    if (averageEl) {
      averageEl.textContent = "—";
      averageEl.classList.remove("is-empty");
      averageEl.classList.add("is-pending");
    }
    if (averageStarsEl) averageStarsEl.hidden = true;

    if (totalEl) {
      totalEl.textContent = tr(
        "Rating summary is temporarily unavailable.",
        "रेटिंग का सारांश अभी उपलब्ध नहीं है।"
      );
    }

    if (breakdownEl) {
      const note = document.createElement("p");
      note.className = "reviews-muted";
      note.textContent = tr(
        "Rating breakdown is temporarily unavailable.",
        "रेटिंग का विवरण अभी उपलब्ध नहीं है।"
      );
      breakdownEl.replaceChildren(note);
    }
  }

  loadSummary().catch(summaryError);
  loadReviews(true);

  // The filter button shows the selected option's (translated) text.
  function syncFilterLabel() {
    const selected = filterOptions.find(item => item.dataset.value === selectedRating);
    if (selected && filterValue) filterValue.textContent = selected.textContent.replace(/\s+/g, " ").trim();
  }
  syncFilterLabel();

  // Language switch: everything this script wrote is redrawn in the new
  // language (the filter label is copied from the selected, translated option).
  document.addEventListener("kisan:language-change", function () {
    syncFilterLabel();
    if (lastFormMessage && formStatus && formStatus.textContent) {
      formStatus.textContent = tr(lastFormMessage.en, lastFormMessage.hi);
    }
    loadSummary().catch(summaryError);
    loadReviews(true);
  });

})();
          

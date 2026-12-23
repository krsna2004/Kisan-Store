// Review admin: sign in, then approve or reject customer reviews.
// Access is enforced by Supabase (row-level security and is_review_admin);
// hiding the dashboard here is only presentation.
(function () {
  "use strict";

  // Never run inside a frame on another page (a hidden frame could trick the admin into clicking).
  if (window.top !== window.self) {
    document.documentElement.textContent = "";
    return;
  }

  const $ = id => document.getElementById(id);
  const sections = { boot: $("boot-section"), login: $("login-section"), dashboard: $("dashboard-section") };
  const loginForm = $("login-form");
  const loginMessage = $("login-message");
  const passwordInput = $("admin-password");
  const passwordToggle = $("password-toggle");
  const dashboardMessage = $("dashboard-message");
  const list = $("reviews-admin-list");
  const resultCount = $("result-count");
  const moreButton = $("more-button");
  const refreshButton = $("refresh-button");
  const logoutButton = $("logout-button");
  const search = $("review-search");
  const ratingFilter = $("review-rating-filter");
  const sort = $("review-sort");
  const toast = $("toast");
  const filterButtons = [...document.querySelectorAll("[data-filter]")];

  const FETCH_SIZE = 500; // rows per request
  const PAGE_SIZE = 20;   // cards shown at a time
  const TOAST_MS = 8000;
  const LABELS = { pending: "Pending", approved: "Approved", rejected: "Rejected" };
  const VIEWS = {
    pending: ["Pending", "New reviews waiting for your decision.", "You’re all caught up", "New customer reviews will appear here."],
    approved: ["Approved", "These reviews can be seen on your website.", "No approved reviews", "Reviews you approve will be listed here."],
    rejected: ["Rejected", "These reviews are hidden from your website.", "No rejected reviews", "Reviews you reject will be listed here."],
    all: ["All reviews", "Every review customers have sent.", "No reviews yet", "Customer reviews will appear here."]
  };

  let db = null;
  let reviews = [];
  let filter = "pending";
  let visible = PAGE_SIZE;
  let loadId = 0; // drops the answer of an older load or an ended session
  let loaded = false;
  let undoAction = null;
  let toastTimer = 0;

  // ------------------------------------------------------------ helpers
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const use = document.createElementNS(ns, "use");
    use.setAttribute("href", "/assets/icons/sprite.svg#i-" + name);
    svg.append(use);
    return svg;
  }

  // Customer text goes in with textContent only; Hindi gets its own language.
  function customerText(tag, className, text) {
    const node = el(tag, className, text);
    if (/[\u0900-\u097F]/.test(text)) node.lang = "hi";
    return node;
  }

  const stars = review => Math.max(0, Math.min(5, Math.round(Number(review.rating) || 0)));
  const nameOf = review => String(review.customer_name || "").trim() || "Customer";
  const plural = n => n + (n === 1 ? " review" : " reviews");

  function formatDate(value) {
    const date = new Date(value);
    return isNaN(date) ? "" : date.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function notice(node, text, isError) {
    node.textContent = text || "";
    node.hidden = !text;
    node.classList.toggle("is-error", !!isError);
  }

  function show(name) {
    Object.keys(sections).forEach(key => { sections[key].hidden = key !== name; });
  }

  // ------------------------------------------------------------ sign in
  function showLogin(message, isError) {
    loadId++;
    reviews = [];
    loaded = false;
    filter = "pending";
    visible = PAGE_SIZE;
    search.value = ratingFilter.value = "";
    sort.value = "newest";
    list.replaceChildren();
    notice(dashboardMessage, "");
    hideToast();
    notice(loginMessage, message, isError);
    show("login");
  }

  async function openDashboard() {
    const { data, error } = await db.auth.getSession();
    if (error || !data.session) return showLogin("");

    const check = await db.rpc("is_review_admin");
    if (check.error) {
      return showLogin("Could not check your access. Check your internet connection and sign in again.", true);
    }
    if (check.data !== true) {
      await db.auth.signOut();
      return showLogin("This account does not have review administrator access.", true);
    }
    show("dashboard");
    await loadReviews();
  }

  loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = loginForm.querySelector('[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = "Signing in…";
    notice(loginMessage, "");
    try {
      const { error } = await db.auth.signInWithPassword({
        email: $("admin-email").value.trim(),
        password: passwordInput.value
      });
      if (error) {
        notice(loginMessage, error.status === 400
          ? "Sign-in failed. Check your email and password."
          : "Sign-in failed: " + error.message, true);
        return;
      }
      loginForm.reset();
      setPasswordVisible(false);
      await openDashboard();
    } catch (error) {
      showLogin("Could not sign in. Check your internet connection and try again.", true);
    } finally {
      button.disabled = false;
      button.textContent = "Sign in";
    }
  });

  function setPasswordVisible(on) {
    passwordInput.type = on ? "text" : "password";
    passwordToggle.textContent = on ? "Hide" : "Show";
    passwordToggle.setAttribute("aria-pressed", String(on));
  }
  passwordToggle.addEventListener("click", () => setPasswordVisible(passwordInput.type === "password"));

  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    try {
      const { error } = await db.auth.signOut();
      if (error) throw error;
      showLogin("You have signed out.");
    } catch (error) {
      notice(dashboardMessage, "Sign out failed. Please try again.", true);
    } finally {
      logoutButton.disabled = false;
    }
  });

  // ------------------------------------------------------------ data
  async function loadReviews() {
    const id = ++loadId;
    refreshButton.disabled = true;
    notice(dashboardMessage, "");
    if (!loaded) renderLoading();
    try {
      const rows = new Map(); // by id: a review sent mid-load can shift the pages
      for (let from = 0; ;) {
        const { data, error, count } = await db
          .from("reviews")
          .select("id, customer_name, location, rating, review_text, status, created_at", { count: "exact" })
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, from + FETCH_SIZE - 1);
        if (id !== loadId) return;
        if (error) throw error;
        data.forEach(row => rows.set(row.id, row));
        from += data.length;
        if (!data.length || from >= (count || 0)) break;
      }
      reviews = [...rows.values()];
      loaded = true;
      render();
    } catch (error) {
      if (id !== loadId) return;
      notice(dashboardMessage, "Could not load reviews: " + (error.message || "unknown error") + ". Use Refresh to try again.", true);
      if (!loaded) {
        list.replaceChildren();
        resultCount.textContent = "";
      }
    } finally {
      if (id === loadId || !sections.login.hidden) refreshButton.disabled = false;
    }
  }

  async function setStatus(review, status, isUndo) {
    const previous = review.status;
    const session = loadId;
    const card = list.querySelector('[data-id="' + CSS.escape(String(review.id)) + '"]');
    const index = card ? [...list.children].indexOf(card) : -1;
    const hadFocus = !!card && card.contains(document.activeElement);
    const buttons = card ? [...card.querySelectorAll("button")] : [];
    buttons.forEach(button => { button.disabled = true; });
    notice(dashboardMessage, "");
    hideToast();

    try {
      // Asking for the row back shows whether the change was really saved: a
      // blocked update returns no error, only no rows.
      const { data, error } = await db.from("reviews").update({ status }).eq("id", review.id).select("id");
      if (error) throw error;
      if (!data || !data.length) throw new Error("the change was not saved");
    } catch (error) {
      buttons.forEach(button => { button.disabled = false; });
      if (!sections.dashboard.hidden) {
        notice(dashboardMessage, "Could not update the review from " + nameOf(review) + ": " + (error.message || "unknown error") + ".", true);
        dashboardMessage.scrollIntoView({ block: "center" });
      }
      return;
    }
    if (sections.dashboard.hidden) return;

    // A refresh may have replaced the rows while the change was being saved.
    const current = session === loadId ? review : reviews.find(row => row.id === review.id) || review;
    current.status = status;
    render();

    // Keep keyboard users in place: the same action on the card that took this
    // one's spot, else the card itself. Never a different action, so pressing
    // Enter again cannot reject (or remove) by accident.
    if (hadFocus) {
      const next = list.querySelector('[data-id="' + CSS.escape(String(review.id)) + '"]') ||
        list.children[Math.min(index, list.children.length - 1)];
      (next.querySelector('[data-status="' + status + '"]') || next).focus();
    }

    if (isUndo) showToast(nameOf(review) + "’s review is " + LABELS[status].toLowerCase() + " again");
    else showToast(nameOf(review) + "’s review " + LABELS[status].toLowerCase(), () => setStatus(current, previous, true));
  }

  // ------------------------------------------------------------ rendering
  function matching() {
    const words = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const time = review => Date.parse(review.created_at) || 0;
    const order = {
      newest: (a, b) => time(b) - time(a),
      oldest: (a, b) => time(a) - time(b),
      lowest: (a, b) => stars(a) - stars(b) || time(b) - time(a),
      highest: (a, b) => stars(b) - stars(a) || time(b) - time(a)
    }[sort.value];
    return reviews.filter(review => {
      if (filter !== "all" && review.status !== filter) return false;
      if (ratingFilter.value && stars(review) !== Number(ratingFilter.value)) return false;
      const text = [review.customer_name, review.location, review.review_text].join(" ").toLocaleLowerCase();
      return words.every(word => text.includes(word));
    }).sort(order);
  }

  function render() {
    renderSide();
    const [title, lead] = VIEWS[filter];
    $("view-title").textContent = title;
    $("view-lead").textContent = lead;
    if (!loaded) return;

    const found = matching();
    const shown = found.slice(0, visible);
    list.removeAttribute("aria-busy");
    list.replaceChildren(...(shown.length ? shown.map(renderCard) : [renderEmpty()]));
    resultCount.textContent = !found.length ? ""
      : shown.length < found.length ? "Showing " + shown.length + " of " + plural(found.length) : plural(found.length);
    moreButton.hidden = shown.length >= found.length;
  }

  function renderSide() {
    const counts = { all: reviews.length, pending: 0, approved: 0, rejected: 0 };
    const perStar = [0, 0, 0, 0, 0, 0];
    let sum = 0;
    reviews.forEach(review => {
      if (review.status in LABELS) counts[review.status]++;
      if (review.status === "approved") { perStar[stars(review)]++; sum += stars(review); }
    });
    document.querySelectorAll("[data-count]").forEach(node => {
      node.textContent = loaded ? counts[node.dataset.count] : "–";
    });
    filterButtons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.filter === filter)));

    const total = counts.approved;
    const average = total ? sum / total : 0;
    $("summary-average").textContent = total ? average.toFixed(1) : "–";
    $("summary-stars").style.setProperty("--r", String(Math.round(average)));
    $("summary-total").textContent = !loaded ? "Loading…" : total ? "From " + plural(total) : "No approved reviews yet";
    $("summary-bars").replaceChildren(...[5, 4, 3, 2, 1].map(value => {
      const row = el("li");
      const label = el("span", "", String(value));
      label.append(el("span", "visually-hidden", value === 1 ? " star:" : " stars:"));
      const track = el("span", "ra-track");
      const fill = el("i");
      fill.style.setProperty("--w", (total ? perStar[value] / total * 100 : 0) + "%");
      track.append(fill);
      row.append(label, track, el("span", "", String(perStar[value])));
      return row;
    }));
  }

  function renderCard(review) {
    const name = nameOf(review);
    const card = el("article", "ra-card");
    card.dataset.id = review.id;
    card.tabIndex = -1;

    const avatar = el("span", "review-avatar", Array.from(name)[0].toLocaleUpperCase());
    avatar.setAttribute("aria-hidden", "true");
    const who = el("div", "ra-who");
    const meta = el("p");
    const place = String(review.location || "").trim();
    if (place) meta.append(customerText("span", "", place), " · ");
    meta.append(el("span", "ra-date", formatDate(review.created_at)));
    who.append(customerText("h2", "", name), meta);
    const top = el("div", "ra-card-top");
    top.append(avatar, who);
    // The other views are one status each: the badge would only repeat the title.
    if (filter === "all") top.append(el("span", "ra-status is-" + review.status, LABELS[review.status] || String(review.status)));

    const rating = stars(review);
    const starRow = el("div", "review-stars");
    starRow.setAttribute("role", "img");
    starRow.setAttribute("aria-label", rating + " out of 5 stars");
    starRow.style.setProperty("--r", String(rating));

    const actions = el("div", "ra-actions");
    const action = (label, className, iconName, status) => {
      const button = el("button", "button " + className);
      button.type = "button";
      button.dataset.status = status;
      button.setAttribute("aria-label", label + ": review from " + name);
      button.append(icon(iconName), el("span", "", label));
      button.addEventListener("click", () => setStatus(review, status));
      actions.append(button);
    };
    if (review.status !== "rejected") {
      action(review.status === "approved" ? "Remove from website" : "Reject", "button-light", "close", "rejected");
    }
    if (review.status !== "approved") action("Approve", "ra-approve", "check", "approved");

    card.append(top, starRow, customerText("p", "ra-text", String(review.review_text || "")), actions);
    return card;
  }

  function renderEmpty() {
    const box = el("div", "ra-empty");
    box.tabIndex = -1;
    const filtered = search.value.trim() || ratingFilter.value;
    const [, , title, text] = VIEWS[filter];
    box.append(
      icon(filtered ? "search" : filter === "pending" ? "check" : "chat"),
      el("h2", "", filtered ? "No matching reviews" : title),
      el("p", "", filtered ? "Try another word or rating." : text)
    );
    if (filtered) {
      const clear = el("button", "button button-sm", "Clear filters");
      clear.type = "button";
      clear.addEventListener("click", () => {
        search.value = ratingFilter.value = "";
        resetList();
        search.focus();
      });
      box.append(clear);
    }
    return box;
  }

  function renderLoading() {
    render();
    resultCount.textContent = "Loading reviews…";
    moreButton.hidden = true;
    list.setAttribute("aria-busy", "true");
    list.replaceChildren(...[1, 2, 3].map(() => {
      const card = el("div", "ra-card ra-skeleton");
      card.append(el("i"), el("i"), el("i"));
      return card;
    }));
  }

  // ------------------------------------------------------------ toast
  function hideToast() {
    clearTimeout(toastTimer);
    toast.hidden = true;
    undoAction = null;
  }

  function startToastTimer() {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, TOAST_MS);
  }

  function showToast(text, undo) {
    undoAction = undo || null;
    $("toast-undo").hidden = !undo;
    toast.hidden = false;
    $("toast-text").textContent = text;
    startToastTimer();
  }

  $("toast-undo").addEventListener("click", () => {
    const undo = undoAction;
    $("reviews-main").focus({ preventScroll: true });
    if (undo) undo();
  });
  // Undo stays while it is being used.
  toast.addEventListener("focusin", () => clearTimeout(toastTimer));
  toast.addEventListener("pointerenter", () => clearTimeout(toastTimer));
  toast.addEventListener("focusout", startToastTimer);
  toast.addEventListener("pointerleave", startToastTimer);

  // ------------------------------------------------------------ controls
  function resetList() {
    visible = PAGE_SIZE;
    render();
  }

  filterButtons.forEach(button => button.addEventListener("click", () => {
    filter = button.dataset.filter;
    resetList();
  }));
  search.addEventListener("input", resetList);
  ratingFilter.addEventListener("change", resetList);
  sort.addEventListener("change", resetList);
  refreshButton.addEventListener("click", loadReviews);
  moreButton.addEventListener("click", () => {
    const first = visible;
    visible += PAGE_SIZE;
    render();
    list.children[first]?.querySelector("button")?.focus({ preventScroll: true });
  });

  // ------------------------------------------------------------ start
  async function start() {
    if (!window.supabase) {
      showLogin("The sign-in service could not load. Check your internet connection and reload the page.", true);
      loginForm.querySelector('[type="submit"]').disabled = true;
      return;
    }
    db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    // Signed out in another tab, or the session expired.
    db.auth.onAuthStateChange(event => {
      if (event === "SIGNED_OUT" && !sections.dashboard.hidden) showLogin("Your session has ended. Please sign in again.");
    });
    try {
      await openDashboard();
    } catch (error) {
      showLogin("Could not connect. Check your internet connection and reload the page.", true);
    }
  }

  start();
})();

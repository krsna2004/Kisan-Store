/* The Kisan Store – search button in the header.

   Every page loads only this small file. The search itself
   (website-search-panel.js, website-search.css) is downloaded when a visitor touches, focuses or
   opens the button, or presses ⌘K / Ctrl K or "/". */
(function () {
  "use strict";

  if (document.querySelector(".ks-trigger")) return;

  var TEXT = {
    en: { trigger: "Search the store", open: "Search the website" },
    hi: { trigger: "स्टोर में खोजें", open: "वेबसाइट में खोजें" }
  };
  var isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  var panel = null; // the promise of the loaded search

  var trigger = document.createElement("button");
  trigger.className = "ks-trigger";
  trigger.type = "button";
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.innerHTML = '<svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-search"></use></svg>' +
    '<span class="ks-trigger-label"></span><kbd class="ks-trigger-kbd" aria-hidden="true">' + (isMac ? "⌘K" : "Ctrl K") + "</kbd>";

  function updateText() {
    var words = document.documentElement.lang === "hi" ? TEXT.hi : TEXT.en;
    trigger.querySelector(".ks-trigger-label").textContent = words.trigger;
    trigger.setAttribute("aria-label", words.open + " (" + (isMac ? "⌘K" : "Ctrl+K") + ")");
    trigger.title = words.open + " (" + (isMac ? "⌘K" : "Ctrl K") + ")";
  }

  function load() {
    if (!panel) {
      var styles = new Promise(function (resolve, reject) {
        var link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = "/website-search.css";
        link.onload = resolve;
        link.onerror = function () { reject(new Error("Search could not be downloaded")); };
        document.head.appendChild(link);
      });
      var code = new Promise(function (resolve, reject) {
        var script = document.createElement("script");
        script.src = "/website-search-panel.js";
        script.onload = function () { if (window.kisanSearch) resolve(window.kisanSearch); else reject(new Error("Search did not start")); };
        script.onerror = function () { reject(new Error("Search could not be downloaded")); };
        document.head.appendChild(script);
      });
      panel = Promise.all([code, styles]).then(function (loaded) { return loaded[0]; });
      // No connection: the next tap tries again.
      panel.catch(function () { panel = null; trigger.classList.remove("is-loading"); });
    }
    return panel;
  }

  function open() {
    if (!window.kisanSearch) trigger.classList.add("is-loading");
    load().then(function (search) {
      trigger.classList.remove("is-loading");
      search.open();
    }, function () { /* handled in load() */ });
  }

  trigger.addEventListener("click", open);
  ["pointerenter", "focus", "touchstart"].forEach(function (type) {
    trigger.addEventListener(type, function () {
      load().then(function (search) { search.prepare(); }, function () { /* handled in load() */ });
    }, { passive: true });
  });

  // Keyboard shortcuts, until the search has loaded and handles them itself.
  document.addEventListener("keydown", function (event) {
    if (window.kisanSearch) return;
    var typing = event.target.closest && event.target.closest("input, textarea, select, [contenteditable='true']");
    var command = event.metaKey || event.ctrlKey;
    if ((/^k$/i.test(event.key) && command && !event.altKey) ||
        (event.key === "/" && !typing && !command && !event.altKey)) {
      event.preventDefault();
      open();
    }
  });

  document.addEventListener("kisan:language-change", updateText);
  updateText();
  var actions = document.querySelector(".site-header .header-actions");
  if (actions) actions.insertBefore(trigger, actions.firstChild); else document.body.appendChild(trigger);
})();

/* The Kisan Store – website-wide search.

   One search for the whole website, opened from the header (button, ⌘K /
   Ctrl K, or "/"). It searches products, brands, categories, buying guides,
   Astawan articles, store updates, the gallery and every section of the
   site's pages, in English and Hindi, and forgives typos.

   Nothing is downloaded until a visitor shows intent (hovering, focusing or
   opening the search). The index is then built once and kept for the rest of
   the browser session. */
(() => {
  "use strict";

  if (document.getElementById("kisanSearchRoot")) return;

  /* ------------------------------------------------------------ sources */

  // Pages whose visible text is indexed, section by section.
  const STATIC_PAGES = [
    "/", "/products.html", "/trade-partners.html", "/blog.html", "/media.html",
    "/updates.html", "/contact.html", "/reviews.html", "/about.html", "/astawan/", "/privacy.html"
  ];

  // CMS-generated content indexes.
  const CONTENT_INDEXES = [
    ["/content/products-index.json", "products"],
    ["/content/blog-index.json", "blog"],
    ["/content/updates-index.json", "updates"],
    ["/content/media-index.json", "media"],
    ["/content/astawan-index.json", "astawan"]
  ];

  const CACHE_KEY = "ks-search-index-v3";
  const RECENT_KEY = "ks-recent-searches";
  const RECENT_MAX = 6;

  // Words people type for the same thing (English, Hinglish, Hindi).
  const SYNONYMS = [
    ["pipe", "pipes", "paip", "pipa", "पाइप"],
    ["tap", "taps", "nal", "tonti", "टोंटी", "नल"],
    ["tank", "tanki", "tanky", "टंकी", "टैंक"],
    ["valve", "valv", "वाल्व"],
    ["shower", "फव्वारा", "शावर"],
    ["paint", "pent", "पेंट"],
    ["adhesive", "glue", "fevicol", "fevikwik", "gond", "गोंद"],
    ["fastener", "fasteners", "bolt", "nut", "screw", "pech", "पेंच"],
    ["oil", "engine", "lubricant", "mobil", "तेल"],
    ["hose", "pipe", "hosepipe", "नली"],
    ["boring", "borewell", "submersible", "बोरिंग"],
    ["sanitary", "bathroom", "toilet", "सैनिटरी"],
    ["plumbing", "plumber", "प्लंबिंग"],
    ["hardware", "हार्डवेयर"],
    ["price", "rate", "cost", "daam", "दाम", "कीमत"],
    ["contact", "phone", "call", "number", "whatsapp", "संपर्क"],
    ["timing", "hours", "open", "समय"],
    ["location", "address", "map", "directions", "पता"],
    ["review", "reviews", "rating", "समीक्षा"]
  ];

  /* ------------------------------------------------------------ language */

  const lang = () => (document.documentElement.lang === "hi" ? "hi" : "en");
  const TEXT = {
    en: {
      trigger: "Search the store", open: "Search the website",
      placeholder: "Search products, brands, guides…",
      dialog: "Search The Kisan Store", clear: "Clear search", cancel: "Cancel",
      results: "Search results", loading: "Preparing search…",
      filters: { all: "All", products: "Products", blog: "Guides", astawan: "Astawan", updates: "Updates", media: "Gallery", pages: "Pages" },
      types: { products: "Product", brands: "Brand", categories: "Category", blog: "Buying guide", astawan: "Astawan", updates: "Update", media: "Gallery", pages: "Page" },
      groups: { products: "Products", blog: "Buying guides", astawan: "Astawan", updates: "Store updates", media: "Gallery", pages: "On the website" },
      top: "Top hit", recent: "Recent searches", removeRecent: "Remove", clearRecent: "Clear",
      browse: "Categories & brands", quick: "Go to",
      quickLinks: [["/products.html", "All products", "package"], ["/blog.html", "Buying guides", "book"], ["/trade-partners.html", "Trade partners", "briefcase"], ["/contact.html", "Contact & location", "map-pin"]],
      showAll: n => `Show all ${n}`,
      seeProducts: (n, q) => `See ${n === 1 ? "this product" : `all ${n} products`} for “${q}” in the catalogue`,
      none: q => `Nothing found for “${q}”`,
      noneHelp: "Check the spelling or try a simpler word. The shop has many more items than are listed online.",
      didYouMean: "Did you mean",
      ask: q => `Ask the shop about “${q}” on WhatsApp`,
      askMsg: q => `Namaste, do you have ${q}?`,
      count: n => `${n} ${n === 1 ? "result" : "results"}`,
      navigate: "navigate", select: "open", close: "close",
      unavailable: "Ask for availability", available: "Available"
    },
    hi: {
      trigger: "स्टोर में खोजें", open: "वेबसाइट में खोजें",
      placeholder: "उत्पाद, ब्रांड, जानकारी, पेज खोजें…",
      dialog: "द किसान स्टोर में खोजें", clear: "खोज साफ़ करें", cancel: "बंद करें",
      results: "खोज परिणाम", loading: "खोज तैयार हो रही है…",
      filters: { all: "सभी", products: "उत्पाद", blog: "जानकारी", astawan: "अस्तावन", updates: "अपडेट", media: "गैलरी", pages: "पेज" },
      types: { products: "उत्पाद", brands: "ब्रांड", categories: "श्रेणी", blog: "खरीदारी गाइड", astawan: "अस्तावन", updates: "अपडेट", media: "गैलरी", pages: "पेज" },
      groups: { products: "उत्पाद", blog: "खरीदारी गाइड", astawan: "अस्तावन", updates: "दुकान के अपडेट", media: "गैलरी", pages: "वेबसाइट पर" },
      top: "सबसे सही परिणाम", recent: "हाल की खोजें", removeRecent: "हटाएँ", clearRecent: "साफ़ करें",
      browse: "श्रेणियाँ और ब्रांड", quick: "सीधे जाएँ",
      quickLinks: [["/products.html", "सभी उत्पाद", "package"], ["/blog.html", "खरीदारी गाइड", "book"], ["/trade-partners.html", "ट्रेड पार्टनर्स", "briefcase"], ["/contact.html", "संपर्क और पता", "map-pin"]],
      showAll: n => `सभी ${n} देखें`,
      seeProducts: (n, q) => `“${q}” के लिए कैटलॉग में ${n} उत्पाद देखें`,
      none: q => `“${q}” के लिए कुछ नहीं मिला`,
      noneHelp: "वर्तनी जाँचें या कोई आसान शब्द आज़माएँ। दुकान में ऑनलाइन सूची से कहीं ज़्यादा सामान है।",
      didYouMean: "क्या आपका मतलब था",
      ask: q => `“${q}” के बारे में व्हाट्सऐप पर दुकान से पूछें`,
      askMsg: q => `नमस्ते, क्या आपके पास ${q} है?`,
      count: n => `${n} परिणाम`,
      navigate: "चुनें", select: "खोलें", close: "बंद करें",
      unavailable: "उपलब्धता पूछें", available: "उपलब्ध"
    }
  };
  const t = () => TEXT[lang()];

  const GROUP_OF = { products: "products", brands: "products", categories: "products", blog: "blog", astawan: "astawan", updates: "updates", media: "media", pages: "pages" };
  const GROUP_ORDER = ["products", "blog", "astawan", "updates", "media", "pages"];
  const FILTERS = ["all", ...GROUP_ORDER];
  const ICONS = { products: "package", brands: "tag", categories: "tag", blog: "book", updates: "bell", media: "image", pages: "home", astawan: "map" };

  /* ------------------------------------------------------------ helpers */

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const icon = name => `<svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-${name}"></use></svg>`;
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Lowercase, accents removed; Devanagari letters and marks are kept.
  const normalize = value => String(value || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const tokenize = value => normalize(value).split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);

  function firstString(obj, keys) {
    for (const key of keys) {
      const value = obj?.[key];
      if ((typeof value === "string" || typeof value === "number") && String(value).trim()) return String(value).trim();
    }
    return "";
  }

  // CMS descriptions are Markdown; results show plain text without headings.
  function plainText(value) {
    const lines = String(value || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const body = lines.filter(line => !/^#{1,6}\s/.test(line));
    return (body.length ? body : lines)
      .map(line => line.replace(/^#{1,6}\s+/, "").replace(/^(?:[-*+]|\d+[.)])\s+/, "").replace(/^>\s?/, ""))
      .join(" ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__)(.+?)\1/g, "$2").replace(/`([^`]+)`/g, "$1")
      .replace(/\|/g, " ").replace(/\s+/g, " ").trim();
  }

  const assetUrl = value => {
    const v = String(value || "").trim();
    if (!v) return "";
    if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return /^https:\/\//i.test(v) ? v : "";
    return "/" + v.replace(/^(?:\.?[\/\\])+/, "");
  };
  const safeSrcset = value => (typeof value === "string" && /^[A-Za-z0-9_\-\/., ]+$/.test(value) ? value : "");

  const formatDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}/.test(value || "")) return "";
    const date = new Date(`${value.slice(0, 10)}T00:00:00`);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(lang() === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short", year: "numeric" });
  };

  // The store's WhatsApp number, as already linked on every page.
  function whatsappBase() {
    const link = document.querySelector('a[href^="https://wa.me/"]');
    const match = link?.getAttribute("href")?.match(/wa\.me\/(\d{8,15})/);
    return match ? `https://wa.me/${match[1]}` : "";
  }

  // Damerau-Levenshtein distance with an early exit above `max`.
  function editDistance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const rows = [];
    for (let i = 0; i <= a.length; i++) rows[i] = [i];
    for (let j = 0; j <= b.length; j++) rows[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      let rowMin = Infinity;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let value = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, rows[i - 2][j - 2] + 1);
        rows[i][j] = value;
        if (value < rowMin) rowMin = value;
      }
      if (rowMin > max) return max + 1;
    }
    return rows[a.length][b.length];
  }

  // Devanagari words are short in code units, and one changed letter often
  // makes a different word (पाइप/टाइप), so they get less room for typos.
  const typoAllowance = token => {
    if (/[^\u0000-\u024f]/.test(token)) return token.length >= 7 ? 1 : 0;
    return token.length >= 8 ? 2 : token.length >= 4 ? 1 : 0;
  };

  const synonymsOf = (() => {
    const map = new Map();
    for (const group of SYNONYMS) {
      const norm = group.map(normalize);
      for (const word of norm) map.set(word, [...new Set([...(map.get(word) || []), ...norm.filter(w => w !== word)])]);
    }
    return word => map.get(word) || [];
  })();

  /* ------------------------------------------------------------ index */

  let items = [];
  let vocabulary = [];
  let loadPromise = null;
  let ready = false;

  // Field weights: what a match in each field is worth.
  const W = { title: 10, keys: 6, heads: 4, body: 1 };

  function prepare(raw) {
    const fields = Object.entries(raw.fields)
      .filter(([, value]) => value)
      .map(([name, value]) => {
        const words = [...new Set(tokenize(value))];
        return { weight: W[name] || 1, words, text: ` ${words.join(" ")} ` };
      });
    return { ...raw, index: fields };
  }

  function addStaticPage(url, html, out) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const main = doc.querySelector("main");
    if (!main) return;
    main.querySelectorAll("script, style, noscript, template, svg, [aria-hidden='true'], .ks-honeypot").forEach(node => node.remove());

    const pageTitle = (doc.querySelector("title")?.textContent || url).split(/\s[|–—-]\s/)[0].trim();
    const description = doc.querySelector('meta[name="description"]')?.content || "";
    const h1 = main.querySelector("h1");

    // Walk the page in order and cut it into sections at each heading.
    const sections = [];
    let current = { heading: null, text: [], hi: [] };
    const walker = doc.createTreeWalker(main, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === 1) {
        if (/^H[1-3]$/.test(node.tagName)) {
          sections.push(current);
          current = { heading: node, text: [], hi: [] };
        } else if (node.dataset?.hi && !node.closest("h1,h2,h3")) {
          current.hi.push(node.dataset.hi);
        }
      } else if (!node.parentElement?.closest("h1,h2,h3")) {
        const value = node.textContent.replace(/\s+/g, " ").trim();
        if (value) current.text.push(value);
      }
    }
    sections.push(current);

    const allHeadings = [...main.querySelectorAll("h1,h2,h3")].map(h => h.textContent.trim()).join(" · ");
    const allText = sections.map(s => s.text.join(" ")).join(" ");
    out.push({
      type: "pages", url,
      title: pageTitle, titleHi: h1?.dataset?.hi || "",
      desc: description || allText.slice(0, 200), descHi: "",
      meta: "", metaHi: "",
      fields: { title: `${pageTitle} ${h1?.textContent || ""}`, heads: allHeadings, body: `${description} ${allText}`.slice(0, 6000), keys: sections.flatMap(s => s.hi).join(" ").slice(0, 3000) }
    });

    let added = 0;
    for (const section of sections) {
      const heading = section.heading;
      if (!heading || heading === h1 || added >= 24) continue;
      const title = heading.textContent.replace(/\s+/g, " ").trim();
      const body = section.text.join(" ").replace(/\s+/g, " ").trim();
      if (!title || title.length > 120 || body.length < 30) continue;
      const anchor = heading.id || heading.closest("[id]")?.id || "";
      added++;
      out.push({
        type: "pages", url: anchor ? `${url}#${anchor}` : url,
        title, titleHi: heading.dataset?.hi || heading.querySelector("[data-hi]")?.dataset.hi || "",
        desc: body.slice(0, 400), descHi: section.hi.join(" ").slice(0, 400),
        meta: pageTitle, metaHi: "",
        section: true,
        fields: { title, heads: pageTitle, body: body.slice(0, 2500), keys: [heading.dataset?.hi || "", ...section.hi].join(" ").slice(0, 1500) }
      });
    }
  }

  function addContentItem(item, type, out) {
    if (!item || typeof item !== "object") return;
    const status = firstString(item, ["status"]);
    if (status && status.toLowerCase() !== "published") return;

    const title = firstString(item, ["title", "name", "caption"]);
    const titleHi = firstString(item, ["title_hi", "name_hi", "caption_hi"]);
    if (!title && !titleHi) return;

    const slug = firstString(item, ["slug"]);
    let url = firstString(item, ["url"]);
    // Only pages of this website or https links; anything else gets the normal address.
    if (!/^(?:\/(?![\/\\])|https:\/\/)/i.test(url)) {
      url = {
        blog: slug ? `/blog/${encodeURIComponent(slug)}/` : "/blog.html",
        products: slug ? `/products/${encodeURIComponent(slug)}/` : "/products.html",
        astawan: slug ? `/astawan/${encodeURIComponent(slug)}/` : "/astawan/",
        updates: "/updates.html",
        media: "/media.html"
      }[type] || "/";
    }

    const tags = Array.isArray(item.tags) ? item.tags.join(" ") : firstString(item, ["tags"]);
    const keywords = Array.isArray(item.search_keywords) ? item.search_keywords.join(" ") : firstString(item, ["search_keywords"]);
    const category = firstString(item, ["category"]);
    const categoryHi = firstString(item, ["category_hi"]);
    const brand = firstString(item, ["brand"]);
    const desc = plainText(firstString(item, ["description", "message", "caption", "image_alt"]));
    const descHi = plainText(firstString(item, ["description_hi", "message_hi", "caption_hi"]));
    const date = firstString(item, ["updated_date", "date"]);
    const available = type === "products" ? item.available === true || item.available === "true" : null;

    out.push({
      type, url, title: title || titleHi, titleHi, desc, descHi,
      meta: [category, brand].filter(Boolean).join(" · "),
      metaHi: [categoryHi || category, brand].filter(Boolean).join(" · "),
      date, available,
      image: assetUrl(item.image), srcset: safeSrcset(item.image_srcset),
      fields: {
        title: `${title} ${titleHi}`,
        keys: [category, categoryHi, brand, tags, keywords, item.sku].filter(Boolean).join(" "),
        body: `${desc} ${descHi} ${firstString(item, ["meta_description", "author"])}`
      }
    });
  }

  function addBrandsAndCategories(brands, out) {
    const products = out.filter(item => item.type === "products");
    const categories = new Map();
    for (const product of products) {
      const [category] = product.meta.split(" · ");
      if (!category) continue;
      const entry = categories.get(category) || { hi: product.metaHi.split(" · ")[0], count: 0 };
      entry.count++;
      categories.set(category, entry);
    }
    for (const [name, { hi, count }] of categories) {
      out.push({
        type: "categories", url: `/products.html?q=${encodeURIComponent(name)}`,
        title: name, titleHi: hi !== name ? hi : "", desc: "", descHi: "", count,
        meta: "", metaHi: "",
        fields: { title: `${name} ${hi}`, keys: products.filter(p => p.meta.startsWith(name)).map(p => p.title).join(" ") }
      });
    }
    for (const brand of Array.isArray(brands) ? brands : []) {
      const name = firstString(brand, ["name"]);
      if (!name) continue;
      out.push({
        type: "brands", url: `/products.html?q=${encodeURIComponent(name)}`,
        title: name, titleHi: "", desc: "", descHi: "", meta: "", metaHi: "",
        logo: brand.image && /^[\w.\-]+$/.test(brand.image) ? `/assets/brands/${brand.image}` : "",
        fields: { title: name }
      });
    }
  }

  async function fetchText(url) {
    try {
      const response = await fetch(url, { credentials: "same-origin" });
      return response.ok ? await response.text() : "";
    } catch (_) { return ""; }
  }
  const parseJson = text => { try { const data = text.trim() ? JSON.parse(text) : []; return Array.isArray(data) ? data : []; } catch (_) { return []; } };

  function finishIndex(raw) {
    const seen = new Set();
    // A page section that is only a product or article card repeats a real result.
    const contentTitles = new Set(raw.filter(item => item.type !== "pages").map(item => normalize(item.title)));
    items = raw.filter(item => {
      const key = `${item.url}|${item.title}`.toLowerCase();
      if (seen.has(key) || (item.section && contentTitles.has(normalize(item.title)))) return false;
      seen.add(key);
      return true;
    }).map(prepare);

    const vocab = new Set();
    for (const item of items) for (const field of item.index) if (field.weight >= W.keys) field.words.forEach(word => word.length > 2 && vocab.add(word));
    vocabulary = [...vocab];
    ready = true;
  }

  function loadIndex() {
    if (loadPromise) return loadPromise;
    try {
      const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
      if (Array.isArray(cached) && cached.length) {
        finishIndex(cached);
        loadPromise = Promise.resolve();
        return loadPromise;
      }
    } catch (_) { /* rebuild */ }

    setLoading(true);
    loadPromise = (async () => {
      const raw = [];
      const [pages, indexes, brands] = await Promise.all([
        Promise.all(STATIC_PAGES.map(async url => [url, await fetchText(url)])),
        Promise.all(CONTENT_INDEXES.map(async ([url, type]) => [type, parseJson(await fetchText(url))])),
        fetchText("/content/brands.json").then(parseJson)
      ]);
      // Content first, so a product beats a page that merely mentions it.
      for (const [type, list] of indexes) list.forEach(item => addContentItem(item, type, raw));
      addBrandsAndCategories(brands, raw);
      for (const [url, html] of pages) if (html) addStaticPage(url, html, raw);
      finishIndex(raw);
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(raw)); } catch (_) { /* storage full or blocked */ }
    })().finally(() => setLoading(false));
    return loadPromise;
  }

  /* ------------------------------------------------------------ ranking */

  // How well one query word matches one field (0 = not at all).
  function matchField(field, token, terms, fuzzy) {
    if (field.text.includes(` ${token} `)) { terms.add(token); return 1; }
    let best = 0;
    if (token.length >= 2) {
      for (const word of field.words) {
        if (word.startsWith(token)) { terms.add(word); best = Math.max(best, 0.8); }
      }
      if (best) return best;
    }
    if (token.length >= 3 && field.text.includes(token)) {
      const word = field.words.find(w => w.includes(token));
      if (word) terms.add(word);
      return 0.55;
    }
    const allowance = fuzzy ? typoAllowance(token) : 0;
    if (allowance) {
      for (const word of field.words) {
        if (word.length >= 3 && editDistance(token, word.slice(0, Math.max(token.length, Math.min(word.length, token.length + allowance))), allowance) <= allowance) {
          terms.add(word);
          return 0.45;
        }
      }
    }
    return 0;
  }

  // Synonyms count a little less than the word typed, and never fuzzily.
  function scoreToken(item, token, terms) {
    let best = 0;
    const synonymTerms = new Set();
    const variants = [[token, 1], ...synonymsOf(token).map(word => [word, 0.85])];
    for (const field of item.index) {
      for (const [variant, factor] of variants) {
        const quality = matchField(field, variant, factor === 1 ? terms : synonymTerms, factor === 1) * factor;
        if (quality) best = Math.max(best, quality * field.weight + (field.weight >= W.keys ? 1 : 0));
      }
    }
    if (!terms.size) synonymTerms.forEach(term => terms.add(term));
    return best;
  }

  function rank(query) {
    const tokens = [...new Set(tokenize(query))];
    if (!tokens.length) return [];
    const scored = (mode) => items.map(item => {
      const terms = new Set();
      let score = 0;
      let matched = 0;
      for (const token of tokens) {
        const s = scoreToken(item, token, terms);
        if (s) { score += s; matched++; } else if (mode === "and") return null;
      }
      if (!matched) return null;
      const titleNorm = normalize(item.title);
      const q = normalize(query.trim());
      if (titleNorm === q) score += 30;
      else if (titleNorm.startsWith(q)) score += 14;
      if (item.type === "products") score *= item.available === false ? 1 : 1.25;
      if (item.type === "brands" || item.type === "categories") score *= 1.15;
      if (item.section) score *= 0.8;
      if (mode === "or") score *= matched / tokens.length;
      return { item, score, terms: [...terms, ...tokens] };
    }).filter(Boolean).sort((a, b) => b.score - a.score || (b.item.date || "").localeCompare(a.item.date || ""));

    const and = scored("and");
    return and.length ? and : scored("or");
  }

  // "Did you mean": only offered when every word has a close known word
  // and the corrected search really finds something.
  function suggestion(query) {
    const tokens = tokenize(query);
    let changed = false;
    const fixed = [];
    for (const token of tokens) {
      if (vocabulary.includes(token)) { fixed.push(token); continue; }
      let best = null;
      let bestDistance = token.length >= 6 ? 3 : 2;
      for (const word of vocabulary) {
        const d = editDistance(token, word, bestDistance - 1);
        if (d < bestDistance) { best = word; bestDistance = d; }
      }
      if (!best) return "";
      changed = true;
      fixed.push(best);
    }
    const corrected = fixed.join(" ");
    return changed && rank(corrected).length ? corrected : "";
  }

  /* ------------------------------------------------------------ highlight */

  function highlighter(terms) {
    const unique = [...new Set(terms.filter(term => term.length >= 2))].sort((a, b) => b.length - a.length);
    if (!unique.length) return text => escapeHtml(text);
    // The mark runs on to the end of the word: "pipe" marks all of "Pipes".
    const pattern = new RegExp(`((?:${unique.map(escapeRegExp).join("|")})[\\p{L}\\p{N}\\p{M}]*)`, "giu");
    return text => String(text).split(pattern).map((part, i) => (i % 2 ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part))).join("");
  }

  function snippet(text, terms, length = 150) {
    const value = String(text || "");
    if (value.length <= length) return value;
    const lower = value.toLowerCase();
    let pos = -1;
    for (const term of terms) {
      const at = lower.indexOf(term.toLowerCase());
      if (at >= 0 && (pos < 0 || at < pos)) pos = at;
    }
    if (pos < 60) return value.slice(0, length).replace(/\s+\S*$/, "") + "…";
    const start = value.lastIndexOf(" ", pos - 40) + 1;
    return "…" + value.slice(start, start + length).replace(/\s+\S*$/, "") + "…";
  }

  /* ------------------------------------------------------------ markup */

  const root = document.createElement("div");
  root.id = "kisanSearchRoot";
  root.innerHTML = `
    <button class="ks-trigger" type="button" aria-haspopup="dialog" aria-controls="ksSearchOverlay">
      ${icon("search")}<span class="ks-trigger-label"></span><kbd class="ks-trigger-kbd" aria-hidden="true">${isMac ? "⌘K" : "Ctrl K"}</kbd>
    </button>
    <div class="ks-overlay" id="ksSearchOverlay" hidden>
      <div class="ks-scrim" data-ks-close></div>
      <div class="ks-panel" role="dialog" aria-modal="true" aria-labelledby="ksDialogTitle">
        <h2 class="ks-sr-only" id="ksDialogTitle"></h2>
        <form class="ks-bar" role="search" novalidate>
          ${icon("search")}
          <label class="ks-sr-only" for="ksInput"></label>
          <input id="ksInput" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"
            role="combobox" aria-expanded="false" aria-controls="ksResults" aria-autocomplete="list">
          <button class="ks-clear" type="button" hidden>${icon("close")}</button>
          <kbd class="ks-esc" aria-hidden="true">esc</kbd>
          <button class="ks-cancel" type="button" data-ks-close></button>
          <span class="ks-progress" aria-hidden="true"></span>
        </form>
        <div class="ks-filters" hidden></div>
        <div class="ks-body" id="ksResults"></div>
        <div class="ks-foot" aria-hidden="true">
          <span class="ks-keys"><kbd>↑</kbd><kbd>↓</kbd> <span data-k="navigate"></span><kbd>↵</kbd> <span data-k="select"></span><kbd>esc</kbd> <span data-k="close"></span></span>
          <span class="ks-foot-count"></span>
        </div>
        <p class="ks-sr-only" aria-live="polite" id="ksLive"></p>
      </div>
    </div>`;
  document.body.appendChild(root);

  const trigger = root.querySelector(".ks-trigger");
  (document.querySelector(".site-header .header-actions") || root).prepend(trigger);

  const overlay = document.getElementById("ksSearchOverlay");
  const panel = overlay.querySelector(".ks-panel");
  const form = overlay.querySelector(".ks-bar");
  const input = document.getElementById("ksInput");
  const clearButton = overlay.querySelector(".ks-clear");
  const filtersEl = overlay.querySelector(".ks-filters");
  const body = document.getElementById("ksResults");
  const footCount = overlay.querySelector(".ks-foot-count");
  const live = document.getElementById("ksLive");

  let filter = "all";
  let options = [];
  let active = -1;
  let lastFocus = null;
  let lastResults = [];
  let pushedState = false;

  function setLoading(on) {
    overlay.classList.toggle("is-loading", on);
  }

  function updateLanguageText() {
    const w = t();
    trigger.querySelector(".ks-trigger-label").textContent = w.trigger;
    trigger.setAttribute("aria-label", `${w.open} (${isMac ? "⌘K" : "Ctrl+K"})`);
    trigger.title = `${w.open} (${isMac ? "⌘K" : "Ctrl K"})`;
    document.getElementById("ksDialogTitle").textContent = w.dialog;
    overlay.querySelector('label[for="ksInput"]').textContent = w.dialog;
    input.placeholder = w.placeholder;
    clearButton.setAttribute("aria-label", w.clear);
    overlay.querySelector(".ks-cancel").textContent = w.cancel;
    overlay.querySelectorAll("[data-k]").forEach(el => { el.textContent = w[el.dataset.k]; });
    if (isOpen()) render();
  }

  /* recent searches */
  const getRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").filter(v => typeof v === "string").slice(0, RECENT_MAX); } catch (_) { return []; } };
  const setRecent = list => { try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch (_) { /* blocked */ } };
  function remember(query) {
    const q = query.trim().replace(/\s+/g, " ").slice(0, 80);
    if (q.length < 2) return;
    setRecent([q, ...getRecent().filter(v => v.toLowerCase() !== q.toLowerCase())]);
  }

  let optionId = 0;
  const optAttrs = extra => `id="ks-opt-${++optionId}" class="ks-opt ${extra}" role="option" aria-selected="false" tabindex="-1"`;

  function thumb(item) {
    if (item.image) {
      const srcset = item.srcset ? ` srcset="${escapeHtml(item.srcset)}" sizes="56px"` : "";
      return `<span class="ks-thumb ks-thumb-photo"><img src="${escapeHtml(item.image)}"${srcset} alt="" loading="lazy" decoding="async"></span>`;
    }
    if (item.logo) return `<span class="ks-thumb ks-thumb-logo"><img src="${escapeHtml(item.logo)}" alt="" loading="lazy" decoding="async"></span>`;
    return `<span class="ks-thumb ks-thumb-icon">${icon(ICONS[item.type] || "search")}</span>`;
  }

  function resultRow({ item, terms }, mark, top = false) {
    const w = t();
    const hindi = lang() === "hi";
    const title = (hindi && item.titleHi) || item.title;
    const desc = (hindi && item.descHi) || item.desc;
    const meta = [];
    meta.push(`<span class="ks-type ks-type-${item.type}">${escapeHtml(w.types[item.type] || w.types.pages)}</span>`);
    const extra = (hindi && item.metaHi) || item.meta;
    if (extra) meta.push(`<span>${escapeHtml(extra)}</span>`);
    if (item.type === "categories" && item.count) meta.push(`<span>${item.count} ${hindi ? "उत्पाद" : item.count === 1 ? "product" : "products"}</span>`);
    if (item.date && ["blog", "astawan", "updates", "media"].includes(item.type)) meta.push(`<span>${escapeHtml(formatDate(item.date))}</span>`);
    if (item.available === true) meta.push(`<span class="ks-avail">${escapeHtml(w.available)}</span>`);

    return `<a ${optAttrs(top ? "ks-result ks-result-top" : "ks-result")} href="${escapeHtml(item.url)}">
      ${thumb(item)}
      <span class="ks-result-copy">
        ${top ? `<span class="ks-top-label">${escapeHtml(w.top)}</span>` : ""}
        <span class="ks-result-title">${mark(title)}</span>
        <span class="ks-result-meta">${meta.join('<span class="ks-dot" aria-hidden="true">·</span>')}</span>
        ${desc ? `<span class="ks-result-desc">${mark(snippet(desc, terms, top ? 190 : 130))}</span>` : ""}
      </span>
      <span class="ks-result-go" aria-hidden="true">${icon(top ? "arrow-right" : "chevron-right")}</span>
    </a>`;
  }

  function renderEmpty() {
    const w = t();
    const recent = getRecent();
    const categories = ready ? items.filter(item => item.type === "categories" || item.type === "brands") : [];
    const parts = [];
    if (recent.length) {
      parts.push(`<section class="ks-section"><div class="ks-section-head"><h3>${escapeHtml(w.recent)}</h3><button type="button" class="ks-link-button" data-ks-clear-recent>${escapeHtml(w.clearRecent)}</button></div>
        <ul class="ks-recent">${recent.map(q => `<li><button type="button" class="ks-opt ks-recent-item" data-ks-query="${escapeHtml(q)}">${icon("clock")}<span>${escapeHtml(q)}</span></button><button type="button" class="ks-recent-remove" data-ks-remove="${escapeHtml(q)}" aria-label="${escapeHtml(`${w.removeRecent}: ${q}`)}">${icon("close")}</button></li>`).join("")}</ul></section>`);
    }
    if (categories.length) {
      const hindi = lang() === "hi";
      parts.push(`<section class="ks-section"><div class="ks-section-head"><h3>${escapeHtml(w.browse)}</h3></div>
        <div class="ks-chips">${categories.map(item => `<a class="ks-opt ks-chip" href="${escapeHtml(item.url)}">${item.type === "brands" ? "" : icon("tag")}${escapeHtml((hindi && item.titleHi) || item.title)}</a>`).join("")}</div></section>`);
    }
    const wa = whatsappBase();
    parts.push(`<section class="ks-section"><div class="ks-section-head"><h3>${escapeHtml(w.quick)}</h3></div>
      <div class="ks-quick">${w.quickLinks.map(([href, label, ic]) => `<a class="ks-opt ks-quick-link" href="${href}"><span class="ks-quick-icon">${icon(ic)}</span><span>${escapeHtml(label)}</span>${icon("chevron-right")}</a>`).join("")}
      ${wa ? `<a class="ks-opt ks-quick-link ks-quick-wa" href="${wa}" target="_blank" rel="noopener noreferrer"><span class="ks-quick-icon">${icon("whatsapp")}</span><span>WhatsApp</span>${icon("arrow-up-right")}</a>` : ""}</div></section>`);
    body.removeAttribute("role");
    body.removeAttribute("aria-label");
    body.innerHTML = parts.join("");
    filtersEl.hidden = true;
    footCount.textContent = "";
    input.setAttribute("aria-expanded", "false");
    live.textContent = "";
  }

  function renderNoResults(query) {
    const w = t();
    const fix = suggestion(query);
    const wa = whatsappBase();
    body.removeAttribute("role");
    body.removeAttribute("aria-label");
    body.innerHTML = `<div class="ks-empty">
      <span class="ks-empty-icon" aria-hidden="true">${icon("search")}</span>
      <p class="ks-empty-title">${escapeHtml(w.none(query))}</p>
      ${fix ? `<p class="ks-empty-fix">${escapeHtml(w.didYouMean)} <button type="button" class="ks-opt ks-link-button" data-ks-query="${escapeHtml(fix)}">${escapeHtml(fix)}</button>?</p>` : ""}
      <p class="ks-empty-help">${escapeHtml(w.noneHelp)}</p>
      ${wa ? `<a class="ks-opt ks-ask" href="${wa}?text=${encodeURIComponent(w.askMsg(query))}" target="_blank" rel="noopener noreferrer">${icon("whatsapp")}<span>${escapeHtml(w.ask(query))}</span></a>` : ""}
    </div>`;
    filtersEl.hidden = true;
    footCount.textContent = w.count(0);
    input.setAttribute("aria-expanded", "false");
    live.textContent = w.none(query);
  }

  function renderFilters(counts) {
    const w = t();
    filtersEl.hidden = false;
    filtersEl.innerHTML = FILTERS
      .filter(key => key === "all" || counts[key])
      .map(key => `<button type="button" class="ks-filter" data-ks-filter="${key}" aria-pressed="${filter === key}">${escapeHtml(w.filters[key])}<span class="ks-filter-count">${counts[key]}</span></button>`)
      .join("");
  }

  function renderResults(query, results) {
    const w = t();
    const counts = { all: results.length };
    for (const g of GROUP_ORDER) counts[g] = 0;
    for (const r of results) counts[GROUP_OF[r.item.type]]++;
    if (filter !== "all" && !counts[filter]) filter = "all";
    renderFilters(counts);

    const list = filter === "all" ? results : results.filter(r => GROUP_OF[r.item.type] === filter);
    const html = [];
    const allTerms = list.slice(0, 1).flatMap(r => r.terms);
    let rest = list;

    // A clear winner gets the big "top hit" card.
    if (filter === "all" && list.length && (list.length === 1 || list[0].score >= list[1].score * 1.35)) {
      html.push(`<div class="ks-group" role="group" aria-label="${escapeHtml(w.top)}">${resultRow(list[0], highlighter(allTerms), true)}</div>`);
      rest = list.slice(1);
    }

    const limit = filter === "all" ? 4 : 40;
    for (const group of GROUP_ORDER) {
      const inGroup = rest.filter(r => GROUP_OF[r.item.type] === group);
      if (!inGroup.length) continue;
      const headId = `ks-g-${group}`;
      const rows = inGroup.slice(0, limit).map(r => resultRow(r, highlighter(r.terms)));
      if (filter === "all" && inGroup.length > limit) {
        rows.push(`<button type="button" ${optAttrs("ks-more")} data-ks-filter="${group}">${escapeHtml(w.showAll(counts[group]))}${icon("chevron-right")}</button>`);
      }
      if (group === "products") {
        // Only offer the catalogue link when its own (plain word) filter will find them too.
        const words = tokenize(query);
        const productCount = results.filter(r => r.item.type === "products" && words.every(word => r.item.index.some(f => f.text.includes(word)))).length;
        if (productCount) {
          rows.push(`<a ${optAttrs("ks-more ks-catalogue")} href="/products.html?q=${encodeURIComponent(query.trim())}">${icon("package")}<span>${escapeHtml(w.seeProducts(productCount, query.trim()))}</span>${icon("arrow-right")}</a>`);
        }
      }
      html.push(`<div class="ks-group" role="group" aria-labelledby="${headId}"><div class="ks-group-head" id="${headId}" role="presentation">${escapeHtml(w.groups[group])}<span>${inGroup.length}</span></div>${rows.join("")}</div>`);
    }

    body.setAttribute("role", "listbox");
    body.setAttribute("aria-label", w.results);
    body.innerHTML = html.join("");
    footCount.textContent = w.count(list.length);
    input.setAttribute("aria-expanded", "true");
    live.textContent = w.count(list.length);
  }

  function collectOptions() {
    options = [...body.querySelectorAll(".ks-opt")];
    setActive(body.getAttribute("role") === "listbox" && options.length ? 0 : -1, false);
  }

  function setActive(index, scroll = true) {
    options.forEach(el => { el.classList.remove("is-active"); if (el.getAttribute("role") === "option") el.setAttribute("aria-selected", "false"); });
    active = index;
    const el = options[index];
    if (!el) { input.removeAttribute("aria-activedescendant"); return; }
    el.classList.add("is-active");
    if (el.getAttribute("role") === "option") {
      el.setAttribute("aria-selected", "true");
      input.setAttribute("aria-activedescendant", el.id);
    } else {
      input.removeAttribute("aria-activedescendant");
    }
    if (scroll) el.scrollIntoView({ block: "nearest" });
  }

  function render() {
    const query = input.value;
    clearButton.hidden = !query;
    optionId = 0;
    if (!query.trim()) {
      renderEmpty();
    } else if (!ready) {
      body.removeAttribute("role");
      body.innerHTML = `<div class="ks-skeleton" aria-hidden="true">${"<span></span>".repeat(4)}</div><p class="ks-sr-only">${escapeHtml(t().loading)}</p>`;
      filtersEl.hidden = true;
    } else {
      lastResults = rank(query);
      if (lastResults.length) renderResults(query, lastResults);
      else renderNoResults(query.trim());
    }
    collectOptions();
  }

  /* ------------------------------------------------------------ open / close */

  const isOpen = () => !overlay.hidden;
  const narrow = () => window.matchMedia("(max-width: 800px)").matches;

  function open(initial = "") {
    if (isOpen()) { input.focus(); input.select(); return; }
    lastFocus = document.activeElement;
    overlay.hidden = false;
    document.documentElement.classList.add("ks-search-open");
    if (initial) input.value = initial;
    input.focus();               // synchronous, so phones show the keyboard
    input.select();
    requestAnimationFrame(() => overlay.classList.add("is-open"));
    if (narrow()) {
      try { history.pushState({ ksSearch: true }, ""); pushedState = true; } catch (_) { pushedState = false; }
    }
    render();
    loadIndex().then(() => { if (isOpen()) render(); });
  }

  function close({ fromHistory = false, restoreFocus = true } = {}) {
    if (!isOpen()) return;
    overlay.classList.remove("is-open");
    overlay.hidden = true;
    document.documentElement.classList.remove("ks-search-open");
    if (pushedState && !fromHistory) { pushedState = false; history.back(); }
    pushedState = false;
    if (restoreFocus) lastFocus?.focus?.({ preventScroll: true });
  }

  function go(el, newTab = false) {
    if (!el) return;
    if (el.dataset.ksQuery != null) {
      input.value = el.dataset.ksQuery;
      render();
      input.focus();
      return;
    }
    if (el.dataset.ksFilter) {
      filter = el.dataset.ksFilter;
      render();
      input.focus();
      return;
    }
    const href = el.getAttribute("href");
    if (!href) return;
    if (input.value.trim()) remember(input.value);
    if (newTab || el.target === "_blank") { window.open(href, "_blank", "noopener"); return; }
    const target = new URL(href, location.href);
    // Same-page section: close and scroll there.
    if (target.pathname === location.pathname && target.search === location.search && target.hash) {
      // Reuse the history entry the open sheet added, like following an anchor.
      if (pushedState) { pushedState = false; history.replaceState(null, "", target.hash); }
      else history.pushState(null, "", target.hash);
      close({ restoreFocus: false });
      document.getElementById(decodeURIComponent(target.hash.slice(1)))?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (pushedState) { pushedState = false; history.replaceState(null, ""); }
    location.href = href;
  }

  /* ------------------------------------------------------------ events */

  let renderTimer = 0;
  input.addEventListener("input", () => {
    filter = "all";
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, ready ? 60 : 0);
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    go(options[active] || options[0]);
  });

  input.addEventListener("keydown", event => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!options.length) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(active < 0 ? (step > 0 ? 0 : options.length - 1) : (active + step + options.length) % options.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(options[active] || options[0], event.metaKey || event.ctrlKey);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (input.value) { input.value = ""; filter = "all"; render(); } else close();
    }
  });

  clearButton.addEventListener("click", () => { input.value = ""; filter = "all"; render(); input.focus(); });

  overlay.addEventListener("click", event => {
    const target = event.target;
    if (target.closest("[data-ks-close]")) { close(); return; }
    const remove = target.closest("[data-ks-remove]");
    if (remove) { setRecent(getRecent().filter(q => q !== remove.dataset.ksRemove)); render(); input.focus(); return; }
    if (target.closest("[data-ks-clear-recent]")) { setRecent([]); render(); input.focus(); return; }
    const filterButton = target.closest(".ks-filter");
    if (filterButton) { filter = filterButton.dataset.ksFilter; render(); input.focus(); return; }
    const option = target.closest(".ks-opt");
    if (option && !event.defaultPrevented && event.button === 0) {
      if (event.metaKey || event.ctrlKey || event.shiftKey) { if (input.value.trim()) remember(input.value); return; }
      event.preventDefault();
      go(option);
    }
  });

  body.addEventListener("pointermove", event => {
    const option = event.target.closest(".ks-opt");
    const index = options.indexOf(option);
    if (index >= 0 && index !== active) setActive(index, false);
  });

  // Broken thumbnails fall back to the type icon.
  body.addEventListener("error", event => {
    const img = event.target;
    if (img.tagName !== "IMG") return;
    const holder = img.closest(".ks-thumb");
    if (holder) { holder.className = "ks-thumb ks-thumb-icon"; holder.innerHTML = icon("image"); }
  }, true);

  trigger.addEventListener("click", () => open());
  ["pointerenter", "focus", "touchstart"].forEach(type => trigger.addEventListener(type, () => loadIndex(), { once: true, passive: true }));

  document.addEventListener("keydown", event => {
    const typing = event.target.closest?.("input, textarea, select, [contenteditable='true']");
    if ((event.key === "k" || event.key === "K") && (event.metaKey || event.ctrlKey) && !event.altKey) {
      event.preventDefault();
      isOpen() ? close() : open();
    } else if (event.key === "/" && !typing && !isOpen() && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      open();
    } else if (event.key === "Escape" && isOpen()) {
      close();
    } else if (event.key === "Tab" && isOpen()) {
      const focusable = [...panel.querySelectorAll("input, button:not([hidden]), a[href]")].filter(el => el.getClientRects().length);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  window.addEventListener("popstate", () => { if (isOpen() && pushedState) { pushedState = false; close({ fromHistory: true }); } });
  window.addEventListener("pageshow", event => { if (event.persisted && isOpen()) close({ fromHistory: true, restoreFocus: false }); });

  document.addEventListener("kisan:language-change", updateLanguageText);
  updateLanguageText();

  // For other scripts: window.kisanSearch.open("query").
  window.kisanSearch = { open };
})();

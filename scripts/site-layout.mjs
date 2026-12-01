// Shared site header and footer.
//
// This module is the single source of truth for the navigation and footer.
// - scripts/sync-layout.mjs writes it into every hand-written HTML page.
// - scripts/build-product-pages.mjs and scripts/build-astawan-pages.mjs use it
//   for generated pages.
//
// After editing this file run:  node scripts/sync-layout.mjs
// All links are root-relative so the markup works at any URL depth.

const PHONE_DISPLAY = "+91 96675 40112";
const PHONE_LINK = "tel:+919667540112";
const WHATSAPP_URL = "https://wa.me/919667540112";

// Primary links shown directly in the header bar.
const PRIMARY_LINKS = [
  { key: "home", href: "/", en: "Home", hi: "होम" },
  { key: "products", href: "/products.html", en: "Products", hi: "उत्पाद" },
  { key: "trade-partners", href: "/trade-partners.html", en: "Trade Partners", hi: "ट्रेड पार्टनर्स" }
];

// Secondary links grouped under the "Explore" dropdown / drawer section.
const EXPLORE_LINKS = [
  {
    key: "blog", href: "/blog.html", en: "Buying Guides", hi: "खरीदारी गाइड",
    descEn: "Tips for choosing pipes, fittings and hardware",
    descHi: "पाइप, फिटिंग और हार्डवेयर चुनने की जानकारी"
  },
  {
    key: "updates", href: "/updates.html", en: "Store Updates", hi: "दुकान के अपडेट",
    descEn: "Opening hours and announcements",
    descHi: "दुकान का समय और घोषणाएँ"
  },
  {
    key: "media", href: "/media.html", en: "Gallery", hi: "गैलरी",
    descEn: "Photos and videos from the store",
    descHi: "दुकान की तस्वीरें और वीडियो"
  },
  {
    key: "astawan", href: "/astawan/", en: "Astawan", hi: "अस्तावन",
    descEn: "Village news and local information",
    descHi: "गाँव की खबरें और स्थानीय जानकारी"
  }
];

const TRAILING_LINKS = [
  { key: "reviews", href: "/reviews.html", en: "Reviews", hi: "समीक्षाएँ" }
];

const CONTACT_LINK = { key: "contact", href: "/contact.html", en: "Contact", hi: "संपर्क" };

const BRAND = `<a class="brand" href="/" aria-label="The Kisan Store – home">
        <span class="brand-mark" aria-hidden="true">KH</span>
        <span class="brand-name">THE KISAN STORE<sup class="brand-trademark">™</sup>
          <span class="brand-tagline">HARDWARE | SANITARY | PIPES</span>
        </span>
      </a>`;

function current(link, active) {
  return link.key === active ? ' aria-current="page"' : "";
}

function navLink(link, active, extraClass = "") {
  return `<li class="nav-item${extraClass}"><a class="nav-link" href="${link.href}"${current(link, active)} data-en="${link.en}" data-hi="${link.hi}">${link.en}</a></li>`;
}

/**
 * Render the site header.
 * @param {string} active key of the current section ("home", "products", ...);
 *                        pass "" when no navigation item should be marked.
 */
export function renderHeader(active = "") {
  const exploreActive = EXPLORE_LINKS.some(link => link.key === active);

  const explore = EXPLORE_LINKS.map(link => `
              <li><a class="nav-sublink" href="${link.href}"${current(link, active)}>
                <span class="nav-sublink-title" data-en="${link.en}" data-hi="${link.hi}">${link.en}</span>
                <span class="nav-sublink-desc" data-en="${link.descEn}" data-hi="${link.descHi}">${link.descEn}</span>
              </a></li>`).join("");

  return `<header class="site-header">
    <div class="container header-inner">
      ${BRAND}
      <nav class="site-nav" id="site-nav" aria-label="Main navigation">
        <ul class="nav-list">
          ${PRIMARY_LINKS.map(link => navLink(link, active)).join("\n          ")}
          <li class="nav-item has-submenu">
            <button class="nav-link nav-submenu-toggle${exploreActive ? " is-current" : ""}" type="button" aria-expanded="false" aria-controls="nav-explore-menu">
              <span data-en="Explore" data-hi="और देखें">Explore</span>
              <svg class="nav-chevron" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <ul class="nav-submenu" id="nav-explore-menu">${explore}
            </ul>
          </li>
          ${TRAILING_LINKS.map(link => navLink(link, active)).join("\n          ")}
          ${navLink(CONTACT_LINK, active, " nav-item-contact")}
        </ul>
        <div class="nav-drawer-footer">
          <p class="nav-drawer-heading" data-en="Talk to the store" data-hi="दुकान से बात करें">Talk to the store</p>
          <div class="nav-drawer-actions">
            <a class="button button-primary" href="${PHONE_LINK}"><span data-en="Call" data-hi="कॉल करें">Call</span>&nbsp;${PHONE_DISPLAY}</a>
            <a class="button button-light" href="${WHATSAPP_URL}" target="_blank" rel="noopener noreferrer" data-en="WhatsApp the shop ↗" data-hi="व्हाट्सऐप करें ↗">WhatsApp the shop ↗</a>
          </div>
          <p class="nav-drawer-note" data-en="Open daily · 7 AM–7 PM" data-hi="हर दिन खुला · सुबह 7 से शाम 7 बजे">Open daily · 7 AM–7 PM</p>
        </div>
      </nav>
      <div class="header-actions">
        <button class="language-toggle" id="langBtn" type="button" lang="hi" aria-label="Switch website to Hindi">हिन्दी</button>
        <a class="button button-primary header-cta" href="${CONTACT_LINK.href}"${current(CONTACT_LINK, active)} data-en="Contact us" data-hi="संपर्क करें">Contact us</a>
        <button class="menu-toggle" id="menuBtn" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Open menu">
          <span class="menu-toggle-bars" aria-hidden="true"><span></span><span></span><span></span></span>
        </button>
      </div>
    </div>
  </header>`;
}

const SOCIAL = `<div class="footer-social">
          <a href="https://www.instagram.com/thekisanstore.in/" class="social-icon instagram" target="_blank" rel="noopener noreferrer" aria-label="Instagram">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor"/></svg>
          </a>
          <a href="https://www.youtube.com/@thekisanstore" class="social-icon youtube" target="_blank" rel="noopener noreferrer" aria-label="YouTube">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.2 3.6-6.2 3.6Z" fill="currentColor"/></svg>
          </a>
          <a href="mailto:thekisanstore.in@gmail.com" class="social-icon email" aria-label="Email">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="2.5" y="4.5" width="19" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="m3.5 6 8.5 7 8.5-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </a>
        </div>`;

function footerLink(link) {
  return `<li><a href="${link.href}" data-en="${link.en}" data-hi="${link.hi}">${link.en}</a></li>`;
}

/** Render the site footer (identical on every page). */
export function renderFooter() {
  const shop = [...PRIMARY_LINKS, ...TRAILING_LINKS, CONTACT_LINK].map(footerLink).join("\n              ");
  const explore = EXPLORE_LINKS.map(footerLink).join("\n              ");

  return `<footer class="site-footer">
    <div class="container footer-grid">
      <div class="footer-brand">
        ${BRAND.replace(/\n {6}/g, "\n        ")}
        <p data-en="Hardware, sanitaryware, plumbing materials and pipes in Astawan, Kumher, Bharatpur, Rajasthan 321201." data-hi="अस्तावन, कुम्हेर, भरतपुर, राजस्थान 321201 में हार्डवेयर, सैनिटरी, प्लंबिंग का सामान और पाइप।">Hardware, sanitaryware, plumbing materials and pipes in Astawan, Kumher, Bharatpur, Rajasthan 321201.</p>
        ${SOCIAL}
      </div>
      <nav class="footer-nav" aria-label="Footer">
        <div>
          <p class="footer-heading" data-en="Store" data-hi="दुकान">Store</p>
          <ul>
              ${shop}
          </ul>
        </div>
        <div>
          <p class="footer-heading" data-en="Explore" data-hi="और देखें">Explore</p>
          <ul>
              ${explore}
          </ul>
        </div>
      </nav>
      <div class="footer-contact">
        <p class="footer-heading" data-en="Visit the store" data-hi="दुकान पर आएँ">Visit the store</p>
        <address>RJ SH 44, Kumher–Nadbai Road,<br>Astawan, Kumher, Bharatpur,<br>Rajasthan 321201</address>
        <p data-en="Open daily · 7 AM–7 PM" data-hi="हर दिन खुला · सुबह 7 से शाम 7 बजे">Open daily · 7 AM–7 PM</p>
        <p><a href="${PHONE_LINK}">${PHONE_DISPLAY}</a></p>
      </div>
    </div>
    <div class="container footer-bottom">
      <span>© <span id="year">${new Date().getFullYear()}</span> The Kisan Store · Kisan Hardware &amp; Sanitary Store</span>
      <a href="/privacy.html" data-en="Privacy notice" data-hi="गोपनीयता सूचना">Privacy notice</a>
    </div>
  </footer>`;
}

/**
 * Replace the <header class="site-header"> and <footer class="site-footer">
 * blocks of an HTML document with the shared markup.
 */
export function applyLayout(html, active) {
  const headerPattern = /<header class="site-header">[\s\S]*?<\/header>/i;
  const footerPattern = /<footer class="site-footer">[\s\S]*?<\/footer>/i;

  if (!headerPattern.test(html) || !footerPattern.test(html)) {
    throw new Error("Page is missing <header class=\"site-header\"> or <footer class=\"site-footer\">.");
  }

  return html
    .replace(headerPattern, () => renderHeader(active))
    .replace(footerPattern, () => renderFooter());
}

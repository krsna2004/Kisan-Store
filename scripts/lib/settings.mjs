// Business and SEO settings: the single source of truth for the store's
// name, contact details, address, opening hours and social links.
//
//   content/settings/business.json  - edited in Pages CMS ("Business Information")
//   content/settings/seo.json       - edited in Pages CMS ("SEO Defaults")
//
// Everything that shows these details (header, footer, contact blocks,
// structured data, generated pages, front-end scripts) is rendered from the
// functions below, so one edit in the CMS updates every page on the next build.
import { readJsonFile } from "./content.mjs";

export const BUSINESS_FILE = "content/settings/business.json";
export const SEO_FILE = "content/settings/seo.json";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Problems that would publish wrong contact details. Returned as plain-language messages. */
export function settingsProblems(business, seo) {
  const problems = [];
  const need = (value, label) => { if (!String(value ?? "").trim()) problems.push(`Business Information: ${label} is empty.`); };
  need(business?.name, "Business name");
  need(business?.phone, "Phone number");
  need(business?.address?.street, "Street");
  need(business?.address?.postal_code, "PIN code");
  if (business?.phone && !/^\+91\d{10}$/.test(String(business.phone).trim())) {
    problems.push(`Business Information: Phone number "${business.phone}" must look like +919667540112 (+91 and 10 digits, no spaces).`);
  }
  if (business?.whatsapp && !/^91\d{10}$/.test(String(business.whatsapp).trim())) {
    problems.push(`Business Information: WhatsApp number "${business.whatsapp}" must look like 919667540112 (91 and 10 digits, no + or spaces).`);
  }
  if (business?.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(business.email).trim())) {
    problems.push(`Business Information: Email "${business.email}" is not a valid email address.`);
  }
  if (business?.address?.postal_code && !/^\d{6}$/.test(String(business.address.postal_code).trim())) {
    problems.push(`Business Information: PIN code "${business.address.postal_code}" must be 6 digits.`);
  }
  const hours = business?.opening_hours || {};
  for (const key of ["opens", "closes"]) {
    if (hours[key] && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hours[key])) problems.push(`Business Information: Opening hours "${key}" time "${hours[key]}" must be in 24-hour form, e.g. 07:00 or 19:00.`);
  }
  for (const day of hours.days || []) if (!DAYS.includes(day)) problems.push(`Business Information: "${day}" is not a weekday name.`);
  for (const [key, label] of [["map_url", "Google Maps link"], ["social.instagram", "Instagram link"], ["social.youtube", "YouTube link"], ["social.chatgpt", "ChatGPT assistant link"]]) {
    const value = key.split(".").reduce((o, k) => o?.[k], business);
    if (value && !/^https:\/\//.test(value)) problems.push(`Business Information: ${label} must start with https://`);
  }
  const lat = String(business?.latitude ?? "").trim(), lng = String(business?.longitude ?? "").trim();
  if ((lat || lng) && !(Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && lat && lng)) {
    problems.push("Business Information: Latitude and longitude must both be numbers, or both be empty.");
  }
  if (!/^https:\/\/[^/]+$/.test(String(seo?.site_url || ""))) problems.push("SEO Defaults: Website address must look like https://thekisanstore.in (no slash at the end).");
  return problems;
}

/** Load both settings files and add the derived display formats. Throws on invalid settings. */
export function loadSettings({ businessFile = BUSINESS_FILE, seoFile = SEO_FILE } = {}) {
  const business = readJsonFile(businessFile);
  const seo = readJsonFile(seoFile);
  const problems = settingsProblems(business, seo);
  if (problems.length) throw new Error("Settings cannot be used:\n  " + problems.join("\n  "));
  return deriveSettings(business, seo);
}

const trim = value => String(value ?? "").trim();

export function deriveSettings(business, seo) {
  const a = business.address || {};
  const h = business.opening_hours || {};
  const phone = trim(business.phone);                     // +919667540112
  const national = phone.replace(/^\+91/, "");             // 9667540112
  const whatsapp = trim(business.whatsapp) || phone.replace(/^\+/, "");
  const siteUrl = trim(seo.site_url).replace(/\/+$/, "");
  const pin = trim(a.postal_code);

  const en = {
    street: trim(a.street), locality: trim(a.locality), subdistrict: trim(a.subdistrict),
    district: trim(a.district), state: trim(a.state)
  };
  const hi = {
    street: trim(a.street_hi) || en.street, locality: trim(a.locality_hi) || en.locality,
    subdistrict: trim(a.subdistrict_hi) || en.subdistrict, district: trim(a.district_hi) || en.district,
    state: trim(a.state_hi) || en.state
  };
  const pair = (fnEn, fnHi) => ({ en: fnEn(en), hi: fnHi(hi) });

  return {
    raw: { business, seo },
    siteUrl,
    name: trim(business.name),
    alternateNames: (business.alternate_names || []).map(trim).filter(Boolean),
    businessType: trim(business.business_type) || "LocalBusiness",
    description: trim(business.description),
    email: trim(business.email),
    mapUrl: trim(business.map_url),
    social: Object.fromEntries(Object.entries(business.social || {}).map(([k, v]) => [k, trim(v)]).filter(([, v]) => v)),
    logo: trim(business.logo),
    image: trim(business.image),
    latitude: trim(business.latitude),
    longitude: trim(business.longitude),
    areasServed: (business.areas_served || []).filter(x => trim(x?.name)).map(x => ({ name: trim(x.name), type: trim(x.type) || "Place" })),
    hours: {
      days: h.days || [], opens: trim(h.opens), closes: trim(h.closes),
      short: { en: trim(h.short_en), hi: trim(h.short_hi) || trim(h.short_en) },
      long: { en: trim(h.long_en), hi: trim(h.long_hi) || trim(h.long_en) },
      time: { en: trim(h.time_en), hi: trim(h.time_hi) || trim(h.time_en) }
    },
    phone: {
      e164: phone,                                          // +919667540112 (tel: links, structured data)
      display: `+91 ${national.slice(0, 5)} ${national.slice(5)}` // +91 96675 40112 (shown on pages)
    },
    whatsapp: { digits: whatsapp, url: `https://wa.me/${whatsapp}` },
    postalCode: pin,
    country: trim(a.country) || "IN",
    address: {
      street: { en: en.street, hi: hi.street },
      // RJ SH 44, Kumher–Nadbai Road, Astawan, Kumher, Bharatpur, Rajasthan 321201
      full: pair(x => `${x.street}, ${x.locality}, ${x.subdistrict}, ${x.district}, ${x.state} ${pin}`,
                 x => `${x.street}, ${x.locality}, ${x.subdistrict}, ${x.district}, ${x.state} ${pin}`),
      // Astawan, Kumher, Bharatpur, Rajasthan 321201
      area: pair(x => `${x.locality}, ${x.subdistrict}, ${x.district}, ${x.state} ${pin}`,
                 x => `${x.locality}, ${x.subdistrict}, ${x.district}, ${x.state} ${pin}`),
      // Astawan · Kumher · Bharatpur 321201
      dots: pair(x => `${x.locality} · ${x.subdistrict} · ${x.district} ${pin}`,
                 x => `${x.locality} · ${x.subdistrict} · ${x.district} ${pin}`),
      // Astawan, Kumher
      localityLine: pair(x => `${x.locality}, ${x.subdistrict}`, x => `${x.locality}, ${x.subdistrict}`),
      // Bharatpur, Rajasthan 321201
      regionLine: pair(x => `${x.district}, ${x.state} ${pin}`, x => `${x.district}, ${x.state} ${pin}`),
      parts: { en, hi }
    },
    seo: {
      titleSeparator: seo.title_separator ?? " | ",
      twitterCard: trim(seo.twitter_card) || "summary_large_image",
      defaultShareImage: trim(seo.default_share_image)
    }
  };
}

/** Absolute URL for a site path such as "assets/images/x.jpg" or "/favicon.png". */
export function absoluteUrl(settings, value) {
  const v = trim(value);
  if (!v || /^https?:\/\//.test(v)) return v;
  return `${settings.siteUrl}/${v.replace(/^\.?\/+/, "")}`;
}

/** The store's structured data (homepage): the business plus the website it publishes. */
export function storeStructuredData(s) {
  const storeId = `${s.siteUrl}/#store`;
  const store = {
    "@context": "https://schema.org",
    "@type": s.businessType,
    "@id": storeId,
    name: s.name,
    alternateName: s.alternateNames.length === 1 ? s.alternateNames[0] : s.alternateNames,
    url: `${s.siteUrl}/`,
    logo: absoluteUrl(s, s.logo) || undefined,
    image: absoluteUrl(s, s.image) || undefined,
    telephone: s.phone.e164,
    email: s.email || undefined,
    description: s.description || undefined,
    address: {
      "@type": "PostalAddress",
      streetAddress: s.address.street.en,
      addressLocality: `${s.address.parts.en.locality}, ${s.address.parts.en.subdistrict}`,
      addressRegion: s.address.parts.en.state,
      postalCode: s.postalCode,
      addressCountry: s.country
    },
    geo: s.latitude && s.longitude ? { "@type": "GeoCoordinates", latitude: Number(s.latitude), longitude: Number(s.longitude) } : undefined,
    hasMap: s.mapUrl || undefined,
    founder: { "@id": `${s.siteUrl}/about.html#owner` },
    areaServed: s.areasServed.length ? s.areasServed.map(a => ({ "@type": a.type, name: a.name })) : undefined,
    // The ChatGPT assistant is a tool, not a profile of the store, so it is not listed in sameAs.
    sameAs: (v => v.length ? v : undefined)(Object.entries(s.social).filter(([k]) => k !== "chatgpt").map(([, v]) => v)),
    openingHoursSpecification: s.hours.days.length && s.hours.opens && s.hours.closes ? [{
      "@type": "OpeningHoursSpecification",
      dayOfWeek: s.hours.days,
      opens: s.hours.opens,
      closes: s.hours.closes
    }] : undefined
  };
  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${s.siteUrl}/#website`,
    name: s.name,
    alternateName: s.alternateNames.length ? s.alternateNames : undefined,
    url: `${s.siteUrl}/`,
    publisher: { "@id": storeId }
  };
  const clean = obj => JSON.parse(JSON.stringify(obj)); // drops undefined
  return [clean(store), clean(website)];
}

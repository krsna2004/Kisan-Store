// Responsive images (Phase 9).
//
// scripts/build-images.mjs writes smaller WebP versions of the photos used by
// published content to assets/resized/ (outside every Pages CMS media folder),
// and records them in assets/resized/manifest.json:
//   { "assets/images/x.jpg": { hash, width, height, variants: [{ w, file }] } }
//
// Pages use a version only when its file exists AND the original has not changed
// since it was made (same hash). Otherwise the original is used as before, so a
// build without the image tool (tests, a computer without npm packages) still
// produces correct pages, and a replaced photo is never shown in an old version.
// Originals are never modified, moved or deleted.
import fs from "node:fs";
import crypto from "node:crypto";

export const RESIZED_DIR = "assets/resized";
export const MANIFEST = `${RESIZED_DIR}/manifest.json`;
export const WIDTHS = [320, 480, 640, 960];

// Large photos behind the text (homepage top, page headings): their own widths
// and a stronger compression, which the dark layer over them hides.
export const BACKGROUND_DIRS = ["assets/homepage-top/"];
export const BACKGROUND_WIDTHS = [480, 600, 720, 1280, 1920];
export const isBackground = file => BACKGROUND_DIRS.some(dir => clean(file).startsWith(dir));

// Display widths measured in the browser (390/768/1280 px screens). On phones the
// value is a little below the real width: a photo at about twice the screen's
// points looks sharp there, and three times costs double the mobile data.
// home.js, blog.js, astawan.js, media.js and products-catalog.js repeat some of
// these for the cards they draw; tests/page-weight-test.mjs compares them.
const SHARP_PHONE = "(max-width: 860px) and (min-resolution: 2.5dppx)";
export const SIZES = {
  catalogue: `${SHARP_PHONE} 36vw, (max-width: 699px) 46vw, (max-width: 1099px) 30vw, 270px`,
  card: `${SHARP_PHONE} 150px, (max-width: 860px) 200px, 300px`,
  blogCard: `${SHARP_PHONE} 54vw, (max-width: 640px) 75vw, (max-width: 1000px) 46vw, 660px`,
  articleCard: `${SHARP_PHONE} 54vw, (max-width: 640px) 75vw, (max-width: 1000px) 46vw, 380px`,
  productPage: `${SHARP_PHONE} 54vw, (max-width: 860px) 75vw, 480px`,
  cover: `${SHARP_PHONE} 54vw, (max-width: 860px) 75vw, (max-width: 1080px) 92vw, 1000px`,
  gallery: `${SHARP_PHONE} 36vw, (max-width: 540px) 45vw, 280px`
};

const clean = p => String(p || "").trim().replace(/^\.?\/+/, "");
export const fileHash = file => crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex").slice(0, 16);

let cache = null;
export function readManifest() {
  if (cache) return cache;
  try { cache = JSON.parse(fs.readFileSync(MANIFEST, "utf8")); } catch { cache = {}; }
  return cache;
}
export const resetManifestCache = () => { cache = null; };

/**
 * srcset for a local image ("/assets/resized/x-320.webp 320w, …, /assets/images/x.jpg 1000w"),
 * or "" when no current version exists.
 */
export function srcsetFor(src) {
  const path = clean(src);
  if (!path || /^(https?:|data:)/i.test(path) || !fs.existsSync(path)) return "";
  const entry = readManifest()[path];
  if (!entry || entry.hash !== fileHash(path)) return "";
  const variants = (entry.variants || []).filter(v => fs.existsSync(v.file));
  if (!variants.length) return "";
  // A WebP at the original's width replaces the original in the list.
  const full = variants.some(v => v.w === entry.width) ? [] : [`/${path} ${entry.width}w`];
  return [...variants.map(v => `/${v.file} ${v.w}w`), ...full].join(", ");
}

/**
 * { src, srcset, sizes } for a background photo that fills its section on a
 * "phone" or "computer" screen. The original upload is only used before its
 * small versions exist. Phones get a small version (480 px wide for a tall photo):
 * the dark layer and the text over it hide the difference.
 */
export function backgroundSource(src, screen) {
  const path = clean(src);
  const entry = readManifest()[path];
  const variants = entry && fs.existsSync(path) && entry.hash === fileHash(path)
    ? (entry.variants || []).filter(v => fs.existsSync(v.file)) : [];
  if (!variants.length) return { src: `/${path}`, srcset: "", sizes: "" };
  const wide = entry.width > entry.height;
  const usable = screen === "phone" && !wide ? variants.filter(v => v.w <= 720) : variants;
  const list = usable.length ? usable : variants;
  const fallback = list.filter(v => v.w <= 1280).pop() || list[0];
  return {
    src: `/${fallback.file}`,
    srcset: list.map(v => `/${v.file} ${v.w}w`).join(", "),
    sizes: screen === "phone" ? (wide ? "110vw" : "40vw") : "100vw"
  };
}

/** ` srcset="…" sizes="…"` for an <img>, or "" (then the plain src is used). */
export function srcsetAttributes(src, sizes) {
  const set = srcsetFor(src);
  return set ? ` srcset="${set}" sizes="${sizes}"` : "";
}

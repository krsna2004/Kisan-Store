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
export const WIDTHS = [320, 640, 960];

// Display widths measured in the browser (390/768/1280 px screens).
export const SIZES = {
  catalogue: "(max-width: 699px) 46vw, (max-width: 1099px) 30vw, 270px",
  card: "300px",
  blogCard: "(max-width: 640px) 92vw, (max-width: 1000px) 46vw, 660px",
  articleCard: "(max-width: 640px) 92vw, (max-width: 1000px) 46vw, 380px",
  productPage: "(max-width: 860px) 84vw, 480px",
  cover: "(max-width: 1080px) 92vw, 1000px",
  gallery: "(max-width: 540px) 45vw, 280px"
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

/** ` srcset="…" sizes="…"` for an <img>, or "" (then the plain src is used). */
export function srcsetAttributes(src, sizes) {
  const set = srcsetFor(src);
  return set ? ` srcset="${set}" sizes="${sizes}"` : "";
}

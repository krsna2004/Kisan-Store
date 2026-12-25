// Smaller WebP versions of the photos used by published content (Phase 9).
// See scripts/lib/images.mjs for how pages use them.
//
// - Only photos of published products, articles and gallery items, the brand
//   logos in the homepage strip, and the homepage top photos (480 to 1920 px, see BACKGROUND_WIDTHS).
// - Widths 320, 480, 640 and 960 px below the original's width, plus a WebP at the
//   original's own width when that is at least 10% smaller (for example a PNG
//   saved as .jpg). Each is kept only when smaller than the original file.
// - A photo is processed again only when its content changed (hash in the
//   manifest), so normal builds do no image work.
// - Needs the "sharp" package (npm ci). Without it nothing is generated and
//   pages keep using the originals; the build does not fail.
// - Nothing is deleted. Versions of photos that are no longer used are listed.
import fs from "node:fs";
import path from "node:path";
import { RESIZED_DIR, MANIFEST, WIDTHS, BACKGROUND_WIDTHS, COVER_SIZES, isBackground, isArticleCover, is16x9Dimensions, fileHash, readManifest } from "./lib/images.mjs";
import { topPhotos } from "./lib/homepage-top.mjs";

// Bump when the generated versions change, so existing photos are processed again.
const GENERATOR = 5;
const COVER_MAX_BYTES = 95 * 1024;
import { resolveCatalogue, catalogueExists, isPublished, carouselBrands } from "./lib/catalogue.mjs";
import { publishedArticles } from "./lib/articles.mjs";
import { readCollection } from "./lib/content.mjs";

const clean = p => String(p || "").trim().replace(/^\.?\/+/, "");

/** Local photos used by published content. */
export function usedImages() {
  const list = [];
  if (catalogueExists()) for (const p of resolveCatalogue().entries.filter(isPublished)) list.push(p.image);
  for (const s of ["blog", "schemes", "astawan"]) for (const a of publishedArticles(s).articles) list.push(a.image);
  try { for (const m of readCollection("content/media")) list.push(m.image); } catch { /* reported by the content check */ }
  try { list.push(...carouselBrands().map(b => `assets/brands/${b.image}`).filter(p => !/\.svg$/i.test(p))); } catch { /* reported by the content check */ }
  try { list.push(...topPhotos()); } catch { /* reported by the content check */ }
  return [...new Set(list.map(clean).filter(p => p && !/^(https?:|data:)/i.test(p) && fs.existsSync(p)))].sort();
}

async function encodeUnderLimit(makeBuffer, qualities) {
  let last = null;
  for (const q of qualities) {
    last = await makeBuffer(q);
    if (last.length <= COVER_MAX_BYTES) return last;
  }
  return last;
}

async function loadSharp() {
  try { return (await import("sharp")).default; } catch { return null; }
}

export async function buildImages() {
  const sharp = await loadSharp();
  const manifest = { ...readManifest() };
  const images = usedImages();
  let made = 0, kept = 0, skipped = 0;
  if (!sharp) {
    const missing = images.filter(i => manifest[i]?.hash !== fileHash(i)).length;
    return { note: `image tool (sharp) not installed: no versions made${missing ? `; ${missing} photo(s) use the original until a build with npm packages runs` : ""}`, made, kept: images.length - missing, skipped: missing, orphans: [] };
  }
  fs.mkdirSync(RESIZED_DIR, { recursive: true });
  for (const src of images) {
    const hash = fileHash(src);
    const old = manifest[src];
    const upToDate = old?.hash === hash && old.generator === GENERATOR && old.variants.every(v => fs.existsSync(v.file));
    const oldPic = old?.picture;
    const oldPicOk = oldPic && [...(oldPic.avif || []), ...(oldPic.webp || [])].every(v => fs.existsSync(v.file));
    const maybe16x9 = isArticleCover(src);
    if (upToDate && (!maybe16x9 || oldPicOk || (old?.width && !is16x9Dimensions(old.width, old.height)))) {
      kept++;
      continue;
    }
    const meta = await sharp(src).metadata();
    const size = fs.statSync(src).size;
    const base = path.basename(src).replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "-");
    const variants = [];
    if (isBackground(src)) {
      // Never the upload itself: a camera photo is many times larger than a screen.
      const turned = (meta.orientation || 1) >= 5, width = turned ? meta.height : meta.width, height = turned ? meta.width : meta.height;
      for (const w of BACKGROUND_WIDTHS.some(w => w <= width) ? BACKGROUND_WIDTHS.filter(w => w <= width) : [width]) {
        const file = `${RESIZED_DIR}/${base}-${hash.slice(0, 8)}-${w}.webp`;
        fs.writeFileSync(file, await sharp(src).rotate().resize({ width: w }).webp({ quality: 45, effort: 6 }).toBuffer());
        variants.push({ w, file });
      }
      manifest[src] = { hash, generator: GENERATOR, width, height, variants };
      made++;
      continue;
    }
    if (upToDate && maybe16x9 && is16x9Dimensions(meta.width, meta.height)) {
      variants.push(...old.variants);
    } else {
      for (const w of [...WIDTHS.filter(w => w < meta.width), meta.width]) {
        const file = `${RESIZED_DIR}/${base}-${hash.slice(0, 8)}-${w}.webp`;
        // Fixed encoder settings and no metadata, so the same photo always gives the same file.
        const buffer = await sharp(src).rotate().resize({ width: w }).webp({ quality: 75, effort: 4 }).toBuffer();
        if (buffer.length >= size) continue;              // never larger than the original
        if (w === meta.width && buffer.length > size * 0.9) continue; // same width: only when clearly smaller
        fs.writeFileSync(file, buffer);
        variants.push({ w, file });
      }
    }
    const entry = { hash, generator: GENERATOR, width: meta.width, height: meta.height, variants };
    if (maybe16x9 && is16x9Dimensions(meta.width, meta.height)) {
      const avif = [], webp = [];
      for (const [w, h] of COVER_SIZES) {
        const aFile = `${RESIZED_DIR}/${base}-${hash.slice(0, 8)}-${w}x${h}.avif`;
        const aBuf = await encodeUnderLimit(
          q => sharp(src).rotate().resize(w, h, { fit: "cover" }).avif({ quality: q, effort: 5, chromaSubsampling: "4:4:4" }).toBuffer(),
          [55, 48, 42, 36, 30]
        );
        fs.writeFileSync(aFile, aBuf);
        avif.push({ w, h, file: aFile });

        const wFile = `${RESIZED_DIR}/${base}-${hash.slice(0, 8)}-${w}x${h}.webp`;
        const wBuf = await encodeUnderLimit(
          q => sharp(src).rotate().resize(w, h, { fit: "cover" }).webp({ quality: q, effort: 5 }).toBuffer(),
          [75, 68, 60, 52, 44]
        );
        fs.writeFileSync(wFile, wBuf);
        webp.push({ w, h, file: wFile });
      }
      entry.picture = { width: meta.width, height: meta.height, avif, webp };
    }
    manifest[src] = entry;
    (variants.length || entry.picture) ? made++ : skipped++;
  }
  const sorted = Object.fromEntries(Object.keys(manifest).sort().map(k => [k, manifest[k]]));
  fs.writeFileSync(MANIFEST, JSON.stringify(sorted, null, 2) + "\n", "utf8");
  // Versions no longer referenced (photo replaced or unpublished): reported, not deleted.
  const referenced = new Set(images.flatMap(i => {
    const e = sorted[i] || {};
    return [
      ...(e.variants || []).map(v => path.basename(v.file)),
      ...(e.picture?.avif || []).map(v => path.basename(v.file)),
      ...(e.picture?.webp || []).map(v => path.basename(v.file))
    ];
  }));
  const orphans = fs.readdirSync(RESIZED_DIR).filter(f => /\.(webp|avif)$/.test(f) && !referenced.has(f));
  return { made, kept, skipped, orphans };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await buildImages();
  console.log(`Responsive images: ${r.made} photo(s) processed, ${r.kept} unchanged, ${r.skipped} without smaller versions` +
    (r.note ? ` (${r.note})` : "") + (r.orphans?.length ? `; ${r.orphans.length} unused version file(s) kept (delete only with approval)` : "") + ".");
}

// Hybrid Sharp + SVG compositor for clean, uncluttered 1200x675 (16:9) YouTube-style thumbnails.
//
// Usage:
//   node scripts/thumbnails/compose-thumbnail.mjs \
//     --headline "Tractor Pins & Bolt Guide" \
//     --kicker "TRACTOR SPARES · BIS" \
//     --artwork /path/to/raw.png \
//     --out assets/images/blog/tractor-linkage-pins-bolts-guide.jpg
//
// Guarantees:
// - Exact output dimensions: 1200x675 JPG (crawler-safe for OG/WhatsApp)
// - Output path restricted to assets/images/{blog,schemes,astawan}/*.jpg
// - Max 8 words in headline (uncluttered readability on phone cards)
// - File size strictly < 100 KB (targets <= 95 KB via MozJPEG 4:4:4)
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { BRAND, brandMarkSvg } from "./brand-mark.mjs";

const WIDTH = 1200;
const HEIGHT = 675;
const MAX_BYTES = 95 * 1024;
const ALLOWED_OUT = /^assets\/images\/(blog|schemes|astawan)\/[a-z0-9]+(?:-[a-z0-9]+)*\.jpg$/;

const escXml = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const v = argv[i + 1];
      if (!v || v.startsWith("--")) args[k] = true;
      else { args[k] = v; i++; }
    }
  }
  return args;
}

function wrapHeadline(text, maxCharsPerLine = 15, maxLines = 3) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) throw new Error("--headline is required");
  if (words.length > 8) throw new Error(`Headline has ${words.length} words (max 8 for uncluttered thumbnails): "${text}"`);
  const lines = [];
  let line = "";
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (line && candidate.length > maxCharsPerLine && lines.length < maxLines - 1) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    throw new Error(`Headline wraps to ${lines.length} lines (max ${maxLines}): "${text}"`);
  }
  return lines;
}

async function prepareArtworkBuffer({ artworkPath, svgPath, boxW, boxH }) {
  const roundedMask = Buffer.from(
    `<svg width="${boxW}" height="${boxH}"><rect x="0" y="0" width="${boxW}" height="${boxH}" rx="28" ry="28" fill="#ffffff"/></svg>`
  );
  if (artworkPath) {
    if (!fs.existsSync(artworkPath)) throw new Error(`Artwork file not found: ${artworkPath}`);
    return sharp(artworkPath)
      .rotate()
      .resize(boxW, boxH, { fit: "cover", position: "center" })
      .composite([{ input: roundedMask, blend: "dest-in" }])
      .png()
      .toBuffer();
  }
  if (svgPath) {
    if (!fs.existsSync(svgPath)) throw new Error(`SVG artwork file not found: ${svgPath}`);
    const rawSvg = fs.readFileSync(svgPath);
    return sharp(rawSvg)
      .resize(boxW, boxH, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 1 } })
      .composite([{ input: roundedMask, blend: "dest-in" }])
      .png()
      .toBuffer();
  }
  throw new Error("Provide either --artwork <image-path> or --svg <svg-path>");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const out = String(args.out || "").replace(/^\.?\/+/, "");
  if (!ALLOWED_OUT.test(out)) {
    throw new Error(`Invalid --out "${out}". Must match ${ALLOWED_OUT}`);
  }
  const headline = String(args.headline || "").trim();
  const kicker = String(args.kicker || "").trim().toUpperCase();
  const lines = wrapHeadline(headline, 15, 3);
  const longest = Math.max(...lines.map(l => l.length));
  const fontSize = lines.length >= 3 || longest > 14 ? 58 : longest > 11 ? 64 : 70;
  const lineHeight = Math.round(fontSize * 1.12);
  const blockHeight = lines.length * lineHeight;
  const startY = Math.round(310 - blockHeight / 2 + fontSize * 0.72 + (kicker ? 26 : 0));

  const boxX = 648, boxY = 52, boxW = 496, boxH = 571;
  const artBuf = await prepareArtworkBuffer({ artworkPath: args.artwork, svgPath: args.svg, boxW, boxH });

  const kickerWidth = kicker ? Math.min(520, Math.max(120, Math.round(kicker.length * 11.2 + 34))) : 0;
  const kickerSvg = kicker
    ? `<rect x="72" y="${Math.max(70, startY - fontSize - 76)}" width="${kickerWidth}" height="38" rx="19" fill="${BRAND.tint}" stroke="${BRAND.red}" stroke-opacity="0.18" stroke-width="1"/>` +
      `<text x="90" y="${Math.max(70, startY - fontSize - 76) + 25}" fill="${BRAND.red}" font-family="Liberation Sans, DejaVu Sans, Inter, Arial, sans-serif" font-size="16" font-weight="700" letter-spacing="1.2">${escXml(kicker)}</text>`
    : "";

  const headlineSvg = lines.map((line, i) =>
    `<text x="72" y="${startY + i * lineHeight}" fill="${BRAND.ink}" font-family="Liberation Sans, DejaVu Sans, Inter, Arial, sans-serif" font-size="${fontSize}" font-weight="700" letter-spacing="-1.6">${escXml(line)}</text>`
  ).join("\n  ");

  const overlaySvg = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" fill="${BRAND.surface}"/>
  <rect x="0" y="0" width="${WIDTH}" height="8" fill="${BRAND.red}"/>
  <rect x="${boxX - 2}" y="${boxY - 2}" width="${boxW + 4}" height="${boxH + 4}" rx="30" fill="#ffffff" stroke="${BRAND.line}" stroke-width="2"/>
  ${kickerSvg}
  ${headlineSvg}
  ${brandMarkSvg({ x: 72, y: 556 })}
</svg>`);

  const base = sharp(overlaySvg).composite([{ input: artBuf, left: boxX, top: boxY }]);
  let outBuf = null;
  let chosenQuality = 84;
  for (const q of [84, 78, 72, 66, 60, 54, 48]) {
    const buf = await base.clone().jpeg({ quality: q, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer();
    outBuf = buf;
    chosenQuality = q;
    if (buf.length <= MAX_BYTES) break;
  }
  if (outBuf.length >= 100 * 1024) {
    throw new Error(`Compressed thumbnail is ${(outBuf.length / 1024).toFixed(1)} KB (>= 100 KB limit)`);
  }

  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, outBuf);
  const meta = await sharp(out).metadata();
  if (meta.width !== WIDTH || meta.height !== HEIGHT) {
    throw new Error(`Unexpected output dimensions: ${meta.width}x${meta.height}`);
  }
  console.log(`Thumbnail written: ${out} (${meta.width}x${meta.height}, ${(outBuf.length / 1024).toFixed(1)} KB, q=${chosenQuality})`);
}

main().catch(err => {
  console.error("Thumbnail composition failed:", err.message);
  process.exit(1);
});

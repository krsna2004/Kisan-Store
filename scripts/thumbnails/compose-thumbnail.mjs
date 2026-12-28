// Hybrid Sharp + SVG compositor for editorial 1200x675 (16:9) full-bleed thumbnails.
//
// Usage:
//   node scripts/thumbnails/compose-thumbnail.mjs \
//     --headline "CPVC vs uPVC" \
//     --kicker "PIPE BUYING GUIDE" \
//     --artwork /path/to/raw.png \
//     --theme light \
//     --out assets/images/blog/cpvc-vs-upvc-pipe-guide.jpg
//
// Themes:
// - light (default for blog/*): clean light studio background with subtle left grid,
//   brand-red wordmark, bold ink + red headline, golden-yellow pill badge.
// - dark (default for schemes/* and astawan/*): full-bleed photo fading smoothly into
//   deep charcoal on the left, white wordmark, bold white headline, red badge with gold stripe.
//
// Guarantees:
// - Exact output dimensions: 1200x675 JPG (crawler-safe for OG/WhatsApp)
// - Output path restricted to assets/images/{blog,schemes,astawan}/*.jpg
// - Max 8 words in headline (uncluttered readability on phone cards)
// - Crisp Lanczos3 resize + subtle sharpening, compressed with MozJPEG (< 100 KB, targets <= 85 KB)
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { BRAND, brandMarkSvg } from "./brand-mark.mjs";

const WIDTH = 1200;
const HEIGHT = 675;
const TARGET_BYTES = 85 * 1024;
const HARD_MAX_BYTES = 100 * 1024;
const ALLOWED_OUT = /^assets\/images\/(blog|schemes|astawan)\/[a-z0-9]+(?:-[a-z0-9]+)*\.jpg$/;
const FONT_FAMILY = "Liberation Sans, DejaVu Sans, Inter, Arial, sans-serif";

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

function wrapHeadline(text, maxCharsPerLine = 13, maxLines = 3) {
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

async function prepareBackgroundBuffer({ artworkPath, svgPath, theme }) {
  if (artworkPath) {
    if (!fs.existsSync(artworkPath)) throw new Error(`Artwork file not found: ${artworkPath}`);
    return sharp(artworkPath)
      .rotate()
      .resize(WIDTH, HEIGHT, { fit: "cover", position: "right", kernel: sharp.kernel.lanczos3 })
      .sharpen({ sigma: 0.7, m1: 0.8, m2: 1.5 })
      .toBuffer();
  }
  if (svgPath) {
    if (!fs.existsSync(svgPath)) throw new Error(`SVG artwork file not found: ${svgPath}`);
    const rawSvg = fs.readFileSync(svgPath);
    const bg = theme === "light" ? { r: 248, g: 249, b: 250, alpha: 1 } : { r: 20, g: 20, b: 20, alpha: 1 };
    return sharp(rawSvg)
      .resize(WIDTH, HEIGHT, { fit: "cover", position: "right", background: bg })
      .toBuffer();
  }
  throw new Error("Provide either --artwork <image-path> or --svg <svg-path>");
}

function buildOverlaySvg({ lines, kicker, theme }) {
  const isLight = theme === "light";
  const upperLines = lines.map(l => l.toUpperCase());
  const longest = Math.max(...upperLines.map(l => l.length));
  const fontSize = upperLines.length >= 3 || longest > 13 ? 64 : longest > 10 ? 74 : 84;
  const lineHeight = Math.round(fontSize * 1.12);
  const blockHeight = upperLines.length * lineHeight;
  const startY = Math.round(335 - blockHeight / 2 + fontSize * 0.72);
  const badgeY = startY + (upperLines.length - 1) * lineHeight + 34;

  const fadeBg = isLight ? BRAND.light : BRAND.dark;
  const gradientSvg = isLight
    ? `<linearGradient id="bgFade" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="${fadeBg}" stop-opacity="1"/>
        <stop offset="38%" stop-color="${fadeBg}" stop-opacity="0.98"/>
        <stop offset="48%" stop-color="${fadeBg}" stop-opacity="0.88"/>
        <stop offset="58%" stop-color="${fadeBg}" stop-opacity="0.35"/>
        <stop offset="68%" stop-color="${fadeBg}" stop-opacity="0"/>
      </linearGradient>
      <pattern id="lightGrid" width="44" height="44" patternUnits="userSpaceOnUse">
        <path d="M 44 0 L 0 0 0 44" fill="none" stroke="#e2e5ea" stroke-width="1"/>
      </pattern>
      <linearGradient id="gridMaskGrad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.75"/>
        <stop offset="42%" stop-color="#ffffff" stop-opacity="0.45"/>
        <stop offset="58%" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
      <mask id="gridMask"><rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" fill="url(#gridMaskGrad)"/></mask>`
    : `<linearGradient id="bgFade" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="${fadeBg}" stop-opacity="1"/>
        <stop offset="32%" stop-color="${fadeBg}" stop-opacity="0.96"/>
        <stop offset="44%" stop-color="${fadeBg}" stop-opacity="0.82"/>
        <stop offset="56%" stop-color="${fadeBg}" stop-opacity="0.35"/>
        <stop offset="68%" stop-color="${fadeBg}" stop-opacity="0"/>
      </linearGradient>`;

  const gridLayer = isLight
    ? `<rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" fill="url(#lightGrid)" mask="url(#gridMask)"/>`
    : "";

  const headlineSvg = upperLines.map((line, i) => {
    const color = isLight
      ? (i === upperLines.length - 1 && upperLines.length > 1 ? BRAND.red : BRAND.ink)
      : BRAND.white;
    return `<text x="64" y="${startY + i * lineHeight}" fill="${color}" font-family="${FONT_FAMILY}" font-size="${fontSize}" font-weight="800" letter-spacing="-1.5">${escXml(line)}</text>`;
  }).join("\n  ");

  let badgeSvg = "";
  if (kicker) {
    const textW = Math.round(kicker.length * 14.2);
    if (isLight) {
      const pillW = Math.min(520, Math.max(180, textW + 56));
      badgeSvg = `
  <rect x="64" y="${badgeY}" width="${pillW}" height="52" rx="26" fill="${BRAND.goldPill}"/>
  <text x="${64 + Math.round(pillW / 2)}" y="${badgeY + 34}" text-anchor="middle" fill="${BRAND.ink}" font-family="${FONT_FAMILY}" font-size="22" font-weight="800" letter-spacing="0.6">${escXml(kicker)}</text>`;
    } else {
      const pillW = Math.min(520, Math.max(180, textW + 64));
      badgeSvg = `
  <clipPath id="kickerClip"><rect x="64" y="${badgeY}" width="${pillW}" height="50" rx="8"/></clipPath>
  <g clip-path="url(#kickerClip)">
    <rect x="64" y="${badgeY}" width="${pillW}" height="50" fill="${BRAND.red}"/>
    <rect x="64" y="${badgeY}" width="10" height="50" fill="${BRAND.goldPill}"/>
  </g>
  <text x="92" y="${badgeY + 33}" fill="${BRAND.white}" font-family="${FONT_FAMILY}" font-size="22" font-weight="800" letter-spacing="0.8">${escXml(kicker)}</text>`;
    }
  }

  return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    ${gradientSvg}
  </defs>
  <rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" fill="url(#bgFade)"/>
  ${gridLayer}
  ${brandMarkSvg({ x: 64, y: 56, theme })}
  ${headlineSvg}
  ${badgeSvg}
</svg>`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const out = String(args.out || "").replace(/^\.?\/+/, "");
  if (!ALLOWED_OUT.test(out)) {
    throw new Error(`Invalid --out "${out}". Must match ${ALLOWED_OUT}`);
  }
  const theme = args.theme === "light" || args.theme === "dark"
    ? args.theme
    : out.startsWith("assets/images/blog/") ? "light" : "dark";
  const headline = String(args.headline || "").trim();
  const kicker = String(args.kicker || "").trim().toUpperCase();
  const lines = wrapHeadline(headline, 13, 3);

  const bgBuf = await prepareBackgroundBuffer({ artworkPath: args.artwork, svgPath: args.svg, theme });
  const overlaySvg = buildOverlaySvg({ lines, kicker, theme });

  const composed = sharp(bgBuf).composite([{ input: overlaySvg, left: 0, top: 0 }]);

  // Try crisp 4:4:4 first for razor-sharp typography, then 4:2:0 at high quality for minimal size.
  const ladder = [
    { q: 82, cs: "4:4:4" },
    { q: 76, cs: "4:4:4" },
    { q: 80, cs: "4:2:0" },
    { q: 74, cs: "4:2:0" },
    { q: 68, cs: "4:2:0" },
    { q: 62, cs: "4:2:0" },
    { q: 56, cs: "4:2:0" },
    { q: 50, cs: "4:2:0" }
  ];

  let outBuf = null;
  let chosen = ladder[0];
  for (const step of ladder) {
    const buf = await composed
      .clone()
      .jpeg({
        quality: step.q,
        mozjpeg: true,
        progressive: true,
        chromaSubsampling: step.cs,
        trellisQuantisation: true,
        overshootDeringing: true,
        optimizeScans: true
      })
      .toBuffer();
    outBuf = buf;
    chosen = step;
    if (buf.length <= TARGET_BYTES) break;
  }
  if (outBuf.length >= HARD_MAX_BYTES) {
    throw new Error(`Compressed thumbnail is ${(outBuf.length / 1024).toFixed(1)} KB (>= 100 KB limit)`);
  }

  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, outBuf);
  const meta = await sharp(out).metadata();
  if (meta.width !== WIDTH || meta.height !== HEIGHT) {
    throw new Error(`Unexpected output dimensions: ${meta.width}x${meta.height}`);
  }
  console.log(`Thumbnail written: ${out} (${meta.width}x${meta.height}, ${(outBuf.length / 1024).toFixed(1)} KB, theme=${theme}, q=${chosen.q}, cs=${chosen.cs})`);
}

main().catch(err => {
  console.error("Thumbnail composition failed:", err.message);
  process.exit(1);
});

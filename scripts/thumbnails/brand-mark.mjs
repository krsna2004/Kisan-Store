// Deterministic SVG brand-mark builder for The Kisan Store thumbnails.
// Mirrors the CSS .brand-mark tokens in style.css (#c92a2a -> #b91c1c, #ffd43b foot).

export const BRAND = {
  redTop: "#c92a2a",
  red: "#b91c1c",
  gold: "#ffd43b",
  ink: "#1d1d1f",
  muted: "#6e6e73",
  surface: "#f5f5f7",
  line: "#e3e3e8",
  tint: "#fdf1f1"
};

/**
 * SVG fragment rendering the rounded asymmetric KH tile + "The Kisan Store" wordmark.
 * Total visual footprint: ~360px wide x 54px tall from (x, y).
 */
export function brandMarkSvg({ x = 72, y = 556, idPrefix = "ksMark" } = {}) {
  const gradId = `${idPrefix}Grad`;
  const clipId = `${idPrefix}Clip`;
  return `
  <defs>
    <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${BRAND.redTop}"/>
      <stop offset="65%" stop-color="${BRAND.red}"/>
    </linearGradient>
    <clipPath id="${clipId}">
      <path d="M 16 0 H 40 A 16 16 0 0 1 56 16 V 40 A 16 16 0 0 1 40 56 H 7 A 7 7 0 0 1 0 49 V 16 A 16 16 0 0 1 16 0 Z"/>
    </clipPath>
  </defs>
  <g transform="translate(${x}, ${y})">
    <g clip-path="url(#${clipId})">
      <rect x="0" y="0" width="56" height="56" fill="url(#${gradId})"/>
      <rect x="0" y="49" width="56" height="7" fill="${BRAND.gold}"/>
    </g>
    <text x="28" y="34" text-anchor="middle" fill="#ffffff" font-family="Liberation Sans, DejaVu Sans, Inter, Arial, sans-serif" font-size="22" font-weight="800" letter-spacing="-0.5">KH</text>
    <text x="72" y="25" fill="${BRAND.ink}" font-family="Liberation Sans, DejaVu Sans, Inter, Arial, sans-serif" font-size="21" font-weight="700" letter-spacing="-0.3">The Kisan Store</text>
    <text x="72" y="46" fill="${BRAND.muted}" font-family="Liberation Sans, DejaVu Sans, Inter, Arial, sans-serif" font-size="12" font-weight="600" letter-spacing="1.4">HARDWARE &#183; SANITARY &#183; PIPES</text>
  </g>`;
}

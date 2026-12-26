// Pages that moved to a new web address. The build keeps a small forwarding page
// at each old address (scripts/build-moved-pages.mjs), so shared links and search
// results keep working. GitHub Pages cannot send server redirects.
//
// Add a line here whenever a published page gets a new address. Keep old lines.
export const MOVED_PAGES = [
  // Pull request 31, December 2026: government schemes left Buying Guides.
  { from: "/blog/irrigation-pipeline-subsidy-rajasthan/", to: "/schemes/irrigation-pipeline-subsidy-rajasthan/" },
  { from: "/blog/mukhyamantri-yuva-swarojgar-yojana-rajasthan/", to: "/schemes/mukhyamantri-yuva-swarojgar-yojana-rajasthan/" },
  { from: "/blog/category/government-schemes/", to: "/schemes/" }
];

/** True when a site path such as "/blog/old-guide/" is a forwarding page. */
export const isMovedPage = url => MOVED_PAGES.some(page => page.from === url);

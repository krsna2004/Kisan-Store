// What an automated (bot/*) pull request may be called and may contain. Shared by the
// pull request check (scripts/ci/bot-guard.mjs) and the merge script (scripts/release-pr.mjs).
export const BOT_BRANCH_RE = /^bot\/(buying-guides|plumbing|sanitaryware|hardware|borewell-irrigation|engine-oil-lubricants|tractor-spares|home-improvement|store-news|schemes|astawan)-\d{4}-\d{2}-\d{2}(?:-[a-z0-9-]+)?$/;
export const ALLOWED_BOT_FILE_RE = /^(?:content\/(?:blogs|schemes|astawan)\/[a-z0-9]+(?:-[a-z0-9]+)*\.json|assets\/images\/(?:blog|schemes|astawan)\/[a-z0-9]+(?:-[a-z0-9]+)*\.jpg|\.agents\/state\/.+)$/;

/**
 * Checks that must have succeeded on GitHub before an automated pull request can be merged.
 * "preview" opens pages in a browser. It runs for design and code changes only: an article
 * cannot change the templates, and the wait was the longest one after the writing.
 */
export const REQUIRED_CHECKS = ["guard"];

/**
 * What the owner asked for on 26 December 2026: one buying guide and one government scheme
 * a day, one Astawan article a week. scripts/agent/due.mjs says what is due, and
 * scripts/release-pr.mjs publishes no more than this without the owner. Automation cannot
 * change this file.
 *
 * `categories`: what an unattended run may pick. Left out are subjects only the store or
 * the village can report first-hand (store news, local events, businesses, history).
 */
export const SCHEDULE = {
  blog: { everyDays: 1, categories: ["buying-guides", "plumbing", "sanitaryware", "hardware", "borewell-irrigation", "engine-oil-lubricants", "tractor-spares", "home-improvement"] },
  schemes: { everyDays: 1, categories: ["central-farmer-schemes", "rajasthan-farmer-schemes", "irrigation-solar-subsidies", "farm-machinery-implements", "rural-housing-water", "msme-rural-business"] },
  astawan: { everyDays: 7, categories: ["agriculture-farming", "weather-climate", "markets-mandi-prices", "government-schemes-notices"] }
};
export const BOT_AUTHOR = "the-kisan-store-desk";
/** With this many automated articles stuck in a week, stop writing new ones. */
export const MAX_WAITING = 4;

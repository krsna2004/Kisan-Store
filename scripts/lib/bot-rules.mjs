// What an automated (bot/*) pull request may be called and may contain. Shared by the
// pull request check (scripts/ci/bot-guard.mjs) and the merge script (scripts/release-pr.mjs).
export const BOT_BRANCH_RE = /^bot\/(buying-guides|plumbing|sanitaryware|hardware|borewell-irrigation|engine-oil-lubricants|tractor-spares|home-improvement|store-news|schemes|astawan)-\d{4}-\d{2}-\d{2}(?:-[a-z0-9-]+)?$/;
export const ALLOWED_BOT_FILE_RE = /^(?:content\/(?:blogs|schemes|astawan)\/[a-z0-9]+(?:-[a-z0-9]+)*\.json|assets\/images\/(?:blog|schemes|astawan)\/[a-z0-9]+(?:-[a-z0-9]+)*\.jpg|\.agents\/state\/.+)$/;

/** Checks that must have succeeded on GitHub before an automated pull request can be merged. */
export const REQUIRED_CHECKS = ["guard", "preview"];

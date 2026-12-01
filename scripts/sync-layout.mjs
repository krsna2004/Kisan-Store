// Kept for the command documented in CODEBASE_AUDIT_REPORT.md.
//
// Writes the shared header and footer and the business settings into every
// hand-written HTML page. Same as:  node scripts/apply-settings.mjs
// The full build (node scripts/build.mjs) runs this automatically.
//
// Usage:  node scripts/sync-layout.mjs
import { applySettings } from "./apply-settings.mjs";

const changed = applySettings();
console.log(`Layout sync complete (${changed.length} file(s) changed).`);

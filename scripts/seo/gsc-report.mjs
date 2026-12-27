// Read-only Google Search Console opportunity reporter for The Kisan Store.
// Uses Node 22 built-ins only (no runtime npm dependencies).
//
// Auth resolution (in order):
//   1. GSC_ACCESS_TOKEN env var
//   2. GOOGLE_APPLICATION_CREDENTIALS service account JSON (RS256 JWT assertion)
//   3. gcloud auth print-access-token --quiet (adds X-Goog-User-Project header)
//
// Usage:
//   node scripts/seo/gsc-report.mjs [--days 28] [--check] [--no-save]
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { loadSettings } from "../lib/settings.mjs";

const args = process.argv.slice(2);
const checkOnly = args.includes("--check");
const save = !args.includes("--no-save");
const daysIdx = args.indexOf("--days");
const DAYS = Math.max(1, Math.min(480, Number(daysIdx >= 0 ? args[daysIdx + 1] : 28) || 28));
const OUT_FILE = ".agents/tmp/gsc-opportunities.json";
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

const SETTINGS = loadSettings();
const SITE_URL = SETTINGS.siteUrl;
const DOMAIN = new URL(SITE_URL).hostname;
const QUOTA_PROJECT = process.env.GSC_QUOTA_PROJECT || "the-kisan-store";

function base64url(input) {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function tokenFromServiceAccount(credPath) {
  const sa = JSON.parse(fs.readFileSync(credPath, "utf8"));
  if (!sa.client_email || !sa.private_key) throw new Error(`Invalid service account file: ${credPath}`);
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64url(JSON.stringify({
    iss: sa.client_email,
    scope: SCOPE,
    aud: sa.token_uri || "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  }));
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const signature = base64url(signer.sign(sa.private_key));
  const res = await fetch(sa.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claim}.${signature}`
    }),
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error(`Service account token exchange failed (HTTP ${res.status})`);
  const data = await res.json();
  return { token: data.access_token, useQuotaHeader: false, source: "service-account" };
}

async function resolveAuth() {
  if (process.env.GSC_ACCESS_TOKEN) {
    return { token: process.env.GSC_ACCESS_TOKEN.trim(), useQuotaHeader: false, source: "env" };
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
    return tokenFromServiceAccount(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  }
  const token = execFileSync("gcloud", ["auth", "print-access-token", "--quiet"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  }).trim();
  if (!token) throw new Error("No access token available from gcloud.");
  return { token, useQuotaHeader: true, source: "gcloud" };
}

async function gscFetch(url, auth, options = {}) {
  const headers = {
    Authorization: `Bearer ${auth.token}`,
    Accept: "application/json",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(auth.useQuotaHeader ? { "X-Goog-User-Project": QUOTA_PROJECT } : {})
  };
  const res = await fetch(url, { ...options, headers, signal: AbortSignal.timeout(20000) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }
  return { ok: res.ok, status: res.status, json, text };
}

function isoDaysAgo(n) {
  const d = new Date(Date.now() - n * 86400000);
  return d.toISOString().slice(0, 10);
}

const QUESTION_RE = /\b(how|what|why|when|where|which|who|best|vs|price|rate|size|subsidy|yojana|kaise|kya|kitna|kaun|kahan)\b/i;
const DEVANAGARI_RE = /[\u0900-\u097F]/;

function printSetupInstructions(reason) {
  console.log(`Google Search Console API unavailable (${reason}).`);
  console.log("To activate live GSC opportunity reporting:");
  console.log(`  1. Enable the API on Google Cloud project "${QUOTA_PROJECT}":`);
  console.log(`     gcloud services enable searchconsole.googleapis.com --project="${QUOTA_PROJECT}" --quiet`);
  console.log(`  2. Verify "${SITE_URL}/" (or sc-domain:${DOMAIN}) in Search Console for the same account`);
  console.log("     (or set GSC_ACCESS_TOKEN / GOOGLE_APPLICATION_CREDENTIALS with webmasters.readonly scope).");
  console.log("  3. Re-run: node scripts/seo/gsc-report.mjs");
}

async function main() {
  let auth;
  try {
    auth = await resolveAuth();
  } catch (e) {
    printSetupInstructions(e.message.split("\n")[0]);
    process.exitCode = checkOnly ? 0 : 1;
    return;
  }

  const sitesRes = await gscFetch("https://searchconsole.googleapis.com/webmasters/v3/sites", auth);
  if (!sitesRes.ok) {
    const msg = sitesRes.json?.error?.message || `HTTP ${sitesRes.status}`;
    const reason = /disabled|SERVICE_DISABLED/i.test(sitesRes.text) ? "SERVICE_DISABLED" : `HTTP ${sitesRes.status}`;
    printSetupInstructions(`${reason}: ${msg}`);
    process.exitCode = checkOnly ? 0 : 1;
    return;
  }

  const entries = sitesRes.json?.siteEntry || [];
  const candidates = [`sc-domain:${DOMAIN}`, `${SITE_URL}/`, SITE_URL];
  const property = candidates.find(c => entries.some(e => e.siteUrl === c));
  if (!property) {
    printSetupInstructions(`Property not found for ${DOMAIN}. Visible properties: ${entries.map(e => e.siteUrl).join(", ") || "none"}`);
    process.exitCode = checkOnly ? 0 : 1;
    return;
  }

  const encProp = encodeURIComponent(property);
  const endDate = isoDaysAgo(2); // GSC data typically lags ~2 days
  const startDate = isoDaysAgo(2 + DAYS);

  const [analyticsRes, sitemapsRes] = await Promise.all([
    gscFetch(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encProp}/searchAnalytics/query`, auth, {
      method: "POST",
      body: JSON.stringify({ startDate, endDate, dimensions: ["query", "page"], rowLimit: 250 })
    }),
    gscFetch(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encProp}/sitemaps`, auth)
  ]);

  if (!analyticsRes.ok) {
    printSetupInstructions(`searchAnalytics failed HTTP ${analyticsRes.status}: ${analyticsRes.json?.error?.message || ""}`);
    process.exitCode = checkOnly ? 0 : 1;
    return;
  }

  const rows = (analyticsRes.json?.rows || []).map(r => ({
    query: r.keys[0],
    page: r.keys[1],
    clicks: r.clicks || 0,
    impressions: r.impressions || 0,
    ctr: Number(((r.ctr || 0) * 100).toFixed(2)),
    position: Number((r.position || 0).toFixed(1))
  }));

  const strikingDistance = rows
    .filter(r => r.position >= 5 && r.position <= 25 && r.impressions >= 1)
    .sort((a, b) => b.impressions - a.impressions || a.position - b.position)
    .slice(0, 30);

  const ctrGaps = rows
    .filter(r => r.impressions >= 10 && r.ctr < 3)
    .sort((a, b) => b.impressions - a.impressions || a.ctr - b.ctr)
    .slice(0, 30);

  const suggestionsAndQuestions = rows
    .filter(r => DEVANAGARI_RE.test(r.query) || QUESTION_RE.test(r.query))
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 40);

  const report = {
    generatedAt: new Date().toISOString(),
    property,
    authSource: auth.source,
    dateRange: { startDate, endDate },
    totalRows: rows.length,
    sitemaps: (sitemapsRes.json?.sitemap || []).map(s => ({
      path: s.path,
      lastSubmitted: s.lastSubmitted || null,
      lastDownloaded: s.lastDownloaded || null,
      warnings: s.warnings || 0,
      errors: s.errors || 0
    })),
    strikingDistance,
    ctrGaps,
    suggestionsAndQuestions
  };

  if (save) {
    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(`Saved ${OUT_FILE}`);
  }

  console.log(`GSC Report for ${property} (${startDate} to ${endDate}): ${rows.length} rows`);
  console.log(`  Sitemaps: ${report.sitemaps.map(s => `${s.path} (err:${s.errors}, warn:${s.warnings})`).join(", ") || "none"}`);
  console.log(`  Striking distance (pos 5-25): ${strikingDistance.length}`);
  for (const r of strikingDistance.slice(0, 10)) console.log(`    pos ${r.position} | ${r.impressions} imp | ${r.ctr}% CTR | "${r.query}" -> ${r.page}`);
  console.log(`  CTR gaps (<3% CTR, >=10 imp): ${ctrGaps.length}`);
  for (const r of ctrGaps.slice(0, 10)) console.log(`    ${r.ctr}% CTR | ${r.impressions} imp | pos ${r.position} | "${r.query}" -> ${r.page}`);
  console.log(`  Hindi & question queries: ${suggestionsAndQuestions.length}`);
  for (const r of suggestionsAndQuestions.slice(0, 10)) console.log(`    "${r.query}" (${r.impressions} imp, pos ${r.position})`);
}

main().catch(err => {
  console.error("GSC report error:", err.message);
  process.exitCode = checkOnly ? 0 : 1;
});

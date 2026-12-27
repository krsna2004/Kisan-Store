// PageSpeed Insights v5 & Chrome UX Report (CrUX) field Core Web Vitals checker.
// Uses Node 22 built-ins only (no runtime npm dependencies).
//
// Pass PSI_API_KEY or GOOGLE_API_KEY for reliable quota.
// Usage:
//   node scripts/seo/psi-crux-check.mjs [--strategy mobile|desktop|both]
import { loadSettings } from "../lib/settings.mjs";

const SETTINGS = loadSettings();
const SITE_URL = SETTINGS.siteUrl;
const API_KEY = (process.env.PSI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();

const args = process.argv.slice(2);
const stratIdx = args.indexOf("--strategy");
const stratArg = stratIdx >= 0 ? args[stratIdx + 1] : "both";
const STRATEGIES = stratArg === "both" ? ["mobile", "desktop"] : [stratArg];

const SAMPLE_PATHS = [
  "/",
  "/products.html",
  "/products/boring-pipes/",
  "/blog/borewell-pipe-size-guide/",
  "/schemes/rajasthan-krishi-yantra-subsidy/"
];

const THRESHOLDS = {
  LCP: [2500, 4000, "ms"],
  INP: [200, 500, "ms"],
  CLS: [0.1, 0.25, ""]
};

function rate(metric, value) {
  if (value === null || value === undefined) return "n/a";
  const [good, ni] = THRESHOLDS[metric];
  if (value <= good) return "GOOD";
  if (value <= ni) return "NEEDS_IMPROVEMENT";
  return "POOR";
}

async function checkCrux(origin) {
  if (!API_KEY) return { skipped: true, reason: "Set PSI_API_KEY or GOOGLE_API_KEY to query CrUX API directly." };
  const res = await fetch(`https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=${encodeURIComponent(API_KEY)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ origin }),
    signal: AbortSignal.timeout(15000)
  });
  if (res.status === 404) return { noData: true, reason: "Origin not yet eligible for Chrome UX Report field data (low real-user traffic)." };
  if (!res.ok) return { error: `CrUX HTTP ${res.status}` };
  const data = await res.json();
  const m = data.record?.metrics || {};
  return {
    lcpMs: m.largest_contentful_paint?.percentiles?.p75 ?? null,
    inpMs: m.interaction_to_next_paint?.percentiles?.p75 ?? null,
    cls: m.cumulative_layout_shift?.percentiles?.p75 !== undefined ? Number(m.cumulative_layout_shift.percentiles.p75) : null
  };
}

async function checkPsi(url, strategy) {
  const qs = new URLSearchParams({ url, strategy });
  qs.append("category", "performance");
  qs.append("category", "seo");
  qs.append("category", "accessibility");
  if (API_KEY) qs.set("key", API_KEY);
  const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${qs.toString()}`, {
    signal: AbortSignal.timeout(60000)
  });
  if (res.status === 429) {
    return {
      rateLimited: true,
      reason: "HTTP 429 quota exceeded. Set PSI_API_KEY (or GOOGLE_API_KEY) from Google Cloud Console."
    };
  }
  if (!res.ok) return { error: `PSI HTTP ${res.status}` };
  const data = await res.json();
  const cats = data.lighthouseResult?.categories || {};
  const field = data.loadingExperience?.metrics || {};
  const audits = data.lighthouseResult?.audits || {};
  return {
    scores: {
      perf: cats.performance?.score != null ? Math.round(cats.performance.score * 100) : null,
      seo: cats.seo?.score != null ? Math.round(cats.seo.score * 100) : null,
      a11y: cats.accessibility?.score != null ? Math.round(cats.accessibility.score * 100) : null
    },
    field: {
      lcpMs: field.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? null,
      inpMs: field.INTERACTION_TO_NEXT_PAINT?.percentile ?? null,
      cls: field.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile != null ? field.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100 : null
    },
    lab: {
      lcpMs: audits["largest-contentful-paint"]?.numericValue != null ? Math.round(audits["largest-contentful-paint"].numericValue) : null,
      tbtMs: audits["total-blocking-time"]?.numericValue != null ? Math.round(audits["total-blocking-time"].numericValue) : null,
      cls: audits["cumulative-layout-shift"]?.numericValue != null ? Number(audits["cumulative-layout-shift"].numericValue.toFixed(3)) : null
    }
  };
}

async function main() {
  console.log(`CrUX origin check: ${SITE_URL}`);
  const crux = await checkCrux(SITE_URL);
  if (crux.skipped || crux.noData || crux.error) {
    console.log(`  ${crux.reason || crux.error}`);
  } else {
    console.log(`  Field p75 LCP=${crux.lcpMs}ms (${rate("LCP", crux.lcpMs)}), INP=${crux.inpMs}ms (${rate("INP", crux.inpMs)}), CLS=${crux.cls} (${rate("CLS", crux.cls)})`);
  }

  for (const p of SAMPLE_PATHS) {
    const url = SITE_URL + p;
    for (const strategy of STRATEGIES) {
      const r = await checkPsi(url, strategy);
      if (r.rateLimited) {
        console.log(`PSI ${strategy} ${p}: ${r.reason}`);
        if (!API_KEY) {
          console.log("Stopping further unauthenticated PSI requests cleanly. Provide PSI_API_KEY=<key> and re-run.");
          return;
        }
      } else if (r.error) {
        console.log(`PSI ${strategy} ${p}: ${r.error}`);
      } else {
        console.log(`PSI ${strategy} ${p}: Perf=${r.scores.perf} SEO=${r.scores.seo} A11y=${r.scores.a11y} | Lab LCP=${r.lab.lcpMs}ms TBT=${r.lab.tbtMs}ms CLS=${r.lab.cls} | Field LCP=${r.field.lcpMs ?? "n/a"} INP=${r.field.inpMs ?? "n/a"} CLS=${r.field.cls ?? "n/a"}`);
      }
    }
  }
}

main().catch(err => {
  console.error("PSI/CrUX check error:", err.message);
  process.exitCode = 1;
});

# Website test and measurement tools

These scripts check the website before and after every change. They only read the
repository (and, for some checks, the live site). They never change website files
and are not loaded by any page.

| Script | What it checks | Needs |
|---|---|---|
| `build-check.mjs` | Runs the build like the GitHub workflow in a temporary copy and lists every generated file that differs from the committed one. | Node |
| `url-inventory.mjs` | Lists every public URL (sitemap, pages, generated pages, links, data files) and checks it locally and on the live site. | Node, Playwright |
| `smoke.mjs` | Existing behaviour at 390 px and 1280 px: navigation, language switch, search, catalogue filter, product pages, blog, Astawan, carousels, pop-up, phone/WhatsApp links. | Node, Playwright |
| `seo-snapshot.mjs` | Titles, descriptions, canonicals, Open Graph, JSON-LD, headings and images per page, with and without JavaScript. | Node, Playwright |
| `a11y-baseline.mjs` | Automated accessibility rules (axe-core, WCAG 2.1 A/AA) in English and Hindi. | Node, Playwright, axe-core |
| `cls-check.mjs` | Layout shift measured directly in the browser, 5 loads per page, live and local; `--throttle` adds slow-4G and a 4× slower CPU. | Node, Playwright |
| `perf-baseline.mjs` | Lighthouse lab measurements (mobile), live and local. | Node, Lighthouse |
| `ci-concurrency-test.mjs` | Runs the workflow's build-and-commit script against a throwaway local Git remote, with simulated Pages CMS saves landing during the build. Checks that no edit or generated output is lost, that broken content publishes nothing, and that only generated files are committed. | Node, Git |
| `deps-report.mjs` | Which files reference each asset, data file and script, missing files, and byte-identical duplicates. | Node |

## Running

```sh
node tests/build-check.mjs
node tests/url-inventory.mjs            # add --no-live to skip the live-site check
node tests/smoke.mjs                    # --viewport mobile|desktop|both
node tests/seo-snapshot.mjs
node tests/deps-report.mjs
node tests/ci-concurrency-test.mjs     # ONLY=3,4 runs selected scenarios
node tests/cls-check.mjs                # add --throttle --out tests/baseline/cls-throttled.json

# Lighthouse and axe are installed outside the website, in any folder:
mkdir -p /tmp/test-tools && (cd /tmp/test-tools && npm init -y && npm i lighthouse@12 axe-core@4)
TEST_TOOLS_DIR=/tmp/test-tools node tests/a11y-baseline.mjs
TEST_TOOLS_DIR=/tmp/test-tools node tests/perf-baseline.mjs --target both --runs 3
```

Playwright must be available to `require("playwright")`. `CHROME_PATH` overrides the
Chromium binary used by Lighthouse.

## Notes

- Local runs serve the repository like GitHub Pages and **block every third-party
  request**. Supabase reviews, Turnstile, Google Apps Script forms, YouTube and maps
  are not exercised locally.
- Lighthouse results are **lab** data from one machine, not real-user (field) data.
  Interaction to Next Paint cannot be measured in a lab page load; Total Blocking
  Time is shown as its lab stand-in.
- Results from Phase 0 are stored in `tests/baseline/`. Later phases compare against them.

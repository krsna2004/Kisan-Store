# Build pipeline

How a Pages CMS save becomes an updated website.

```
Pages CMS save ──► commit on the branch ──► GitHub Actions "Build Content Indexes, Product Pages and Sitemap"
                                              1. workflow safety check
                                              2. scripts/ci/commit-generated.sh
                                                   ├─ start from the newest commit on the branch
                                                   ├─ node scripts/build.mjs
                                                   │    ├─ content check: any ERROR stops the build before anything is written; warnings and stale pages are reported
                                                   │    ├─ apply-settings.mjs        → business details, homepage texts and page titles on hand-written pages and scripts
                                                   │    ├─ build-images.mjs          → smaller WebP versions of published photos (assets/resized/; needs npm ci)
                                                   │    ├─ build-products-json.mjs   → content/products.json from content/products/, categories/, brands/
                                                   │    ├─ build-chatgpt-feed.mjs    → feeds/chatgpt-products.csv + report (adapter: scripts/integrations/; see feeds/README.md)
                                                   │    ├─ build-blog-index.mjs      → update and gallery indexes
                                                   │    ├─ build-blog-pages.mjs      → blog/<slug>/, blog/index.html, blog.html list, blog-post.html forwarder, blog-index.json
                                                   │    ├─ build-product-catalog.mjs → products-index.json, product-pages/
                                                   │    ├─ build-catalogue-page.mjs  → first page of catalogue cards in products.html
                                                   │    ├─ build-product-pages.mjs   → products/<slug>/, products/category/<slug>/, products/index.html
                                                   │    ├─ build-astawan-pages.mjs   → astawan/<slug>/, astawan/index.html, astawan-index.json
                                                   │    ├─ build-brands-index.mjs    → brands.json (from the Brands list)
                                                   │    ├─ build-homepage.mjs        → homepage carousels and announcement banner (docs/homepage.md)
                                                   │    ├─ build-hindi-pages.mjs     → hi/... static Hindi pages + reciprocal hreflang tags
                                                   │    ├─ build-sitemap.mjs         → sitemap.xml (with image titles + xhtml:link hreflang) and robots.txt
                                                   │    ├─ build-feed.mjs            → feed.xml (Atom 1.0 feed of published articles)
                                                   │    ├─ build-llms.mjs            → llms.txt and llms-full.txt (AI overview & full knowledge base)
                                                   │    ├─ check-cms-coverage.mjs    → stops the build if a CMS entry is unused or content/ has unmanaged files
                                                   │    └─ build-health-report.mjs   → content/reports/health.json (Pages CMS "Website Health")
                                                   ├─ stage only the generated paths (fails if anything else changed)
                                                   └─ commit and push; on main in GitHub Actions, pings IndexNow for changed URLs
                                            ──► on "main" only: GitHub Pages deploys the result
```

## Guarantees

| Risk | Protection | Tested by |
|---|---|---|
| Two builds at once overwrite each other | `concurrency` group per branch with `cancel-in-progress: false`: builds queue, a running build is never cancelled | `scripts/ci/check-workflow.mjs` |
| A CMS save during a build is lost or left un-built | Every attempt resets to the newest branch commit and rebuilds; the push only succeeds on top of the newest commit | `tests/ci-concurrency-test.mjs` scenarios 3 and 4 |
| The bot's own commit starts the workflow again (loop) | The push uses the built-in `GITHUB_TOKEN`; GitHub does not start workflows for pushes made with it | `scripts/ci/check-workflow.mjs` fails on any other token, secret or deploy key |
| A generator bug commits changes to content or code | `scripts/ci/stage-generated.mjs` stages only `scripts/lib/generated-paths.mjs` and fails if anything else changed | scenario 8 |
| Broken content publishes a broken site (missing image, duplicate address, missing reference, invalid file) | A failing build step stops the run; nothing is committed | scenario 5 |
| Pages CMS saves an empty list file | Empty `products.json` means "no products"; the build continues | scenario 7 |
| Deleted products/articles stay in the sitemap | The sitemap is rebuilt from current content on every build | scenario 6 |
| An article is published with a missing category/author, a duplicate web address, or (Astawan) an official notice without a source link | The page builders stop with a plain message; nothing is committed (see `docs/articles.md`) | `tests/articles-test.mjs` |
| Deleted products/articles stay online | Reported as `STALE PAGE` in the build log and job summary. **Not deleted**: removal needs approval | scenarios 6 and 7 |
| Business details differ between pages | Header, footer, contact elements, structured data and scripts are all rendered from `content/settings/` (see `docs/settings.md`) | `tests/settings-test.mjs`, scenario 10 |
| Expired store updates stay visible | Daily scheduled build (00:41 UTC = 06:11 IST) on `main` | after merge only (GitHub runs schedules on the default branch) |

## Timing

A CMS save normally appears on the live site after the build (about 1 minute) plus the GitHub Pages
deployment (about 1 minute). GitHub Pages also tells browsers to cache pages for up to 10 minutes.

## Local use

```sh
node scripts/build.mjs                 # full build, same as the workflow
node scripts/validate-content.mjs      # full list of content warnings
node tests/build-check.mjs             # build a clean copy and compare with the committed files
node tests/ci-concurrency-test.mjs     # simulate CMS saves during builds (local throwaway remote)
```

Running a single generator (for example `node scripts/build-product-pages.mjs`) still works, but it no
longer updates `sitemap.xml`. Use `node scripts/build.mjs` so that everything stays consistent.

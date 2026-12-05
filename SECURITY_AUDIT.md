# The Kisan Store: Security, Vulnerability and Functional Audit

**Target:** https://thekisanstore.in · **Repository:** krsna2004/Kisan-Store (`main` @ `5cdea14`, 2 Dec 2026)
**Assessment date:** 5 December 2026 · **Type:** white-box source review + passive, non-destructive production checks
**Status:** audit only. No project file was modified apart from adding this report.

> **Handling note.** The repository is **public**, and GitHub Pages serves every committed file, so this report becomes readable at `https://thekisanstore.in/SECURITY_AUDIT.md` once it reaches `main`. It names weaknesses that are not fixed yet. It contains no secret values. Even so, keep it off `main` until at least the High and Medium items are fixed (see §I).

---

## A. Executive summary

**Overall posture: good for a static site, with weak spots in the services around it.**

The website is static HTML, CSS and JavaScript on GitHub Pages. It has no server code, no database queries in the site itself and no server-side templating. Its own code is unusually defensive:
- Every client-side `innerHTML` sink escapes CMS data.
- The build-time Markdown renderer escapes raw HTML and drops `javascript:` and `data:` URLs.
- The build may write only an allow-listed set of paths.
- The only CDN script carries Subresource Integrity (SRI).
- No secrets were found anywhere in the Git history.

The realistic risk is in the **services the site depends on** and in **who can push to `main`**:

| # | Main risk | Severity | Status |
|---|---|---|---|
| 1 | The review back end (Supabase) allows **public account sign-up**. If its row-level security (RLS) only checks "is signed in", any stranger can approve, reject or edit reviews. | **High (if RLS is weak)** / Medium (confirmed part) | Sign-up enabled: **confirmed**. RLS policies: **not verifiable** (not in repo) |
| 2 | **Production integrity:** public repo, **`main` has no branch protection** (confirmed), and Pages CMS and the CI bot commit straight to production. One compromised GitHub account or OAuth session can deface the site or inject script that steals the review-admin session. | Medium | Confirmed |
| 3 | The **enquiry and trade-partner forms** post personal data to public Google Apps Script URLs with no server-side bot protection. The honeypot does nothing against direct POSTs. Spam, sheet flooding and spreadsheet formula injection are possible. | Medium | Client side confirmed; Apps Script code not available |
| 4 | **No HTTP security headers** (CSP, HSTS, frame-ancestors). This is a GitHub Pages limitation. The admin page can be framed, and nothing contains script injection if it ever happens. | Low | Confirmed |
| 5 | **Email spoofing of the domain:** no SPF record, no null MX, DMARC only `quarantine`. | Low | Confirmed |

No Critical findings. No confirmed XSS, injection, secret leak or authentication bypass in the code in this repository.

---

## B. Architecture and attack surface

### B.1 Technology inventory (verified)

| Layer | Implementation | Evidence |
|---|---|---|
| Hosting | GitHub Pages (Fastly CDN), custom domain via `CNAME`. Jekyll is on by default, so dot-files are not published. | `server: GitHub.com`; `.pages.yml` returns 404; no `.nojekyll` |
| DNS | GoDaddy (`ns73/74.domaincontrol.com`). Apex A records point to GitHub Pages; `www` is a CNAME to `krsna2004.github.io` | DNS-over-HTTPS lookups |
| TLS / HTTPS | HTTP → HTTPS 301. **No HSTS header.** | `curl -I` |
| Front end | Hand-written HTML plus vanilla JS (no framework, **no runtime npm packages**) | `package.json` |
| Build | Node 22 scripts (`scripts/build.mjs`). Generates product, blog and Astawan pages, JSON indexes, sitemap, `robots.txt`, `llms.txt` and resized images (`sharp` 0.35.5, the only dependency) | `scripts/`, `package-lock.json` |
| CI/CD | `build-blog-index.yml`: on push to `main`, a manual run or a daily cron, it builds and **pushes to the same branch with `contents: write`**. `site-check.yml` is read-only. | `.github/workflows/` |
| CMS | Pages CMS (`.pages.yml`, 2,206 lines). Commits through GitHub OAuth / GitHub App straight to the branch. Two "actions" buttons dispatch the workflows. | `.pages.yml` |
| Reviews | Supabase (Postgres + PostgREST + Auth), project `iimyfrdnllssrrhrmzvs`. Public reads use the publishable key; submissions go through a Cloudflare Worker with Turnstile; moderation uses `admin-reviews.html` (email/password plus the `is_review_admin()` RPC). | `supabase-config.js`, `reviews.js`, `admin-reviews.html` |
| Lead forms | Google Apps Script web apps (2 URLs), POSTed with `mode: "no-cors"` | `contact.js`, `customer-popup.js`, `trade-partners.js` |
| Third parties | Cloudflare Turnstile, jsDelivr (Supabase JS, pinned with SRI), YouTube-nocookie embeds, Unsplash hotlinked images, wa.me / Instagram / Google Maps links | grep of `*.html`, `*.js` |
| Data at rest | Git repo (content JSON), Supabase `reviews` table, Google Sheets (enquiries, partner registrations), browser `localStorage` (language choice; Supabase admin session) | code |

### B.2 Public routes (23 in the sitemap, plus others)

- **Pages:** `/`, `/products.html` (also `/products/` with a canonical to `products.html`), `/trade-partners.html`, `/blog.html`, `/astawan/` (`/astawan.html` is the template, canonical to `/astawan/`), `/media.html`, `/updates.html`, `/contact.html`, `/reviews.html`, `/privacy.html`
- **Generated pages:** `/products/<slug>/` (9), `/blog/<slug>/` (4), `/astawan/<slug>/` (1)
- **Templates and admin:** `/blog-post.html` (noindex), **`/admin-reviews.html`** (noindex, but public and linked from nowhere)
- **Data:** `/content/*-index.json`, `/content/products.json`, `/content/product-pages/page-1.json`, `/content/brands.json`, `/content/reports/health.json`
- **Repository files served as-is:** `/package.json`, `/package-lock.json`, `/docs/*.md`, `/tests/*`, `/scripts/*`, `/CODEBASE_AUDIT_REPORT.md`, `/llms.txt`

### B.3 Interactive components and trust boundaries

| Component | Input | Goes to | Server-side control |
|---|---|---|---|
| Site search (header) | Free text | Client-only, over static pages and JSON | n/a (verified XSS-safe) |
| Catalogue search and category filter | Free text, menu | Client-only | n/a (verified XSS-safe) |
| Blog / Astawan / Gallery filters | Free text, menu | Client-only | n/a |
| Language switch EN/HI | Button | `localStorage` key `kisan-hardware-language` | n/a |
| Contact enquiry form | name, phone, locality, product, consents | Apps Script #1 | **Unknown** (Apps Script not in repo) |
| Enquiry popup (home, reviews, after 9 s) | Same fields | Apps Script #1 | **Unknown** |
| Trade-partner form | name, phone, programme, trade, location, message | Apps Script #2, then WhatsApp | **Unknown** |
| Review form | name, location, rating, text, Turnstile token | Cloudflare Worker, then Supabase | Worker refuses a plain GET with 403; code not in repo |
| Review display | n/a | Supabase REST `status=eq.approved` | RLS (anonymous read of non-approved rows returned `[]`) |
| Review admin | email, password | Supabase Auth, then `reviews` UPDATE | **RLS (not verifiable)** |
| Pages CMS | All content, media uploads | GitHub commits to `main` | GitHub permissions |

---

## C. Vulnerability register

Status key: **C** = confirmed by evidence · **P** = potential (depends on configuration outside this repo; must be checked) · **I** = informational or hardening.

| ID | Finding | Severity | Status | Affected component | Evidence | Recommended fix |
|---|---|---|---|---|---|---|
| KS-01 | Public sign-up enabled on the Supabase project that guards review moderation. Moderation safety rests entirely on RLS, which is not in the repo. | **High** if UPDATE RLS is not admin-only; otherwise Medium | C (sign-up) / P (RLS) | Supabase Auth; `reviews` table; `admin-reviews.html` | `GET /auth/v1/settings` → `"disable_signup":false`, `"email":true` | Disable sign-ups. Make every write policy on `reviews` require `is_review_admin()`. Enable MFA (§D KS-01). |
| KS-02 | Production integrity: `main` unprotected; CMS and CI write straight to production; CI with a write token runs npm install scripts and tag-pinned actions | Medium | C | GitHub repo, `.github/workflows/build-blog-index.yml` | `GET /repos/.../branches/main/protection` → 404 "Branch not protected"; repo `visibility: public` | 2FA on every account. Minimum collaborators. Restrict Pages CMS access. Pin actions to SHAs. Use `npm ci --ignore-scripts` where possible. |
| KS-03 | Lead forms: no server-side bot protection, the honeypot is defeated by design, possible spreadsheet formula injection, PII flows to Google Sheets | Medium | C (client) / P (server) | `contact.js`, `customer-popup.js`, `trade-partners.js`, 2 Apps Script web apps | Clients always send `website=""`; no captcha or token; `no-cors` POST | Add a Turnstile check in Apps Script (or move to the existing Worker). Rate limit. Prefix values that start with `= + - @` with `'`. Lock down sheet sharing. |
| KS-04 | Missing security headers (CSP, HSTS, X-Frame-Options/frame-ancestors, Referrer-Policy, Permissions-Policy); admin page can be framed | Low | C | Whole site (GitHub Pages) | Response headers in §D KS-04 | Add a `<meta>` CSP and referrer policy. Add frame-busting to the admin page. Long term: put Cloudflare in front for real headers. |
| KS-05 | Supabase admin session is kept in `localStorage` on the same origin as all CMS content, so any future same-origin script injection becomes an admin takeover | Low | C (design) | `admin-reviews.html` | supabase-js default storage; one origin for everything | Move the admin page to a separate origin (subdomain or Supabase-hosted). Add a CSP. |
| KS-06 | CMS allows SVG upload for brand logos; SVG opened directly runs script in the site origin | Low | C (config), no SVG present now | `.pages.yml` `brand_logos.extensions` | `extensions: [png, jpg, jpeg, webp, svg]` | Remove `svg` from the list, or sanitise SVGs in the build. |
| KS-07 | Admin login is password-only, at a public, predictable URL | Low | C | `admin-reviews.html` | No MFA flow in code | Enable Supabase MFA (TOTP) and require AAL2 in RLS. Use a strong unique password. |
| KS-08 | Domain email spoofing: no SPF, no MX, DMARC `p=quarantine` | Low | C | DNS | TXT records: only google/apple verification; `_dmarc`: `p=quarantine` | `v=spf1 -all`; null MX `0 .`; DMARC `p=reject`. |
| KS-09 | No CAA record, no DNSSEC | Info | C | DNS | CAA query: no answer; `AD:false` | Add CAA `0 issue "letsencrypt.org"`. Enable DNSSEC at GoDaddy. |
| KS-10 | Internal files published on the production domain (docs, tests, scripts, previous audit report, health report) | Info | C | GitHub Pages | `/package.json`, `/docs/cms-guide.md`, `/CODEBASE_AUDIT_REPORT.md`, `/content/reports/health.json` → 200 | Add a Jekyll `_config.yml` `exclude:` list (no URL changes). |
| KS-11 | PostgREST error messages reveal whether a column exists (schema enumeration) | Info | C | Supabase REST | `select=email` → `42703 column reviews.email does not exist` | Accept, or expose a narrow view instead of the base table. |
| KS-12 | Client-visible endpoints and identifiers: publishable Supabase key, Turnstile site key, Apps Script URLs, Worker URL (the `workers.dev` subdomain shows the owner's personal account handle). None is a secret. | Info | C | `supabase-config.js`, `reviews.js`, forms | Gitleaks flagged `supabase-config.js:4` (`generic-api-key`): a **publishable** key, a false positive as a secret | Consider a custom Worker route (`api.thekisanstore.in`) to hide the personal handle. |
| KS-13 | CI shell interpolation `${{ github.ref_name }}` in `run:` | Info | C | `build-blog-index.yml` | `bash scripts/ci/commit-generated.sh "${{ github.ref_name }}"` | Pass it through `env:`. Not exploitable by outsiders (push to two named branches or dispatch by maintainers only). |
| KS-14 | Defence-in-depth gaps in URL handling for CMS-controlled data: the search index blocks only `javascript:`; Markdown `[x](/\host)` becomes a link browsers treat as `//host` | Info | C | `website-search.js:164`, `scripts/lib/markdown.mjs` `safeUrl` | Code review and fuzzing (§D) | Allow-list `http(s):` and paths starting with a single `/`. |

---

## D. Detailed findings

### KS-01: Review moderation depends on unverified RLS while public sign-up is open (High, conditional)

- **Description.** `admin-reviews.html` signs in with Supabase email/password. It then calls `rpc("is_review_admin")` and, if the answer is not `true`, signs out and hides the dashboard. That check is **cosmetic**, because it runs in the browser. The real control is the RLS policy on `public.reviews`. RLS policies are not in this repository. The project allows **anyone** to create an account (`disable_signup:false`; email confirmation is required, `mailer_autoconfirm:false`).
- **Affected.** Supabase project `iimyfrdnllssrrhrmzvs`: Auth settings, `reviews` table policies, `is_review_admin()`. Client: `admin-reviews.html` (`updateStatus()` does `update({status}).eq("id", id)`).
- **Evidence (passive, read-only, with the site's own public key).**
  - `GET /auth/v1/settings` → `{"disable_signup":false, "external":{"email":true,...}, "mailer_autoconfirm":false}`
  - `GET /rest/v1/reviews?select=status&status=neq.approved&limit=3` (anonymous) → `[]`. Anonymous visitors **cannot** read pending or rejected rows, so the anonymous SELECT policy is good (or there are currently no such rows).
  - `GET /rest/v1/` → 401 "Secret API key required". The OpenAPI schema is not exposed.
- **What could not be tested.** Creating an account and attempting an UPDATE would be an active write against production. It was deliberately **not** done.
- **Potential impact if UPDATE/INSERT/DELETE is granted to the `authenticated` role (a common Supabase mistake).** An attacker registers with any mailbox they control. They then:
  - approve fake or defamatory reviews and reject genuine ones;
  - rewrite `review_text` if column UPDATE is not restricted;
  - or delete reviews.

  Impact: reputation damage and loss of integrity of public content. With anonymous INSERT allowed, the Worker's Turnstile check is bypassed entirely.
- **Safe reproduction (run in a staging copy of the project, or by the owner in the Supabase SQL editor):**
  ```sql
  select policyname, cmd, roles, qual, with_check
  from pg_policies where schemaname = 'public' and tablename = 'reviews';
  select grantee, privilege_type from information_schema.role_table_grants
  where table_name = 'reviews' and grantee in ('anon','authenticated');
  select prosrc, prosecdef from pg_proc where proname = 'is_review_admin';
  ```
  It is vulnerable if any INSERT/UPDATE/DELETE policy for `authenticated` (or `public`) has `qual`/`with_check` that does not call `is_review_admin()` (e.g. `true`, or `auth.role() = 'authenticated'`).
- **Fix.**
  1. Authentication → Providers → Email: **turn off "Allow new users to sign up"**. Admins are invited manually.
  2. RLS:
     - `anon`: SELECT only `where status = 'approved'`, with no INSERT, UPDATE or DELETE. Inserts go only through the Worker using a server-side secret key, or through a `SECURITY DEFINER` function that validates input.
     - `authenticated`: UPDATE `using (public.is_review_admin()) with check (public.is_review_admin())`.
     - Revoke column UPDATE except `status`: `revoke update on reviews from authenticated; grant update(status) on reviews to authenticated;`.
  3. `is_review_admin()`:
     - must read from a table that users cannot write (e.g. `admin_users(user_id)`), never from `user_metadata`;
     - set `search_path = ''`;
     - use `SECURITY DEFINER` only if needed.
  4. Enable MFA (KS-07).
- **Verification.** Repeat the SQL above. From a non-admin test account in **staging**, `PATCH /rest/v1/reviews?id=eq.<id>` must return 0 rows or 401/403. `/auth/v1/settings` must show `"disable_signup":true`.
- **CVSS 4.0 (conditional case):** `AV:N/AC:L/AT:N/PR:L/UI:N/VC:N/VI:H/VA:N/SC:N/SI:N/SA:N`, High band. For the confirmed part alone (open sign-up, no integrity impact proven): Medium.

### KS-02: Production integrity of the GitHub-to-Pages pipeline (Medium)

- **Description.** Whatever lands on `main` is live within about a minute. Writes to `main` come from:
  - Pages CMS (GitHub OAuth / GitHub App acting as the editor);
  - the build bot (`GITHUB_TOKEN` with `contents: write`);
  - any collaborator.

  `main` has **no branch protection**, so there are no required reviews, no signed commits and no restriction on who pushes. The build job runs:
  - `npm ci`, which executes `sharp`'s install-time scripts, with a write-capable token in the checkout;
  - third-party actions pinned to mutable tags (`actions/checkout@v4`, `actions/setup-node@v4`).
- **Evidence.**
  - `gh api repos/krsna2004/Kisan-Store/branches/main/protection` → `404 Branch not protected`
  - `visibility: public`
  - The workflow file: `permissions: contents: write`, `npm ci --no-audit --no-fund`, `uses: actions/checkout@v4`
- **Impact.** Any one of the following gives full control of the site:
  - a phished or token-leaked GitHub account with write access;
  - a malicious Pages CMS session;
  - a compromised npm package in the `sharp` tree.

  Full control means defacement, SEO spam, or JavaScript that captures form PII or the Supabase admin session from `localStorage` (KS-05). No exploitation of the site itself is needed.
- **Mitigating controls already present (good):**
  - the build commits only allow-listed paths (`scripts/lib/generated-paths.mjs`) and fails otherwise;
  - CMS slugs are validated against a strict pattern;
  - `check-workflow.mjs` blocks PATs and deploy keys;
  - the lockfile pins exact versions with integrity hashes;
  - `npm audit` reports 0 known vulnerabilities.
- **Fix (no architecture change).**
  1. Enforce **2FA** on the owner account and every collaborator. Remove unused collaborators, deploy keys and OAuth apps (Settings → Applications).
  2. In the Pages CMS / GitHub App installation, restrict to **this repository only**. Review who has Pages CMS access.
  3. Add a ruleset on `main`: block force-push and deletion. Optionally restrict pushes to the owner, the Pages CMS app and `github-actions[bot]`.
  4. Pin actions to full commit SHAs. Turn on Dependabot for `github-actions` and `npm`.
  5. Split the CI job: run `npm ci` and the build in a job with `contents: read`, upload the output as an artifact, and push from a second minimal job. Alternatively, keep one job but run `npm ci --ignore-scripts` and then `npm rebuild sharp` (needs a test).
  6. Turn on GitHub secret scanning and push protection (free for public repos).
- **Verification.** Branch-protection or ruleset API returns rules. Workflow `uses:` lines contain 40-character SHAs. The Settings → Collaborators list is minimal.

### KS-03: Lead-capture forms: abuse, PII handling and spreadsheet injection (Medium)

- **Description.** Three forms POST URL-encoded data, without credentials, to two public Apps Script `/exec` URLs (`contact.js:5`, `customer-popup.js:4`, `trade-partners.js:7`). The flaws:
  - **Honeypot defeated.** The client returns early when the honeypot is filled, but always sends `website=""`. A server-side honeypot check therefore never sees a bot, and a direct POST simply omits the field.
  - **No bot protection.** There is no Turnstile token and no rate limit on the client side. Server-side checks are unknown.
  - **Formula injection risk.** Values are stored in Google Sheets. If the script uses `appendRow([...values])`, input starting with `=`, `+`, `-` or `@` is stored as a formula, e.g. `=HYPERLINK("https://phish","Call customer")`. The Apps Script source is not in the repo, so this is **potential**.
  - **Success always reported.** `no-cors` makes the response opaque, so the site reports success even if the script rejected or failed (also FB-05).
- **Impact.**
  - Junk flooding of the sheet; Apps Script quota exhaustion, so real leads are lost.
  - Phishing links planted in the sheet the owner works from.
  - Exposure of customers' names and phone numbers if the sheet is shared too widely.
- **Safe reproduction.** Do not POST to production. In a **copy** of the Apps Script bound to a test sheet:
  ```
  curl -X POST --data-urlencode 'customerName==HYPERLINK("https://example.com","x")' \
       --data 'phone=0000000000&locality=t&product=t&enquiryConsent=yes' '<TEST /exec URL>'
  ```
  Check whether the cell is evaluated as a formula.
- **Fix.**
  1. In Apps Script `doPost`:
     - reject requests with a non-empty `website` field;
     - enforce field lengths and the phone regex;
     - prefix any value that starts with `=` `+` `-` `@` (or a tab or CR) with `'`;
     - rate limit per phone number and per minute using `CacheService`.
  2. Add Turnstile to these forms, verified in Apps Script with `UrlFetchApp` to `siteverify` and a secret held in Script Properties. Alternatively, send the forms through the existing Cloudflare Worker, which already does Turnstile.
  3. Sheet sharing: owner only. Set a retention period; the privacy notice should state it.
- **Verification.** In the test copy, the formula payload is stored as text, a request with `website=x` is dropped, and a request without a valid Turnstile token is rejected.

### KS-04: No HTTP security headers (Low)

- **Evidence (`curl -I https://thekisanstore.in/`).**
  - Present: `cache-control: max-age=600`, `access-control-allow-origin: *`
  - Absent: `strict-transport-security`, `content-security-policy`, `x-frame-options`, `x-content-type-options`, `referrer-policy`, `permissions-policy`

  No `<meta http-equiv="Content-Security-Policy">` exists on any page (Playwright check of all 28 URLs). GitHub Pages cannot set custom headers.
- **Impact.**
  - No containment of script injection.
  - `admin-reviews.html` can be framed for click-jacking. Impact is limited to tricking a logged-in admin into clicking Approve or Reject.
  - No HSTS on first visit: SSL-stripping risk on hostile networks, partly reduced because `.in` has no HSTS preload by default.

  `ACAO: *` on static public files is harmless.
- **Fix (no URL or design change).**
  1. Add to every page's `<head>` through the shared layout (`scripts/site-layout.mjs`) a meta CSP. Tighten it later by moving inline `style=""` and `onerror` attributes into CSS/JS:
     ```
     default-src 'self'; script-src 'self' https://challenges.cloudflare.com https://cdn.jsdelivr.net;
     connect-src 'self' https://iimyfrdnllssrrhrmzvs.supabase.co https://*.workers.dev https://script.google.com https://script.googleusercontent.com;
     frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com; img-src 'self' data: https:;
     style-src 'self' 'unsafe-inline'; base-uri 'self'; form-action 'self'; object-src 'none'
     ```
     Note: the inline `onerror="this.hidden=true"` attributes need `'unsafe-hashes'` or a JS replacement, and a meta CSP cannot set `frame-ancestors`.
  2. Add `<meta name="referrer" content="strict-origin-when-cross-origin">`.
  3. On `admin-reviews.html`, add `if (top !== self) top.location = self.location;` and render the login form only when not framed.
  4. Long term: put the domain behind Cloudflare (free plan, orange-cloud proxy to GitHub Pages). Add real headers with Transform Rules: HSTS (`max-age=31536000; includeSubDomains`), `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- **Verification.** `curl -I` shows the headers. Browser devtools show no CSP violations on every page in EN and HI.

### KS-05: Admin session token in `localStorage` on the shared origin (Low)

- supabase-js keeps the access and refresh token in `localStorage` under `sb-<project>-auth-token`. All CMS-rendered content, every page and any future third-party script share the `https://thekisanstore.in` origin. Any same-origin script execution can read the token and act as a review admin: through KS-02, KS-06, or a future XSS regression.
- **Fix.** Serve the admin page from a separate origin (e.g. `admin.thekisanstore.in` on a separate Pages repo or Cloudflare Pages), or use the Supabase dashboard for moderation. Add a CSP (KS-04). Keep JWT expiry short (Auth settings).

### KS-06: SVG accepted for brand logos (Low)

- `.pages.yml` `brand_logos` → `extensions: [png, jpg, jpeg, webp, svg]`. An SVG containing `<script>` that is opened directly at `/assets/brands/x.svg` executes in the site origin. Used through `<img>`, it is inert. It needs CMS access, but CMS access is broader than review-admin access, so this is an escalation path. No SVG is present today (`assets/brands/` holds 8 PNGs).
- **Fix.** Remove `svg`, or reject SVG files that contain `<script`, `on*=`, `javascript:` or `<foreignObject` in `scripts/validate-content.mjs`.

### KS-07: Password-only admin authentication (Low)

- The admin login is email and password only. Supabase applies default auth rate limits, so brute force is slow but not impossible. Credential stuffing works if the password is reused.
- **Fix.** Enable TOTP MFA in Supabase and add an MFA step to `admin-reviews.html`. Require `auth.jwt()->>'aal' = 'aal2'` in the admin RLS policies.

### KS-08 / KS-09: DNS email and certificate hardening (Low / Info)

- **Evidence.**
  - Apex TXT holds only `google-site-verification` and `apple-domain-verification`. **No SPF.**
  - No MX record.
  - `_dmarc`: `v=DMARC1; p=quarantine; ...`
  - No CAA record.
  - DNS answers are not DNSSEC-validated (`AD:false`).
- **Impact.** Attackers can send mail "from" `@thekisanstore.in` to customers and suppliers. DMARC quarantine reduces delivery but does not prevent it.
- **Fix.**
  - TXT `v=spf1 -all`
  - MX `0 .` (null MX, RFC 7505)
  - DMARC `p=reject; sp=reject`
  - CAA `0 issue "letsencrypt.org"` (GitHub Pages uses Let's Encrypt)
  - Enable DNSSEC at GoDaddy
  - Lock the domain at the registrar and enable 2FA on the GoDaddy account. Domain hijack is the cheapest full-site takeover.

### KS-10 to KS-14: Informational

- **KS-10.** Internal files are served publicly. The repo is already public, so the extra exposure is small. Excluding them reduces noise and stops this report from appearing on the production domain:
  ```yaml
  # _config.yml
  exclude: [docs, tests, scripts, package.json, package-lock.json, CODEBASE_AUDIT_REPORT.md, SECURITY_AUDIT.md, node_modules]
  ```
  Verify first that no page links to these paths; none do today.
- **KS-11.** PostgREST reports unknown columns (`42703`). That is standard behaviour and low value to an attacker, because the table holds only public review fields.
- **KS-12.** Publishable keys are designed to be public. Security depends on RLS (KS-01). The Turnstile *site* key is public by design; the *secret* key must live only in the Worker.
- **KS-13.** Use `env: { BRANCH: ${{ github.ref_name }} }` and `"$BRANCH"`.
- **KS-14.** In `website-search.js:164`, replace the `javascript:` deny-list with an allow-list: `/^(\/(?!\/|\\)|https?:\/\/)/i`. In `markdown.mjs` `safeUrl`, treat `/\` and `\\` prefixes as external or reject them.

### Positive controls verified (no finding)

| Area | Result |
|---|---|
| DOM XSS | All 30+ `innerHTML` sinks in `astawan.js`, `blog.js`, `home.js`, `media.js`, `products-catalog.js`, `updates.js` and `website-search.js` escape data. `srcset` values pass an allow-list regex. Reviews are rendered with `textContent`. |
| Live XSS probes | `<img src=x onerror=…>` in the catalogue search and `"><svg onload=…>` in site search were not injected (Playwright). |
| Markdown renderer | 14 hostile inputs (`javascript:`, tab/newline-split schemes, `data:`, raw `<script>`, attribute break-out, table-cell HTML) were all neutralised. One functional defect: FB-07. 65/65 of the project's own Markdown tests pass. |
| Build-time injection | Settings values are HTML-escaped. JSON-LD escapes `<`. The hero link is restricted to a select list. Slugs are validated against `SLUG_PATTERN`. `execFileSync` is used without a shell. |
| Path traversal | The build writes only `GENERATED_PATHS`. `home.js` rejects image paths with `..`, scheme or leading `/`. |
| Secrets | Gitleaks v8.21.2 over the full history (94 commits): 1 hit, the publishable key (false positive). No `service_role`, `sb_secret_`, JWT, PAT, Turnstile secret or private key in any revision. |
| Dependencies | `npm audit`: 0 vulnerabilities (32 packages, all `sharp` and its prebuilt binaries). The site ships no npm code to browsers. |
| Third-party script | Supabase JS is pinned (`@2.118.0`) with SRI `sha384` and `crossorigin`. |
| Supabase exposure | No anonymous read of unapproved reviews. OpenAPI schema hidden. No email or IP columns on `reviews`. |
| Worker | A plain GET is refused with 403. |
| Links | `target="_blank"` links all carry `rel="noopener noreferrer"`. The WhatsApp tab nulls `opener`. |
| HTTPS | HTTP → HTTPS 301. No mixed content (`http://` asset references: 0). |

---

## E. Functional bug register

| ID | Bug | Severity | Where | Evidence | Fix |
|---|---|---|---|---|---|
| FB-01 | Homepage product carousels show **raw Markdown** and cut text mid-word | Medium (visible on the homepage) | `scripts/build-homepage.mjs:28` (`safeText` = `slice(0,n)`); `home.js` `productCard()` | Card text: "## Astral Vega Quick Instant Adhesive – Fast Bonding Glue…"; Fasteners card ends "Suitable for construction work, furniture ass" (`index.html:250–266`) | Strip Markdown to plain text (reuse `markdown.mjs`, then strip tags) and cut at a word boundary with "…". |
| FB-02 | **Privacy notice is English-only** in Hindi mode | Medium (legal clarity for Hindi-reading customers) | `privacy.html` | Hindi mode: 0 Devanagari characters in `<main>` (Playwright) | Add a Hindi translation (`data-hi`, or a second block with `data-language-content="hi"`). |
| FB-03 | Hindi mode is incomplete in several places | Low | `astawan/index.html:98+` (topic cards have no `data-hi`); `content/settings/homepage.json` (brand subtitle Hindi = English text); `reviews.js:185`, `reviews-page.js:486,636` (error and summary strings English only); `<title>`/meta description never switched | Playwright: English words remain after switching (e.g. "Send local update", "Trusted brands available at Kisan Store") | Add `data-hi` and Hindi CMS values. Use `isHindi()` in the review scripts. Optionally switch `document.title`. |
| FB-04 | Language is client-only, with **no URL for Hindi** | Low (UX), Medium (SEO) | `script.js` (localStorage) | Refresh keeps the language (OK), but a shared link always opens in English unless the visitor chose Hindi before. 0 `hreflang` tags on 28 pages. | Long term: `/hi/` pages generated at build time with `hreflang`. Short term: support `?lang=hi`. |
| FB-05 | Enquiry forms always report success | Medium (lost leads go unnoticed) | `contact.js`, `customer-popup.js` | `no-cors` gives an opaque response; success is shown whenever the network call does not throw | Have Apps Script return JSON with CORS (`ContentService` with a `text/plain` POST avoids preflight) and check `ok`. |
| FB-06 | No custom 404 page | Low | site root | `/does-not-exist` → GitHub's generic 404 with no navigation | Add `404.html` from the shared layout (GitHub Pages serves it automatically). |
| FB-07 | Markdown emphasis is applied inside link URLs | Low | `scripts/lib/markdown.mjs` `renderInline` | `[x](https://a.com/**b**_c_)` → `href="https://a.com/<strong>b</strong><em>c</em>"` | Store links as placeholders (like code spans) before the emphasis pass. |
| FB-08 | Content gaps flagged by the site's own health report | Low | Pages CMS content | `content/reports/health.json`: 20 warnings. Valve, High Pressure Shower and Water Tank lack alt text, SEO title and meta description. Blog "how to choose the right plumbing path" has a lowercase title and missing SEO fields. One Hindi article is under a quarter of the English length. Homepage promotion carousel has no slides. Map coordinates unset. | Fill in through Pages CMS. |
| FB-09 | Two Unsplash images hotlinked on Trade Partners | Low | `trade-partners.html:127,131` | External `images.unsplash.com` URLs | Download into `assets/images` (check the licence) so the page does not depend on a third party or leak visitor referrers. |

**Verified working:** all 23 sitemap URLs plus the other pages return 200 with exactly one `<h1>`. No broken internal links or images were found by the crawler. Other checks that passed:
- No horizontal overflow at 375 px or 1366 px on 13 key pages.
- Language persists across reload.
- Catalogue search works in English and Hindi ("pipe" and "पाइप" both return 8 results) and shows the empty state.
- Site search returns results.
- Duplicate URLs (`/products/`, `/astawan.html`) carry correct canonicals.
- The build is reproducible: a clean rebuild produced zero diff.
- The project tests pass: markdown 65/65, articles 9/9, settings 4/4, homepage 10/10, catalogue 8/8, SEO extras 9/9, images 5/5, CMS config, article SEO (671 checks), content integrity (97 checks).

The console errors seen during testing (reviews failing to load, `supabase` undefined on the admin page) were caused by the **test sandbox blocking third-party hosts**, not by site bugs.

---

## F. Performance and SEO assessment

### F.1 Lighthouse 12 (mobile emulation, lab)

Third-party hosts (Supabase, Turnstile, jsDelivr) were unreachable from the test environment, so real-world numbers will be somewhat worse on the homepage and reviews page.

| Page | Perf | A11y | Best practices | SEO | LCP | CLS | TBT | Weight |
|---|---|---|---|---|---|---|---|---|
| `/` | 100 | 100 | 96 | 100 | 1.6 s | 0 | 50 ms | 475 KiB |
| `/products.html` | 100 | 100 | 100 | 100 | 1.1 s | 0.001 | 50 ms | 146 KiB |
| `/blog/upvc-vs-cpvc-vs-pvc-pipes/` | 100 | 100 | 100 | 100 | 1.4 s | 0 | 50 ms | 112 KiB |

INP cannot be measured in a lab run. TBT of 50 ms and max-potential-FID of 250–300 ms suggest good responsiveness. Check field data in Search Console → Core Web Vitals.

**Improvement opportunities:**
1. **Caching.** GitHub Pages serves everything with `max-age=600` (Lighthouse: 27 resources, ~388 KiB of potential cache savings on the homepage). Add fingerprinted filenames plus a CDN with long `immutable` caching (the Cloudflare option in KS-04).
2. **Homepage images.** About 309 KiB of image-delivery savings. Add `srcset` for the owner portrait (`owner.webp` 70 KiB; the `owner.png` fallback is 741 KiB, now only for non-WebP browsers). Use AVIF/WebP for the remaining JPGs.
3. **Minor.** 3 KiB unminified CSS; gzip is already on.

### F.2 SEO

- **Good.** Every indexable page has a unique `<title>`, a meta description, a canonical, Open Graph tags and one `<h1>`. JSON-LD is present: `HardwareStore` + `WebSite` on the homepage; `Product` + `BreadcrumbList` on product pages; `BlogPosting` + `Breadcrumb` + `Person` on articles. The sitemap includes image entries. `robots.txt` points to the sitemap. `llms.txt` is present.
- **Issues:**
  1. **Hindi content is invisible to search engines** (FB-04): no Hindi URLs and no `hreflang`. This is the largest SEO gap for a Hindi-speaking local market.
  2. **`Product` schema has no `offers`, `review` or `aggregateRating`.** Google flags this as invalid for Product rich results. Either add `offers` (price/availability) or drop `Product` in favour of a plain `WebPage` with `about`.
  3. Three products and one article have no SEO title or description (FB-08), so they fall back to generic text.
  4. Only 5 of 23 sitemap URLs carry `<lastmod>`. Add it for all generated pages.
  5. The `/astawan.html` template is indexable (`index, follow`), with a canonical to `/astawan/`. Make it `noindex` like `blog-post.html`.
  6. `privacy.html` has no Open Graph tags. This is minor.

### F.3 Accessibility

Lighthouse accessibility scores 100 on all three pages. The repo's own axe baseline reports 0 violations (Phase 9.1). The language button follows WCAG 2.5.3 ("label in name"). The popup and dialogs trap focus and close on Escape. Not covered by automation: screen-reader testing on real devices.

---

## G. Dependency and secret audit

| Item | Result |
|---|---|
| Runtime dependencies shipped to browsers | **None** (vanilla JS) |
| Build dependency | `sharp@0.35.5` and 31 optional/transitive packages (`@img/*`, `@emnapi/runtime`, `detect-libc`, `semver`) |
| `npm audit` (5 Dec 2026) | 0 info, 0 low, 0 moderate, 0 high, 0 critical |
| CDN script | `@supabase/supabase-js@2.118.0` from jsDelivr with SRI |
| GitHub Actions | `actions/checkout@v4`, `actions/setup-node@v4`: tag-pinned, not SHA-pinned (KS-02) |
| Supply-chain notes | `sharp` downloads prebuilt native binaries and runs an install check in a job that holds a write token (KS-02). Lockfile v3 has `integrity` hashes. |
| Secret scan (Gitleaks 8.21.2, full history) | 1 finding: `supabase-config.js:4`, rule `generic-api-key`. This is the Supabase **publishable** key, public by design: not a secret, nothing to rotate. |
| Manual history search | 0 occurrences of `service_role`, `sb_secret`, Turnstile secret, `ghp_`, private keys or Supabase JWTs. `eyJ` hits are inside binary images only. |
| Public endpoint identifiers (not secrets) | Supabase project URL, Turnstile site key, 2 Apps Script deployment IDs, Worker URL. All have to be public for the site to work. Abuse controls belong on the server side (KS-01, KS-03). |
| Not scanned | Cloudflare Worker source and its secrets, Apps Script source, Supabase SQL. None is in this repository. |

---

## H. Remediation roadmap

**Within 48 hours (owner actions in dashboards; no code)**
1. Supabase: disable sign-ups. Audit the `reviews` RLS policies with the SQL in KS-01 and fix any write policy that is not admin-only. Check the Auth → Users list for unknown accounts.
2. GitHub: confirm 2FA. Remove unused collaborators, OAuth apps and tokens. Add a `main` ruleset (no force-push or deletion). Enable secret scanning and push protection.
3. GoDaddy: registrar lock plus 2FA. Add SPF `-all`, null MX, DMARC `p=reject`, CAA.

**Within 2 weeks (small code changes, each needs your approval)**
4. Apps Script: server-side honeypot, validation, formula neutralisation and rate limiting. Add Turnstile to the lead forms (KS-03); fixes FB-05 at the same time.
5. Meta CSP and referrer policy through the shared layout; frame-busting on the admin page (KS-04).
6. Remove SVG from brand-logo uploads (KS-06). Pin actions to SHAs. Move `ref_name` to `env` (KS-02, KS-13).
7. Fix the homepage card excerpts (FB-01), the Hindi privacy notice (FB-02), the missing Hindi strings (FB-03) and the custom `404.html` (FB-06).
8. `_config.yml` `exclude:` list for internal files (KS-10).

**Within 1–3 months (structural)**
9. Supabase MFA for admins. Move the admin page to its own origin (KS-05, KS-07).
10. Cloudflare in front of GitHub Pages for real security headers, HSTS and long-cache static assets.
11. Hindi URLs (`/hi/…`) with `hreflang` (FB-04). Fix the `Product` schema.
12. Split the CI job into a read-only build and a minimal push step. Turn on Dependabot.

---

## I. Assessment limitations

- **Production-safety limits.** No form was submitted, no account was created, no write request was sent to Supabase, the Worker or Apps Script, and no brute-force, fuzzing or DoS was run against production. Every live check was a GET of public resources using the site's own public key. Supabase requests returned only `status` values or `limit=0` results; no customer data was retrieved.
- **Not in the repository, so not reviewed:** Supabase schema, RLS policies and `is_review_admin()` (KS-01); Cloudflare Worker code (origin check, Turnstile verification, rate limiting, input validation, and which key it uses to insert); both Apps Script projects (KS-03); Google Sheet sharing; Pages CMS user and permission settings; GitHub collaborator and app list (API blocked from the test environment); GoDaddy account security.
- **Tooling limits.** The Semgrep registry rulesets and OWASP ZAP/Burp were unavailable. Custom Semgrep rules plus manual review of every DOM sink were used instead. Lighthouse ran with third-party hosts blocked. Only Chromium was tested (no Safari or Firefox engines, no real devices). `www.thekisanstore.in` could not be reached from the test environment; DNS shows it as a CNAME to GitHub Pages, so it should redirect to the apex, but this was not verified.
- **Severity of KS-01 is conditional.** It drops to Medium once sign-ups are disabled, and to Low once the RLS SQL shows admin-only write policies.

---

## J. Attacker's-eye summary

**If someone attacked The Kisan Store today, what could they realistically do?**

1. **Take over review moderation, if the RLS is the common "any logged-in user" pattern.** Public sign-up is confirmed open. An attacker registers, confirms the email, and calls the same `reviews` UPDATE the admin page uses, from the browser console. They can then publish fake or defamatory reviews and bury genuine ones. Effort: minutes. Detection: low.
2. **Flood or poison the enquiry sheets.** The Apps Script URLs are in the page source, and no server-side captcha or rate limit is visible. A script can push thousands of fake leads, hiding real customers. Cells that start with `=` may become live formulas (phishing links) in the sheet the owner works from.
3. **Hijack the website through the supply chain around it.** Several things publish straight to production with no review step, so phishing any one of them is the shortest route to full control:
   - the owner's GitHub account;
   - a collaborator's account;
   - the Pages CMS session;
   - the GoDaddy account (no registrar-side controls verified).

   With control, an attacker can deface the site, inject scam WhatsApp numbers into every "Ask on WhatsApp" button, or add a script that collects enquiry data and the admin's review session.
4. **Impersonate the store by email.** With no SPF and DMARC only at quarantine, fake "@thekisanstore.in" invoices or offers can reach suppliers and customers.

**What they cannot easily do:**
- Inject script through the site's own search, filters or CMS-rendered articles. Output encoding is consistent and was tested.
- Find leaked keys in the code. None exist.
- Read unapproved reviews.
- Exploit a vulnerable npm package. None are shipped to browsers, and audit shows 0.

**What to do, in order:**
1. Turn off Supabase sign-ups and make review writes admin-only in RLS. Then enable admin MFA.
2. Enforce 2FA and protect `main` on GitHub. Lock the domain and add 2FA at GoDaddy.
3. Add server-side Turnstile, validation, formula neutralisation and rate limiting to the Apps Script forms.
4. Add SPF `-all`, null MX and DMARC `p=reject`.
5. Add a meta CSP and admin frame-busting now. Plan Cloudflare in front of GitHub Pages for real security headers and caching.

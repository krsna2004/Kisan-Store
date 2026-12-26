# Articles in Pages CMS: Buying Guides, Government Schemes and Astawan

Seven lists in Pages CMS control the articles:

| CMS entry | Files | What it controls |
|---|---|---|
| **Buying Guides (Blog)** | `content/blogs/*.json` | Article pages `/blog/<web address>/`, the list on `blog.html`, the homepage guides carousel, site search |
| **Blog Categories** | `content/blog-categories/<slug>.json` | Category names on the blog list, its filter, `/blog/category/<slug>/` pages, and article pages |
| **Government Schemes** | `content/schemes/*.json` | Scheme pages `/schemes/<web address>/`, the hub on `/schemes/`, site search (requires official `.gov.in` / `.nic.in` source + checked date) |
| **Scheme Categories** | `content/scheme-categories/<slug>.json` | Custom category cards, dropdown filter, `/schemes/category/<slug>/` pages, and scheme category labels |
| **Astawan Articles** | `content/astawan/*.json` | Article pages `/astawan/<web address>/`, the list on the Astawan page, site search |
| **Astawan Topics** | `content/astawan-topics/<slug>.json` | The numbered topic grid on the Astawan page and the topic on each article |
| **Authors** | `content/authors/<slug>.json` | The "By …" line on article pages and the author in Google's article data |

Articles **pick** their category or topic and their author from those lists. They store the short ID (slug), so renaming a category, topic or author updates every article that uses it.

After you save, the website is rebuilt automatically. The change is online about 2–3 minutes later.

## Write and publish an article (phone)

1. **Buying Guides (Blog) → Write a new article** (or **Astawan Articles → Add Astawan article**).
2. Fill in the top of the form:
   - **Title**, **Category** / **Topic** (tap and search), **Short Summary**;
   - Astawan only: **Type of Article** (see "Sources" below);
   - **Cover Image** and **Cover Image Description (Alt Text)**: describe what the photo shows;
   - **Article Text**. Headings, bold, lists, numbered lists, links and tables all appear on the page as you format them.
3. **Author**: pick from the list. Leave empty to show "By The Kisan Store".
4. **Publication Date**, and **Last Updated** only when you change an article later.
5. **Publication Status** starts as **Draft**. A draft is saved but not on the website.
6. Optional: **Feature This Article** (shown first on the blog list), **Tags**, **Related Articles**, **Related Products**.
7. At the bottom, **SEO · Web Address (URL Slug)**, e.g. `best-pipes-for-borewell`. Lowercase letters, numbers and hyphens only; Pages CMS refuses to save anything else and says why. The page will be `/blog/best-pipes-for-borewell/`.
   **Never change it after publishing**: shared links and Google use it.
8. Optional: **SEO · Title** (else "Title | The Kisan Store") and **SEO · Meta Description** (else the summary).
9. **Save**. When you are ready, set **Publication Status** to **Published** and **Save** again.

## Sources (Astawan)

**Type of Article** decides whether a source is required:

| Type of Article | Source needed? |
|---|---|
| Original report | No |
| Interview or community update | No |
| Information guide | No |
| Official announcement or government scheme | **Yes: at least one source with a link** |
| Based on other sources | **Yes: at least one source with a link** |

Under **Sources**, add the **Source Name** (e.g. "District Collector Bharatpur notice"), the **Link** to the official page or document, and the **Date Checked**.

If a published article of the last two types has no source with a link, **the website is not updated** and the build log says which article to fix. Nothing already online changes until it is fixed.

Buying Guides have an optional **Sources** list for articles that use facts from a manufacturer, a standard or another website.

## Hindi

Hindi fields are optional, and nothing is translated automatically.

- **Hindi · Title / Short Summary / Article Text**: shown when the visitor switches to Hindi.
- With no Hindi article text, Hindi mode shows the English article with the note "यह लेख अभी केवल अंग्रेज़ी में उपलब्ध है।"
- With a Hindi text much shorter than the English (under a quarter of its length), Hindi mode shows it with a note that the full article is in English.
- There is one web address per article for both languages.

## Lists: categories, topics, authors

- **Add**: Blog Categories → **Add blog category**; Scheme Categories → **Add scheme category**; Astawan Topics → **Add Astawan topic**; Authors → **Add author**. Fill in the name and a **Short ID (Slug)** (lowercase, hyphens), and save. New scheme categories automatically appear on `/schemes/` (directory card + filter dropdown) and create `/schemes/category/<slug>/` once a scheme is published in that category.
- **Rename**: change the name, keep the Short ID.
- **Order**: **Position in Lists** / **Position on the Schemes Page** / **Position on the Astawan Page**, lower numbers first.
- **Delete** only when no article uses it. If a published article still uses a deleted category, topic or author, the website is not updated and the build log names the article. Pick another one in the article, or add it back with the same Short ID.
- Author **Role** and **Short Bio** are optional. Only fill them in with true information; the role is given to Google.

## What the build checks

| Level | Check | Effect |
|---|---|---|
| Stops the build | Published article with no web address, an invalid one, or the same one as another article | Website not updated until fixed |
| Stops the build | Published article whose category, topic or author no longer exists | Website not updated until fixed |
| Stops the build | Official announcement / based on other sources without a source link | Website not updated until fixed |
| Warning | Missing alt text, SEO title or meta description; title all in lowercase; Hindi text missing or much shorter than English; Astawan article without a type | Website updated; listed in the build summary |
| Stale page | A published article was unpublished or deleted | Removed from lists, search and sitemap; its page stays online and is reported. Deleting it needs approval. |
| Draft | The same reference problems in a draft | Warning only |

The build summary is on GitHub: repository → **Actions** → the latest run → **Summary**.

## How the pages are built

`node scripts/build.mjs` (run by GitHub on every save):

- `scripts/build-blog-pages.mjs` writes `/blog/<slug>/index.html` for each published guide, pre-renders the list in `blog.html` (copied to `/blog/index.html`), writes `content/blog-index.json`, and updates the forwarder in `blog-post.html`.
- `scripts/build-astawan-pages.mjs` writes `/astawan/<slug>/index.html`, the topic grid and list in `astawan.html` (copied to `/astawan/index.html`) and `content/astawan-index.json`.
- `scripts/lib/markdown.mjs` turns the article text into HTML at build time (raw HTML in an article is shown as text, never run).
- `scripts/lib/article-page.mjs` writes the page head, Open Graph tags and structured data: BlogPosting (guides), NewsArticle or Article (Astawan, by type), BreadcrumbList.
- Everything a reader or search engine needs is in the page HTML, without JavaScript.

### Old blog links

Before December 2026 articles were at `blog-post.html?slug=<slug>`. Those links still work: `blog-post.html` sends a published article's old address to `/blog/<slug>/` (the `#section` part is kept) and points its canonical address there. An unknown address shows "Article not found" with the list of guides, and is marked `noindex`. The sitemap lists only the new addresses.

GitHub Pages cannot send server redirects, so this forwarding uses JavaScript. Google follows it, but moving the old addresses in search results can take some weeks.

### Moved pages

When a published page gets a new address, add the old and new address to `scripts/lib/moved-pages.mjs`. The build then keeps a small forwarding page at the old address (`scripts/build-moved-pages.mjs`), names the new page as the main address for search engines, and leaves the old one out of the sitemap. The two government scheme posts and their old category page, which moved from `/blog/` to `/schemes/` in December 2026, are listed there.

## Migration and rollback

`scripts/migrate/articles.mjs` converted the articles to the lists (Phase 4A):

- `--check`: forward and reverse in a temporary copy, compared field by field.
- `--forward`: creates the lists and converts category, author, tags and sources. Titles, text, dates, images and web addresses are never changed.
- `--reverse`: converts the article files back to the old field shapes (the lists are kept).

Rollback of the blog pages: revert the Phase 4C commit. The `?slug=` page becomes the full article renderer again. Generated `/blog/` folders would then be reported as stale, and deleted only with approval.

## Tests

```
node tests/articles-test.mjs      # drafts, publishing, renames, missing author, sources rule, duplicates, unpublishing
node tests/markdown-test.mjs      # renderer, safety, current articles
node tests/smoke.mjs              # pages, links, old-link forwarding, language switch in a browser
node tests/cms-config-check.mjs   # every stored key has a CMS field; content types match the build
node tests/article-seo-check.mjs  # built pages: head, structured data, text without JavaScript, links, sitemap
node tests/content-integrity-check.mjs  # article wording, images and content unchanged since f8121f9
```

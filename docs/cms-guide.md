# The Kisan Store: Pages CMS guide (phone)

Everything on the website is edited in Pages CMS. Every save rebuilds the website automatically, and the change is online about 2–3 minutes later.

## Sidebar

| Group | Entry | What it is | Details |
|---|---|---|---|
| **Catalogue** | Products | One entry per product: page `/products/<web address>/`, catalogue, homepage carousels, search | `docs/catalogue.md` |
| | Product Categories | Category names (English/Hindi) | `docs/catalogue.md` |
| | Brands | Brand names and logos (homepage logo strip) | `docs/catalogue.md` |
| **Articles** | Buying Guides (Blog) | Guides at `/blog/<web address>/` | `docs/articles.md` |
| | Astawan Articles | Local articles at `/astawan/<web address>/`, with sources | `docs/articles.md` |
| | Blog Categories, Astawan Topics, Authors | Lists the articles pick from | `docs/articles.md` |
| **Homepage & Pages** | Homepage | Every homepage text, carousels, announcement banner, Google and share text | `docs/homepage.md` |
| | Homepage Promotional Carousel | Slides at the very top of the homepage | below |
| | News & Updates | Store Updates page (and the homepage banner) | below |
| | Media Gallery | Gallery page | below |
| | Page Titles & Descriptions | Google title, description and share text of the other pages | `docs/homepage.md` |
| **Settings** | Business Information | Name, address, phone, WhatsApp, hours, map, social links: used on every page and in Google's business data | `docs/settings.md` |
| | SEO Defaults | Title separator, default share image | `docs/settings.md` |
| **Website Health** | Health Report | What to fix, about published content (read-only) | below |

The sidebar buttons **Rebuild website** and **Check the website** are explained below.

## Common tasks

- **Add a product:** Catalogue → Products → **Add product**. See `docs/catalogue.md`.
- **Write a guide:** Articles → Buying Guides → **Write a new article**. It starts as a Draft; set **Published** when ready. See `docs/articles.md`.
- **Post a store update** (holiday timings, new arrivals):
  1. Homepage & Pages → News & Updates → **Add store update**.
  2. Fill in the title, message and **Publication Date**.
  3. Optionally add an **Expiry Date**: the update disappears after that day.
  4. Set **Publication Status** to Published.
  5. At the bottom, fill in **Short ID**, e.g. `diwali-shop-timing`, and Save.
  6. To show it on the homepage too: turn on **Feature This Update**, then **Homepage → Announcement Banner → Show the banner**.
- **Add a photo or video:**
  1. Homepage & Pages → Media Gallery → **Add photo or video**.
  2. Choose the media type, then the photo (or paste the video link).
  3. Add the caption (+ Hindi) and **Photo Description**.
  4. Set the date, set **Publication Status** to Published, give it a **Name**, and Save.
- **Change homepage texts:** Homepage & Pages → Homepage. See `docs/homepage.md`.
- **Change the phone number, address or hours:** Settings → Business Information. All pages update.

## Images

- Upload from the phone in the image field. File names are made web-safe automatically: spaces become hyphens, and special characters are removed.
- Always fill in the **image description (alt text)**: say what the photo shows, e.g. "Blue 1000-litre water tank on a roof". It helps people who cannot see the image, and Google.
- Prefer clear, well-lit photos. Photos over 1 MB get a warning in Website Health.
- The website automatically makes smaller versions of every published photo for phones (in `assets/resized/`, not shown in the CMS). Your original stays unchanged and is still used on large screens. A replaced photo gets new versions on the next build.
- Uploaded files stay in the repository even when you remove them from an entry. Deleting files is done separately.

## Gallery folders and Instagram posts

The Gallery page (`/media.html`) opens on folder cards and a row of the latest photos. Each folder has its own address, e.g. `/media.html?album=instagram-posts`. Files live in `assets/gallery/`:

| Folder | CMS media library | How things get in |
|---|---|---|
| Store Images: `assets/gallery/store-images/` | **Store Images** | Media Gallery → Add photo or video. Gallery Folder: Store Images |
| Instagram Posts: `assets/gallery/instagram-posts/` | **Instagram Posts** | One folder per post. No CMS entry needed: the build lists every post folder |

The old **Website Images** library (`assets/images/`, used to be called "Store Images") is still used by products, guides and the homepage. Nothing in it moved.

### An Instagram post

1. Make a folder named `YYYY-MM-DD-short-name`, e.g. `2026-12-20-new-astral-pipes`, in the Instagram Posts library or with a commit.
2. Put the files in: `01.jpg`, `02.jpg`, … (a carousel is posted in this order, 10 at most) or one `video.mp4`.
   - Photos: **JPEG only**, at most 8 MB, aspect ratio between 4:5 and 1.91:1. 1080 × 1350 px is ideal.
   - Video: MP4 (H.264 and AAC), 9:16.
   - Names in lowercase, no spaces.
3. Optional `post.json` for the website caption: `{ "caption": "…", "caption_hi": "…", "image_alt": "…", "status": "Published" }`. `"status": "Draft"` hides the post.
4. Never replace or rename a file after it has been posted: the website caches files for 10 minutes. Put a fix in a new folder.

Website Health warns about a wrong folder name, a non-JPEG photo, a photo over 8 MB or a file name with spaces or capitals.

Every file is public at its path, e.g. `https://thekisanstore.in/assets/gallery/instagram-posts/2026-12-20-new-astral-pipes/01.jpg`. After every build, `https://thekisanstore.in/content/instagram-index.json` lists each published post with the full URL, content type, size and sha256 of each file.

### For the Instagram automation

1. Commit the post folder to `main`. The build bot also pushes to `main`, so use the GitHub Contents/Git Data API or fetch and rebase right before you push.
2. Wait for the deploy: poll `https://thekisanstore.in/content/instagram-index.json?v=<commit-sha>` every 20 s, for up to about 10 minutes, until the folder is listed. The `?v=` query keeps an early "not found" from being cached on the real address.
3. `HEAD` each `url` with `?v=<commit-sha>` and expect 200 with the listed `content_type`. Then give Instagram the clean `url` values from the list (`image_url` for photos, `video_url` for Reels).

### Adding a folder later

Add an entry to `ALBUMS` in `scripts/lib/gallery.mjs`, add a media library for it in `.pages.yml` (plus a value in the Media Gallery "Gallery Folder" field if entries should pick it), and create the folder with a `.gitkeep` file.

## Hindi

Every text has an English field and a **Hindi · …** field, placed right below its English field in the Products, Buying Guides and Astawan forms.
- Leave a Hindi field empty to show the English text in Hindi mode.
- Nothing is translated automatically.

## SEO fields

Fields marked **SEO · …** are at the bottom of each form.
- **Web Address (URL Slug)** is set once; never change it after publishing.
- **SEO title** and **meta description** are optional. Leave them empty to use the name or title and the summary.
- Google titles are limited to 65 characters and Google descriptions to 160, here and in Homepage and Page Titles & Descriptions; the CMS says so when you save a longer one.
- A product's **Photo Description (Alt Text)** is required.
- Good titles and descriptions help, but no setting can guarantee a Google ranking.

## Website Health

Website Health → **Health Report** shows, after every build:
- what is on the website;
- **problems** that stop the website from updating;
- **suggestions**: missing alt text, SEO text or Hindi, long titles;
- **old pages** still online after something was unpublished. They are removed only after you approve.

It never shows drafts, file paths or settings.

**If the website does not update after a save**, the build has stopped because of a problem. The report cannot show that problem, because nothing is published until it is fixed. Instead:
- press **Check the website**: the run lists the problem in plain words; or
- open the repository on GitHub → **Actions** → the latest run marked ✗ → **Summary**.

## Buttons

- **Rebuild website:** rebuilds every page from the current content. Normally not needed; use it if a change does not appear after 5 minutes.
- **Check the website:** checks content, page titles, structured data and the Pages CMS setup. It changes nothing. Pages CMS shows when the run has finished; the details are in the run's summary on GitHub.

Only the Pages CMS owner (manager role) can press them.

## Search engines and AI tools

These files are written automatically on every build; there is nothing to edit:
- `sitemap.xml`: every published page, with its photo.
- `robots.txt`: all crawlers allowed.
- `llms.txt`: a short factual overview of the store, built from Business Information and published content.
  - It is an optional, proposed convention: some AI tools read it, many do not.
  - It does not affect Google ranking.

## When something goes wrong

| What you see | What to do |
|---|---|
| The change is not on the website after 5 minutes | Something is wrong in the content: a photo file that is missing, the same web address twice, a deleted category still in use. The build stops so nothing broken is published. Press **Check the website**, or look at GitHub → Actions. Fix the item it names and save again. |
| "Something went wrong" when opening an entry | Send a screenshot to the developer. Nothing on the website is affected. |
| A page you unpublished is still reachable | Expected: it is listed under **Old pages** and removed after your approval. It is not in Google's sitemap. |

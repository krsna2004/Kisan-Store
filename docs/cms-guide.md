# The Kisan Store: Pages CMS guide (phone)

Everything on the website is edited in Pages CMS. Every save rebuilds the website automatically, and the change is online about 2–3 minutes later.

## Sidebar

| Group | Entry | What it is | Details |
|---|---|---|---|
| **Catalogue** | Products | One entry per product: page `/products/<web address>/`, catalogue, homepage carousels, search | `docs/catalogue.md` |
| | Product Categories | Category names (English/Hindi) | `docs/catalogue.md` |
| | Brands | Brand names and logos (homepage logo strip) | `docs/catalogue.md` |
| **Articles** | Buying Guides (Blog) | Guides at `/blog/<web address>/` | `docs/articles.md` |
| | Government Schemes | Verified schemes at `/schemes/<web address>/`, with official `.gov.in` / `.nic.in` sources | `docs/articles.md` |
| | Astawan Articles | Local articles at `/astawan/<web address>/`, with sources | `docs/articles.md` |
| | Blog Categories, Scheme Categories, Astawan Topics, Authors | Custom category/topic/author lists articles pick from (**Add blog category**, **Add scheme category**, **Add Astawan topic**, **Add author**) | `docs/articles.md` |
| **Homepage & Pages** | Homepage | Every homepage text, carousels, announcement banner, Google and share text | `docs/homepage.md` |
| | Homepage Top Photos & Video | The moving shop photos, or a video, behind the top of the homepage | below |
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
- **Change the photos at the top of the homepage:**
  1. Homepage & Pages → Homepage Top Photos & Video. Keep **Show** on Photos.
  2. Open a photo in the list, or add one (up to 6).
  3. **Photo for phones:** a tall photo, taken with the phone upright. **Photo for computers:** a wide photo, taken with the phone sideways. With only one of them, it is used on both.
  4. Drag the photos to change their order. Turn a photo off to hide it without deleting it. Save.
- **Show a video there instead:**
  1. Upload **Video for phones** (tall, up to 3 MB) and **Video for computers** (wide, up to 8 MB), as MP4. About 10 seconds is best. It plays without sound, in a loop.
  2. Set **Show** to Video and Save. Keep at least one photo on: visitors see it until the video starts, and always on a slow connection or with data saver on.
  3. Look at Website Health afterwards: it says when a video is too large or in a format many phones cannot play.
- **Change homepage texts:** Homepage & Pages → Homepage. See `docs/homepage.md`.
- **Change the phone number, address or hours:** Settings → Business Information. All pages update.

## Images

- Upload from the phone in the image field. File names are made web-safe automatically: spaces become hyphens, and special characters are removed.
- Always fill in the **image description (alt text)**: say what the photo shows, e.g. "Blue 1000-litre water tank on a roof". It helps people who cannot see the image, and Google.
- Prefer clear, well-lit photos. Photos over 1 MB get a warning in Website Health.
- The website automatically makes smaller versions of every published photo for phones (in `assets/resized/`, not shown in the CMS). Your original stays unchanged and is still used on large screens. A replaced photo gets new versions on the next build.
- Uploaded files stay in the repository even when you remove them from an entry. Deleting files is done separately.

## Gallery folders

The Gallery page (`/media.html`) opens on folder cards and the latest photos; each folder has its own address, e.g. `/media.html?album=instagram-posts`. There are two separate things:

- **Gallery Folders** (Homepage & Pages → Gallery Folders): the folders visitors see. Add one with **Add gallery folder** (name, Hindi name, short description, optional cover photo, short ID, position). Today: *Store Images* and *Instagram Posts*.
- **Gallery Media** (the media library, `assets/gallery/`): where the photo files are stored. Create sub-folders there to keep uploads tidy. These are for you only; they do not have to match the visitor folders.

To add a photo: Media Gallery → Add photo or video → upload the photo (Gallery Media), pick its **Gallery Folder**, add the caption (+ Hindi) and a **Photo Description**, set the date, set status to Published, give it a name, Save.

A photo with no folder is shown in *Store Images*. A folder with no photos still shows its card. To retire a folder, move its photos to another folder first; a photo pointing at a deleted folder stops the build with a clear message. The old **Website Images** library (`assets/images/`) is still used by products, guides and the homepage.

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

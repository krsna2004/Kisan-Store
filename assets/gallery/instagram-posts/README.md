# Instagram Posts

One folder per post. Every file here is published as it is, so each one gets a
public link Instagram can download, for example:

    https://thekisanstore.in/assets/gallery/instagram-posts/2026-12-20-new-astral-pipes/01.jpg

## Rules

- Folder name: `YYYY-MM-DD-short-name`, lowercase letters, numbers and hyphens
  (e.g. `2026-12-20-new-astral-pipes`). The date is the post date.
- Photos: **JPEG only** (`.jpg`), at most 8 MB each, aspect ratio between 4:5
  (portrait) and 1.91:1 (landscape), 320–1440 px wide. 1080 × 1350 is ideal.
- Video (Reel): `.mp4`, H.264 video and AAC audio, 9:16, under 100 MB.
- Carousel: up to 10 files, posted in file-name order (`01.jpg`, `02.jpg`, …).
- File names: lowercase, no spaces (`01.jpg`, not `Photo 1.JPG`).
- Optional `post.json` for the website gallery:
  `{ "caption": "…", "caption_hi": "…", "image_alt": "…", "status": "Published" }`.
  `"status": "Draft"` hides the post from the website and from the Instagram list.
- Never replace or rename a file that was already posted: the website caches
  files for 10 minutes. Put a corrected post in a new folder.

After each push to `main` the build lists every published post, with the full
URL of each file, in `https://thekisanstore.in/content/instagram-index.json`.
See "Gallery folders and Instagram posts" in `docs/cms-guide.md`.

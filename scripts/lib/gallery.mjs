// Gallery folders ("albums") and Instagram post folders.
//
// Every album is one folder under assets/gallery/. To add an album later:
//   1. add an entry to ALBUMS below,
//   2. add a media library for its folder in .pages.yml (and, if photos are
//      picked in the Media Gallery collection, a value to its "album" field),
//   3. create the folder with a .gitkeep file.
//
// Store Images: photos are added as Media Gallery entries in Pages CMS
// (content/media/*.json), as before.
//
// Instagram Posts: one folder per post, no CMS entry needed. The build lists
// every post folder, and the files are served as they are, so each one has a
// stable public URL Instagram can download:
//
//   assets/gallery/instagram-posts/2026-12-20-new-astral-pipes/01.jpg
//   assets/gallery/instagram-posts/2026-12-20-new-astral-pipes/02.jpg
//   assets/gallery/instagram-posts/2026-12-20-new-astral-pipes/post.json   (optional)
//
// post.json (all optional): { "caption": "", "caption_hi": "", "image_alt": "",
//   "status": "Published" | "Draft" }. A Draft post is left out of the gallery
// and out of content/instagram-index.json.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { SITE_URL } from "./content.mjs";

export const GALLERY_DIR = "assets/gallery";

export const ALBUMS = [
  {
    id: "store-images",
    dir: `${GALLERY_DIR}/store-images`,
    en: "Store Images",
    hi: "दुकान की तस्वीरें",
    description_en: "The shop, the shelves and the products we stock.",
    description_hi: "दुकान, अलमारियाँ और हमारा सामान।"
  },
  {
    id: "instagram-posts",
    dir: `${GALLERY_DIR}/instagram-posts`,
    en: "Instagram Posts",
    hi: "इंस्टाग्राम पोस्ट",
    description_en: "Posts from @thekisanstore.in on Instagram.",
    description_hi: "इंस्टाग्राम @thekisanstore.in की पोस्ट।"
  }
];

export const DEFAULT_ALBUM = "store-images";
export const INSTAGRAM_ALBUM = "instagram-posts";
export const INSTAGRAM_DIR = ALBUMS.find(a => a.id === INSTAGRAM_ALBUM).dir;
export const INSTAGRAM_INDEX = "content/instagram-index.json";
export const ALBUMS_INDEX = "content/gallery-albums.json";

// Folder name: YYYY-MM-DD-short-name (lowercase letters, numbers, hyphens).
export const POST_FOLDER_PATTERN = /^(\d{4}-\d{2}-\d{2})(?:-[a-z0-9]+)*$/;
// File name: lowercase letters, numbers, hyphens, underscores; one extension.
export const FILE_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*\.[a-z0-9]+$/;

const PHOTO_EXT = new Set([".jpg", ".jpeg"]);
const VIDEO_EXT = new Set([".mp4", ".mov"]);
const OTHER_PHOTO_EXT = new Set([".png", ".webp", ".gif", ".heic", ".avif"]);
const IGNORED = new Set([".gitkeep", "post.json", "readme.md", ".ds_store"]);

// Instagram's content publishing limits (Graph API, image posts).
export const INSTAGRAM_MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const INSTAGRAM_MAX_CAROUSEL = 10;

const CONTENT_TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".mp4": "video/mp4", ".mov": "video/quicktime" };

export const albumIds = () => ALBUMS.map(a => a.id);

const sha256 = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const publicUrl = file => `${SITE_URL}/${file.split("/").map(encodeURIComponent).join("/")}`;
const humanise = slug => slug.replace(/-/g, " ").replace(/^\w/, c => c.toUpperCase());

/**
 * Every Instagram post folder, newest first.
 * Returns { posts, problems }. Each post: { folder, date, status, caption,
 * caption_hi, image_alt, files: [{ file, type, ext, bytes }] }.
 * Problems are warnings for the content check; they never stop the build.
 */
export function readInstagramPosts(dir = INSTAGRAM_DIR) {
  const posts = [];
  const problems = [];
  if (!fs.existsSync(dir)) return { posts, problems };

  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const folder = entry.name;
    const where = `Instagram post folder "${folder}"`;
    const match = folder.match(POST_FOLDER_PATTERN);
    if (!match) {
      problems.push(`${where} is not named like 2026-12-20-short-name (date first, lowercase letters, numbers and hyphens only). It is left out of the gallery until it is renamed.`);
      continue;
    }

    const full = path.posix.join(dir, folder);
    let meta = {};
    const metaFile = path.posix.join(full, "post.json");
    if (fs.existsSync(metaFile)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaFile, "utf8") || "{}");
      } catch (error) {
        problems.push(`${where}: post.json is not valid JSON (${error.message}). The caption is left out.`);
        meta = {};
      }
    }

    const files = [];
    for (const name of fs.readdirSync(full).sort()) {
      const file = path.posix.join(full, name);
      if (!fs.statSync(file).isFile() || IGNORED.has(name.toLowerCase())) continue;
      const ext = path.extname(name).toLowerCase();
      if (!FILE_NAME_PATTERN.test(name)) {
        problems.push(`${where}: "${name}" has capital letters, spaces or other symbols in its name. Instagram links work best with names like 01.jpg; rename it before posting.`);
      }
      if (PHOTO_EXT.has(ext)) {
        const bytes = fs.statSync(file).size;
        if (bytes > INSTAGRAM_MAX_PHOTO_BYTES) problems.push(`${where}: "${name}" is ${(bytes / 1048576).toFixed(1)} MB. Instagram accepts photos up to 8 MB.`);
        files.push({ file, type: "image", ext, bytes });
      } else if (VIDEO_EXT.has(ext)) {
        files.push({ file, type: "video", ext, bytes: fs.statSync(file).size });
      } else if (OTHER_PHOTO_EXT.has(ext)) {
        problems.push(`${where}: "${name}" is not a JPEG. Instagram only accepts JPEG photos, so it is left out. Save it as .jpg.`);
      } else {
        problems.push(`${where}: "${name}" is not a photo (.jpg) or video (.mp4) and is ignored.`);
      }
    }

    if (!files.length) {
      problems.push(`${where} has no .jpg photo or .mp4 video yet, so it is not shown.`);
      continue;
    }
    if (files.length > INSTAGRAM_MAX_CAROUSEL) problems.push(`${where} has ${files.length} files. An Instagram carousel takes at most ${INSTAGRAM_MAX_CAROUSEL}.`);

    const status = meta.status === "Draft" ? "Draft" : "Published";
    posts.push({
      folder,
      date: match[1],
      status,
      title: String(meta.title || "").trim() || humanise(folder.slice(11)) || `Post ${match[1]}`,
      caption: String(meta.caption || "").trim(),
      caption_hi: String(meta.caption_hi || "").trim(),
      image_alt: String(meta.image_alt || "").trim(),
      files
    });
  }

  posts.sort((a, b) => b.date.localeCompare(a.date) || b.folder.localeCompare(a.folder));
  return { posts, problems };
}

/** Published Instagram posts as gallery items: one item per file, in post order. */
export function instagramGalleryItems(posts = readInstagramPosts().posts) {
  return posts.filter(p => p.status === "Published").flatMap(post => post.files.map((f, index) => {
    const item = {
      title: post.title,
      album: INSTAGRAM_ALBUM,
      media_type: f.type === "video" ? "Video" : "Image",
      date: post.date,
      status: "Published",
      post: post.folder,
      post_index: index,
      post_count: post.files.length,
      caption: post.caption,
      caption_hi: post.caption_hi,
      image_alt: post.image_alt || post.caption || post.title
    };
    if (f.type === "video") item.video_file = f.file;
    else item.image = f.file;
    return item;
  }));
}

/**
 * The public manifest the Instagram automation reads after a deploy:
 * every published post with the absolute https URL of each file.
 */
export function instagramIndex(posts = readInstagramPosts().posts) {
  return posts.filter(p => p.status === "Published").map(post => ({
    folder: post.folder,
    date: post.date,
    caption: post.caption,
    media: post.files.map(f => ({
      type: f.type,
      url: publicUrl(f.file),
      content_type: CONTENT_TYPES[f.ext],
      bytes: f.bytes,
      sha256: sha256(f.file)
    }))
  }));
}

/** Album list for the gallery page: labels, item count and cover photo. */
export function albumSummaries(items) {
  return ALBUMS.map(album => {
    const own = items.filter(i => (i.album || DEFAULT_ALBUM) === album.id);
    const cover = own.find(i => i.image && !i.video_url);
    const posts = album.id === INSTAGRAM_ALBUM ? new Set(own.map(i => i.post)).size : own.length;
    return {
      id: album.id,
      en: album.en,
      hi: album.hi,
      description_en: album.description_en,
      description_hi: album.description_hi,
      count: posts,
      cover: cover ? cover.image : "",
      cover_srcset: cover?.image_srcset || "",
      cover_alt: cover ? (cover.image_alt || cover.caption || cover.title || "") : ""
    };
  });
}

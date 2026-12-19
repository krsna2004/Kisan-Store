
import fs from "node:fs";
import path from "node:path";
import { srcsetFor } from "./lib/images.mjs";
import {
  DEFAULT_ALBUM, ALBUMS_INDEX, INSTAGRAM_INDEX,
  readInstagramPosts, instagramGalleryItems, instagramIndex, albumSummaries
} from "./lib/gallery.mjs";

function readCollection(directory, options = {}) {
  const {
    requirePublished = true,
    excludeExpired = false,
    dateField = "date",
  } = options;

  if (!fs.existsSync(directory)) {
    fs.mkdirSync(directory, { recursive: true });
    return [];
  }

  return fs.readdirSync(directory)
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const fullPath = path.join(directory, file);
      let item;
      try {
        item = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      } catch (error) {
        throw new Error(`${fullPath} is not valid JSON (${error.message}).`);
      }
      return { ...item, sourceFile: file };
    })
    .filter((item) => !requirePublished || item.status === "Published")
    .filter((item) => {
      if (!excludeExpired || !item.expiry_date) return true;
      return item.expiry_date >= new Date().toISOString().slice(0, 10);
    })
    .sort((a, b) =>
      (b[dateField] || "").localeCompare(a[dateField] || "") ||
      (b.title || "").localeCompare(a.title || "")
    );
}

function writeIndex(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
  console.log(`Generated ${file}: ${data.length} entries`);
}

// sitemap.xml is written by scripts/build-sitemap.mjs (run by scripts/build.mjs).

// content/blog-index.json is written by scripts/build-blog-pages.mjs (with the
// article page URLs).

writeIndex(
  "content/updates-index.json",
  readCollection("content/updates", {
    excludeExpired: true,
  })
);

// Gallery: Media Gallery entries from Pages CMS (album "Store Images" unless
// set), then every published Instagram post folder (scripts/lib/gallery.mjs).
const withSrcset = item => {
  const set = item.image ? srcsetFor(item.image) : "";
  return set ? { ...item, image_srcset: set } : item;
};
const instagramPosts = readInstagramPosts().posts;
// "url" is where the website search sends visitors: the item's gallery folder.
const inAlbum = item => ({ ...item, url: `/media.html?album=${encodeURIComponent(item.album)}` });
const mediaItems = [
  ...readCollection("content/media").map(item => withSrcset(inAlbum({ ...item, album: item.album || DEFAULT_ALBUM }))),
  ...instagramGalleryItems(instagramPosts).map(item => withSrcset(inAlbum(item)))
];
writeIndex("content/media-index.json", mediaItems);
writeIndex(ALBUMS_INDEX, albumSummaries(mediaItems));
// Public list of Instagram post files with their absolute URLs, read by the
// Instagram automation to know when a new post is live (docs/cms-guide.md).
writeIndex(INSTAGRAM_INDEX, instagramIndex(instagramPosts));


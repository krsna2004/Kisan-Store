// Gallery folders.
//
// A gallery folder is one entry in content/gallery-folders/ (Pages CMS:
// Homepage & Pages -> Gallery Folders). Each Media Gallery entry picks its
// folder in the "Gallery Folder" field (a reference to these entries, stored
// as the folder's slug). The Gallery page shows one card per folder and opens
// a folder to list its photos.
//
// The photo files themselves are organised separately, in the Pages CMS media
// library "Gallery Media" (assets/gallery/, with sub-folders of your choice).
import fs from "node:fs";
import { readCollection } from "./content.mjs";

export const GALLERY_FOLDERS_DIR = "content/gallery-folders";
export const ALBUMS_INDEX = "content/gallery-albums.json";
export const DEFAULT_ALBUM = "store-images";

/** Folders in the order they are shown: "order" first, then name. */
export function readFolders() {
  if (!fs.existsSync(GALLERY_FOLDERS_DIR)) return [];
  return readCollection(GALLERY_FOLDERS_DIR, { requirePublished: false })
    .filter(f => f.slug && String(f.name || "").trim())
    .sort((a, b) =>
      (Number(a.order) || 999) - (Number(b.order) || 999) ||
      String(a.name).localeCompare(String(b.name)));
}

export const albumIds = () => readFolders().map(f => f.slug);

/**
 * Folder list for the Gallery page: labels, number of items and a cover photo
 * (the folder's own cover image, else its newest photo).
 */
export function albumSummaries(items, folders = readFolders()) {
  return folders.map(folder => {
    const own = items.filter(i => (i.album || DEFAULT_ALBUM) === folder.slug);
    const photo = own.find(i => i.image && !i.video_url);
    const cover = String(folder.cover_image || "").trim();
    return {
      id: folder.slug,
      en: folder.name,
      hi: folder.name_hi || folder.name,
      description_en: folder.description || "",
      description_hi: folder.description_hi || folder.description || "",
      count: own.length,
      cover: cover || photo?.image || "",
      cover_srcset: cover ? "" : (photo?.image_srcset || ""),
      cover_alt: cover ? folder.name : (photo ? (photo.image_alt || photo.caption || photo.title || "") : "")
    };
  });
}

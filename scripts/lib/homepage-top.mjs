// Moving background of the homepage's top section: photos that fade from one to
// the next, or a silent video.
//
//   content/settings/homepage-top.json   Pages CMS "Homepage Top Photos & Video"
//   assets/homepage-top/                 its photos and videos
//
// Every photo and the video can have a phone version (tall) and a computer
// version (wide). With only one of the two, it is used on both.
// Used by build-images.mjs, build-homepage.mjs and the content check.
import fs from "node:fs";
import path from "node:path";
import { readJsonFile } from "./content.mjs";
import { backgroundSource } from "./images.mjs";

export const TOP_FILE = "content/settings/homepage-top.json";
export const TOP_DIR = "assets/homepage-top/";
export const VIDEO_LIMIT = { phone: 3, computer: 8 }; // MB; also "maxsize" in .pages.yml
export const MAX_PHOTOS = 6;
/** Screens up to this width get the phone versions (the hero stacks there: home.css). */
export const PHONE_QUERY = "(max-width: 860px)";

// Shown when no photo is switched on, so the section never has an empty background.
const FALLBACK = {
  phone: "assets/images/about/the-kisan-store-shop-front-pipes-water-tank-960.webp",
  computer: "assets/images/about/the-kisan-store-shop-from-the-road-astawan-1280.webp"
};

const local = v => {
  const p = String(v || "").trim().replace(/^\.?\/+/, "");
  return p && !/^[a-z][a-z0-9+.-]*:/i.test(p) && !p.split("/").includes("..") ? p : "";
};
const found = v => { const p = local(v); return p && fs.existsSync(p) ? p : ""; };

export const loadTop = (file = TOP_FILE) => (fs.existsSync(file) ? readJsonFile(file) || {} : null);

const photoList = top => (Array.isArray(top?.photos) ? top.photos : []);

/** The photos and video to show, with missing versions filled in. */
export function resolveTop(top) {
  const photos = photoList(top).filter(p => p && p.active !== false).map(p => {
    const phone = found(p.photo_phone), computer = found(p.photo_computer);
    return { phone: phone || computer, computer: computer || phone };
  }).filter(p => p.phone).slice(0, MAX_PHOTOS);
  const seconds = Math.min(15, Math.max(4, Number(top?.seconds) || 6));
  const phone = found(top?.video_phone), computer = found(top?.video_computer);
  const video = top?.show === "Video" && (phone || computer) ? { phone: phone || computer, computer: computer || phone } : null;
  return { photos: photos.length ? photos : [FALLBACK], seconds, video };
}

/** Photos build-images.mjs makes small versions of. */
export function topPhotos(top = loadTop()) {
  if (!top) return [];
  return [...new Set(resolveTop(top).photos.flatMap(p => [p.phone, p.computer]))].filter(p => !Object.values(FALLBACK).includes(p));
}

const escapeHtml = v => String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** One photo as <picture>: the phone version for narrow screens, else the computer version. */
export function topPicture(photo, { first = false, className = "kh-top-photo" } = {}) {
  const phone = backgroundSource(photo.phone, "phone"), computer = backgroundSource(photo.computer, "computer");
  const attrs = s => (s.srcset ? ` srcset="${escapeHtml(s.srcset)}" sizes="${s.sizes}"` : "");
  return `<picture class="${className}${first ? " is-active" : ""}">` +
    `<source media="${PHONE_QUERY}" ${phone.srcset ? attrs(phone).trim() : `srcset="${escapeHtml(encodeURI(phone.src))}"`}>` +
    `<img src="${escapeHtml(encodeURI(computer.src))}"${attrs(computer)} alt=""${first ? ' fetchpriority="high"' : ""} decoding="async"></picture>`;
}

/**
 * The background's HTML. The first photo is a normal image (visible without
 * JavaScript); the others wait in a <template>, which browsers do not download,
 * until home-top.js needs them.
 */
export function topBackground(top) {
  const { photos, seconds, video } = resolveTop(top);
  const moving = video
    ? ` data-video-phone="/${escapeHtml(encodeURI(video.phone))}" data-video-computer="/${escapeHtml(encodeURI(video.computer))}"`
    : photos.length > 1 ? ` data-seconds="${seconds}"` : "";
  const rest = !video && photos.length > 1 ? `<template>${photos.slice(1).map(p => topPicture(p)).join("")}</template>` : "";
  return {
    html: `<div class="kh-top" id="home-top" aria-hidden="true"${moving}>${topPicture(photos[0], { first: true })}${rest}</div>`,
    summary: video ? "video" : `${photos.length} photo(s)`
  };
}

/** True for a video in HEVC (H.265), which many Android phones and Chrome cannot play. */
export function isHevc(file) {
  const data = fs.readFileSync(file);
  return data.includes("hvc1") || data.includes("hev1");
}

/** [level, message] pairs for the content check. */
export function topIssues(top) {
  const issues = [], label = "Homepage Top Photos & Video";
  const missing = v => String(v || "").trim() && !found(v);
  if (!top || typeof top !== "object") return issues;
  photoList(top).forEach((p, i) => {
    const name = `${label} › photo "${String(p?.name || "").trim() || i + 1}"`;
    for (const key of ["photo_phone", "photo_computer"]) if (missing(p?.[key])) issues.push(["ERROR", `${name} uses a file that does not exist: ${p[key]}`]);
    if (p?.active === false) return;
    if (!String(p?.photo_phone || "").trim() && !String(p?.photo_computer || "").trim()) issues.push(["WARNING", `${name} has no picture, so it is not shown. Upload one, or remove the entry.`]);
    else if (!String(p?.photo_phone || "").trim()) issues.push(["NOTE", `${name} has no phone version; the computer photo is used on phones too.`]);
    else if (!String(p?.photo_computer || "").trim()) issues.push(["NOTE", `${name} has no computer version; the phone photo is used on computers too.`]);
  });
  if (!photoList(top).some(p => p?.active !== false && (found(p?.photo_phone) || found(p?.photo_computer)))) {
    issues.push(["WARNING", `${label}: no photo is switched on, so the standard shop photo is shown.`]);
  }
  for (const [key, screen] of [["video_phone", "phone"], ["video_computer", "computer"]]) {
    const value = top[key];
    if (missing(value)) { issues.push(["ERROR", `${label}: the ${screen} video does not exist: ${value}`]); continue; }
    const file = found(value);
    if (!file) continue;
    const mb = fs.statSync(file).size / 1048576;
    if (mb > VIDEO_LIMIT[screen]) issues.push(["WARNING", `${label}: the ${screen} video ${path.basename(file)} is ${mb.toFixed(1)} MB, which is slow and uses visitors' mobile data. Use a shorter or smaller video, under ${VIDEO_LIMIT[screen]} MB.`]);
    if (isHevc(file)) issues.push(["WARNING", `${label}: the ${screen} video ${path.basename(file)} is in HEVC (H.265) format, which many phones cannot play; they show the photo instead. Save it again as MP4 (H.264).`]);
  }
  if (top.show === "Video" && !found(top.video_phone) && !found(top.video_computer)) issues.push(["WARNING", `${label} is set to Video, but no video is uploaded, so the photos are shown.`]);
  return issues;
}

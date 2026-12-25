// Responsive images (Phase 9), on the real build in throwaway copies.
//
// Usage: node tests/images-test.mjs   (needs npm ci for the sharp scenarios)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const SRC = process.cwd();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-images-test-"));
const results = [];
const test = async (name, fn) => {
  try { await fn(); results.push(true); console.log(`PASS  ${name}`); }
  catch (error) { results.push(false); console.log(`FAIL  ${name}\n      ${String(error.message).split("\n").join("\n      ")}`); }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
/** Copy of the site; withTools links node_modules so sharp is available. */
function copy({ withTools = true } = {}) {
  const dir = fs.mkdtempSync(path.join(TMP, "site-"));
  sh("sh", ["-c", `git ls-files -co --exclude-standard -z | xargs -0 -I{} cp --parents "{}" "${dir}/"`], SRC);
  if (withTools) fs.symlinkSync(path.join(SRC, "node_modules"), path.join(dir, "node_modules"));
  return dir;
}
const read = (dir, f) => fs.readFileSync(path.join(dir, f), "utf8");
const json = (dir, f) => JSON.parse(read(dir, f));
const writeJson = (dir, f, data) => fs.writeFileSync(path.join(dir, f), JSON.stringify(data, null, 2) + "\n");
const build = dir => sh("node", ["scripts/build.mjs"], dir);
const sha = file => crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex");
const hasSharp = fs.existsSync(path.join(SRC, "node_modules/sharp"));

await test("Every srcset on the built pages points to existing files, never larger than the original", () => {
  const pages = ["index.html", "products.html", "blog.html", "products/valve/index.html", "blog/upvc-vs-cpvc-vs-pvc-pipes/index.html", "astawan/mustard-sowing-delay-astawan-farmers/index.html"];
  let count = 0;
  for (const p of pages) for (const m of read(SRC, p).matchAll(/srcset="([^"]+)"/g)) {
    for (const part of m[1].split(",")) {
      const file = part.trim().split(" ")[0].replace(/^\//, "");
      assert(fs.existsSync(path.join(SRC, file)), `${p}: ${file} missing`);
      count++;
    }
  }
  assert(count > 20, "too few srcset entries: " + count);
  const manifest = json(SRC, "assets/resized/manifest.json");
  for (const [src, e] of Object.entries(manifest)) for (const v of e.variants) {
    assert(fs.statSync(path.join(SRC, v.file)).size < fs.statSync(path.join(SRC, src)).size, `${v.file} is not smaller than ${src}`);
  }
});

await test("A build without the image tool gives exactly the committed pages (versions already made)", () => {
  const dir = copy({ withTools: false });
  build(dir);
  for (const f of ["index.html", "products.html", "content/products.json", "products/valve/index.html"]) {
    assert(read(dir, f) === read(SRC, f), `${f} differs without the image tool`);
  }
});

await test("A replaced photo is never shown in its old version: pages fall back to the original until a new version is made", () => {
  const dir = copy({ withTools: false });
  const product = json(dir, "content/products/valve.json");
  fs.copyFileSync(path.join(dir, "assets/images/1000090065.jpg"), path.join(dir, product.image));
  build(dir);
  const page = read(dir, "products/valve/index.html");
  assert(!/<img class="product-image"[^>]*srcset=/.test(page), "old versions still offered for a replaced photo");
  assert(!JSON.parse(read(dir, "content/products.json")).find(p => p.slug === "valve").image_srcset, "products.json still lists old versions");
});

if (hasSharp) {
  await test("A new product photo gets versions and its pages use them; originals are never changed", () => {
    const dir = copy();
    const target = "assets/images/test-new-photo.jpg";
    fs.copyFileSync(path.join(dir, "assets/images/1000090191.jpg"), path.join(dir, target));
    const before = sha(path.join(dir, target));
    const p = "content/products/fasteners.json";
    writeJson(dir, p, { ...json(dir, p), image: target });
    build(dir);
    assert(sha(path.join(dir, target)) === before, "original photo was modified");
    const entry = json(dir, "assets/resized/manifest.json")[target];
    assert(entry && entry.variants.map(v => v.w).join(",") === "320,480,640,960,1000", "versions: " + JSON.stringify(entry));
    assert(/<img class="product-image"[^>]*srcset="\/assets\/resized\/test-new-photo-[0-9a-f]{8}-320\.webp 320w/.test(read(dir, "products/fasteners/index.html")), "product page has no srcset");
    assert(/test-new-photo-[0-9a-f]{8}-320\.webp/.test(read(dir, "products.html")), "catalogue card has no srcset");
  });

  await test("Unchanged photos are not processed again (second build does no image work)", () => {
    const dir = copy();
    const out = build(dir);
    const photos = Object.keys(json(SRC, "assets/resized/manifest.json")).length;
    assert(photos > 0 && out.includes(`Responsive images: 0 photo(s) processed, ${photos} unchanged`), out.split("\n").find(l => l.includes("Responsive")) || out.slice(0, 300));
  });

  await test("A 16:9 article cover gets 640x360 and 1200x675 AVIF 4:4:4 + WebP variants under 100 KB and <picture> markup", async () => {
    const dir = copy();
    const sharp = (await import("sharp")).default;
    const target = "assets/images/blog/test-16x9-cover.jpg";
    await sharp({ create: { width: 1200, height: 675, channels: 3, background: { r: 245, g: 245, b: 247 } } })
      .composite([{ input: Buffer.from('<svg width="1200" height="675"><rect x="650" y="60" width="480" height="555" rx="28" fill="#b91c1c"/><rect x="80" y="200" width="460" height="80" rx="8" fill="#1d1d1f"/></svg>') }])
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(path.join(dir, target));
    writeJson(dir, "content/blogs/test-16x9-cover.json", {
      title: "Test 16x9 Cover Guide",
      slug: "test-16x9-cover",
      category: "plumbing",
      author: "the-kisan-store-desk",
      description: "Test 16:9 cover image pipeline.",
      image: target,
      image_alt: "Red block illustration on light grey background",
      date: "2026-12-25",
      status: "Published",
      content: "Sample body text for cover verification."
    });
    build(dir);
    const entry = json(dir, "assets/resized/manifest.json")[target];
    assert(entry?.picture?.avif?.length === 2 && entry?.picture?.webp?.length === 2, "missing picture variants: " + JSON.stringify(entry));
    for (const v of [...entry.picture.avif, ...entry.picture.webp]) {
      const full = path.join(dir, v.file);
      assert(fs.existsSync(full), "missing file: " + v.file);
      assert(fs.statSync(full).size < 100 * 1024, "variant >= 100 KB: " + v.file);
    }
    const page = read(dir, "blog/test-16x9-cover/index.html");
    assert(page.includes('<picture class="post-cover-picture"><source type="image/avif"'), "article page missing <picture> AVIF source");
    assert(page.includes('og:image" content="https://thekisanstore.in/assets/images/blog/test-16x9-cover.jpg"'), "og:image should remain JPG");
    assert(read(dir, "blog.html").includes('<source type="image/avif"'), "blog.html card missing AVIF <picture>");
  });
} else {
  console.log("SKIP  sharp scenarios (run npm ci first)");
}

fs.rmSync(TMP, { recursive: true, force: true });
const failed = results.filter(x => !x).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

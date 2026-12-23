
import fs from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import { carouselBrands, BRANDS_DIR as CMS_BRANDS_DIR } from "./lib/catalogue.mjs";
import { srcsetFor } from "./lib/images.mjs";

const catalogueBrandsExist = () => existsSync(CMS_BRANDS_DIR);

const ROOT = process.cwd();
const BRANDS_DIR = path.join(ROOT, "assets", "brands");
const OUTPUT_FILE = path.join(ROOT, "content", "brands.json");

const SUPPORTED_EXTENSIONS = new Set([
  ".png",
  ".webp",
  ".jpg",
  ".jpeg",
  ".svg"
]);

const BRAND_NAMES = {
  hp: "HP",
  pidilite: "Pidilite",
  "astral-pipes": "Astral Pipes",
  tirupati: "Tirupati",
  castrol: "Castrol",
  fevicol: "Fevicol"
};

function getBrandName(filename) {
  const basename = path.basename(filename, path.extname(filename));
  const key = basename.toLowerCase().trim();

  if (BRAND_NAMES[key]) return BRAND_NAMES[key];

  return basename
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, letter => letter.toUpperCase());
}

async function main() {
  // Since Phase 3 the carousel comes from the Brands list in Pages CMS
  // (content/brands/<slug>.json): brands with a logo and "show in carousel" on.
  if (catalogueBrandsExist()) {
    // "small": the light WebP copy of the logo, when the image step made one.
    const brands = carouselBrands().map(brand => {
      const small = srcsetFor(`assets/brands/${brand.image}`).split(" ")[0];
      return small.endsWith(".webp") ? { ...brand, small } : brand;
    });
    await fs.mkdir(path.dirname(OUTPUT_FILE), { recursive: true });
    await fs.writeFile(OUTPUT_FILE, JSON.stringify(brands, null, 2) + "\n", "utf8");
    console.log(`Generated ${brands.length} brands (from content/brands/).`);
    return;
  }

  // Before the migration: every logo file in assets/brands/.
  const files = await fs.readdir(BRANDS_DIR, {
    withFileTypes: true
  });

  const brands = files
    .filter(file => file.isFile())
    .map(file => file.name)
    .filter(filename =>
      SUPPORTED_EXTENSIONS.has(
        path.extname(filename).toLowerCase()
      )
    )
    .sort((a, b) => a.localeCompare(b))
    .map(filename => ({
      name: getBrandName(filename),
      image: filename
    }));

  await fs.mkdir(path.dirname(OUTPUT_FILE), {
    recursive: true
  });

  await fs.writeFile(
    OUTPUT_FILE,
    JSON.stringify(brands, null, 2) + "\n",
    "utf8"
  );

  console.log(`Generated ${brands.length} brands.`);
}

main().catch(error => {
  console.error("Brand index generation failed:", error);
  process.exitCode = 1;
});

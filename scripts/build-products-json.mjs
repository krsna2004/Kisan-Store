// Writes content/products.json from the product catalogue in Pages CMS
// (content/products/, content/categories/, content/brands/).
//
// content/products.json keeps the exact shape the website has always read:
// category, category_hi and brand are names, not slugs; draft products are left out.
// The other generators run after this step and read content/products.json.
//
// If content/products/ does not exist yet, nothing is written and the existing
// content/products.json stays in charge.
import fs from "node:fs";
import { catalogueExists, resolveCatalogue } from "./lib/catalogue.mjs";
import { srcsetFor } from "./lib/images.mjs";

export function writeProductsJson(file = "content/products.json") {
  if (!catalogueExists()) {
    console.log("No content/products/ folder: keeping content/products.json as it is.");
    return null;
  }
  const { products, problems } = resolveCatalogue();
  if (problems.length) {
    throw new Error("The product catalogue has problems that must be fixed in Pages CMS:\n  " + problems.join("\n  "));
  }
  // image_srcset: smaller photo versions for phones (scripts/lib/images.mjs), when available.
  const withImages = products.map(p => {
    const set = p.image ? srcsetFor(p.image) : "";
    return set ? { ...p, image_srcset: set } : p;
  });
  fs.writeFileSync(file, JSON.stringify(withImages, null, 2) + "\n", "utf8");
  console.log(`Generated ${file}: ${products.length} published products`);
  return products;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    writeProductsJson();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

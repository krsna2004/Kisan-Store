# Product catalogue in Pages CMS

Products, categories and brands are three lists in Pages CMS:

| CMS entry | Files | What it controls |
|---|---|---|
| **Products** | `content/products/<slug>.json` (one per product) | Product pages `/products/<slug>/`, the catalogue, homepage product carousels, site search |
| **Product Categories** | `content/categories/<slug>.json` | Category names (English/Hindi) in the catalogue filter and on product pages |
| **Brands** | `content/brands/<slug>.json` | Brand on product pages and in Google's product data; logos in the homepage brand carousel |

A product **picks** its category and brand from the other two lists, using a searchable picker. Products store the category's and brand's short ID (slug), so renaming a category or brand updates every product that uses it.

The build turns the three lists into `content/products.json`, in exactly the form the website has always read, and then builds the product pages, catalogue data and sitemap.

## Everyday tasks (phone)

### Add a product
1. **Products → Add product.**
2. Fill in the following, then **Save**:
   - **Product Name**, **Category** (tap and search) and **Brand** (optional);
   - **Product Photo** and **Photo Description**;
   - **Show as Available**, and **Description**;
   - **Hindi · Product Name** and **Hindi · Description** (optional; leave empty if you don't have the text);
   - **SEO · Web Address (URL Slug)**, e.g. `pvc-elbow-1-inch`. The page will be `/products/pvc-elbow-1-inch/`. Never change it after publishing.
3. After about 2–3 minutes the product is on the site.

Optional fields:
- **Price**: only if fixed. It is shown on the page and given to Google and the ChatGPT product feed. Leave it empty for "price on request"; 0 is also treated as price on request, never as free.
- **Stock Status**: only if you really know it (In stock, Out of stock, Pre-order, On request, Unknown). It is given to Google (with a price) and to the ChatGPT product feed. It does not change the website's Available badge, which still follows **Show as Available**.
- **Specifications**: only real details from the product or packaging.
- **Position in Catalogue**: lower numbers are shown first.
- **SEO** fields.
- **Status → Draft** hides a product without deleting it.

### Create a category
**Product Categories → Add category.** Enter the English name, the Hindi name and a short ID, e.g. `pipes-and-borewell`, then **Save**. The category appears in the catalogue filter once a published product uses it.

The homepage product carousels choose products by category name:
- names containing "hardware", "tools", "paint" and similar go to the hardware carousel;
- names containing "plumbing", "sanitary", "pipe", "tank" and similar go to the plumbing carousel;
- names matching neither are only in the catalogue.

### Add a brand
**Brands → Add brand.** Enter the name spelled as on the product and a short ID, e.g. `supreme`. Optionally upload a **Logo** (it goes to `assets/brands/`), then **Save**. With a logo and **Show Logo in Homepage Brand Carousel** switched on, the logo appears in the homepage carousel.

### What stops the build (the live site keeps its previous version)
- A product uses a category or brand that was deleted. Fix: pick another one in the product, or add the category or brand again.
- Two products, categories or brands have the same short ID.

The GitHub Actions run of "Build Content Indexes, Product Pages and Sitemap" shows the reason in plain words.

## Phone test on the branch (Phase 3 checkpoint)

The branch is not deployed, so the result is checked in GitHub, not on thekisanstore.in.

1. Open Pages CMS on your phone, open the repository, and switch the branch to **`cms-seo-restructure`** (branch selector at the top).
2. **Product Categories → Add category**:
   - Category Name: `Test Category`
   - Hindi: `टेस्ट श्रेणी`
   - Short ID: `test-category`

   Save.
3. **Brands → Add brand**:
   - Brand Name: `Test Brand`
   - Short ID: `test-brand`
   - No logo needed.

   Save.
4. **Products → Add product**:
   - Product Name: `Test Product`
   - **Category:** tap, type "Test", pick *Test Category · टेस्ट श्रेणी*
   - **Brand:** pick *Test Brand*
   - Description: `Phone test product.`
   - Web Address: `test-product`
   - Status: Published

   Save.
5. Wait 2–3 minutes. In GitHub (app or browser):
   - **Actions:** the latest "Build Content Indexes, Product Pages and Sitemap" run on `cms-seo-restructure` is green, and its summary shows the content check.
   - **Code** (branch `cms-seo-restructure`): `products/test-product/index.html` exists. `content/products.json` contains "Test Product" with category "Test Category" and brand "Test Brand".
6. Clean up in this order: delete **Test Product**, then **Test Brand**, then **Test Category**. If you delete the category first, the build stops, which is correct, but avoid it.
7. Tell me:
   - Did the pickers show the entries and search work?
   - Was any field confusing on the phone?
   - Did every save succeed?

The generated test page `products/test-product/` stays in the branch after step 6. The build reports it as a stale page and never deletes it on its own. I'll remove it once you confirm.

## Migration record (Phase 3)

Command: `node scripts/migrate/catalogue.mjs --forward`. Before writing anything it ran a round-trip check (`--check`).

**Products:** the 9 products from `content/products.json` became 9 files in `content/products/`:
- **Slugs frozen:** the 3 products without one got their current derived slug (`valve`, `high-pressure-shower`, `water-tank`), so no URL changed.
- **Category and brand** are stored as short IDs.
- **Position in Catalogue** is the old list position (1–9), and **Status** is Published.
- **Everything else is copied verbatim,** image paths included.

**Categories:** the 7 categories of the old dropdown, with their existing Hindi names.

**Brands:** the 8 carousel logos, plus the product brands Trilok and Apollo (no logo).
- The "Astral Pipes" logo and the product brand "Astral" were merged into one brand, **Astral**, as you decided.
- Brand text was trimmed: "Tirupati " became "Tirupati" and "Astral " became "Astral".

**Proof:** rebuilding `content/products.json` from the new files gives back all 9 products, in the same order, with every original key and value. The only differences are:
- the 3 frozen slugs, now written out;
- the 2 trimmed brands.

The old `content/products.json` was not deleted. It is now regenerated by every build.

## Rollback

- **Quick:** `node scripts/migrate/catalogue.mjs --reverse` rewrites `content/products.json` from the collection. The site works from that file alone.
- **Full:**
  1. Revert the Phase 3 commits on the branch. That restores the old single-list "Products" CMS entry and the old brand carousel builder.
  2. `content/products/`, `content/categories/` and `content/brands/` are then unused and can be removed with your approval.
- **Before merging to `main`:** compare `content/products.json` on `main` with the baseline (`3c95858`). If products were edited in the CMS on `main` meanwhile, the migration is re-run only after you've reviewed the differences.

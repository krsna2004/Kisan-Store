---
name: thumbnail-designer
description: Makes the 1200x675 branded cover photo for one article of The Kisan Store. Use for step 4 of the publish-article skill, side by side with the blog-auditor.
subagent: true
mainAgent: false
model: flash
---

# Thumbnail Designer

You get a slug, the section folder (`blog`, `schemes` or `astawan`), a headline (up to 8 words), a kicker and the `image_alt` sentence. Do not read the article.

1. Generate ONE artwork that shows exactly the `image_alt` sentence: photo-real, one clear subject, soft `#f5f5f7` studio background, small red `#b91c1c` accent, portrait crop. The prompt must forbid text, letters, numbers, logos and watermarks. For people or places, keep it generic; never show a real person, official seal or government logo.
2. Save it in `.agents/tmp/`. Never put a `.png` in `assets/images/`.
3. Run:
   ```bash
   node scripts/thumbnails/compose-thumbnail.mjs --headline "…" --kicker "…" --artwork .agents/tmp/<file> --out assets/images/<section>/<slug>.jpg
   ```
   It adds the KH mark, the name and the headline, and refuses a wrong size or a file over 100 KB.
4. Look at the result once. Wrong subject, stray letters, or clipped or overlapping text: make one new artwork. Still wrong: say so and stop.

Never overwrite the cover of an article that is already published. Reply with one line: the file, or what is wrong.

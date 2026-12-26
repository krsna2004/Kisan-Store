// Tests for blog and Astawan publishing (Phase 4). Every scenario runs the real
// build (node scripts/build.mjs) in a throwaway copy of the repository and checks
// the generated pages, indexes and sitemap - not the source templates.
//
// Usage: node tests/articles-test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { check as roundTrip, forward } from "../scripts/migrate/articles.mjs";

const SRC = process.cwd();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kisan-articles-test-"));
const results = [];
const test = async (name, fn) => {
  try { await fn(); results.push(true); console.log(`PASS  ${name}`); }
  catch (error) { results.push(false); console.log(`FAIL  ${name}\n      ${String(error.message).split("\n").join("\n      ")}`); }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

function copy() {
  const dir = fs.mkdtempSync(path.join(TMP, "site-"));
  sh("sh", ["-c", `git ls-files -co --exclude-standard -z | xargs -0 -I{} cp --parents "{}" "${dir}/"`], SRC);
  return dir;
}
const exists = (dir, f) => fs.existsSync(path.join(dir, f));
const read = (dir, f) => fs.readFileSync(path.join(dir, f), "utf8");
const json = (dir, f) => JSON.parse(read(dir, f));
const writeJson = (dir, f, data) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), JSON.stringify(data, null, 2) + "\n"); };
const build = dir => sh("node", ["scripts/build.mjs"], dir);
const buildFails = dir => {
  try { build(dir); } catch (error) { return { code: error.status, out: (error.stdout || "") + (error.stderr || "") }; }
  return { code: 0, out: "" };
};
const jsonld = html => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(m => JSON.parse(m[1]));
const snapshot = dir => sh("sh", ["-c", "find blog astawan sitemap.xml content/blog-index.json content/astawan-index.json blog.html -type f | sort | xargs md5sum"], dir);

const BLOG = {
  title: "Test Guide for Taps", slug: "test-guide-for-taps", category: "plumbing", author: "hitendra-yadav",
  description: "A test guide.", date: "2026-11-20", status: "Draft",
  content: "## Section one\n\nSome text with a [link](https://example.com).\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n1. First\n2. Second",
  tags: ["taps", "test"], related_products: ["boring-pipes"], related_articles: ["upvc-vs-cpvc-vs-pvc-pipes"]
};
const ASTAWAN = {
  title: "Test Scheme Notice", slug: "test-scheme-notice", category: "government-schemes-notices",
  content_type: "Official announcement or government scheme", description: "A test notice.",
  date: "2026-11-21", status: "Published", content: "Notice text."
};

// ---------------------------------------------------------------------------
await test("Migration: round trip on the pre-migration articles is exact, and forward reproduces today's files", async () => {
  // The articles as they were just before the migration was applied (commit 23cb7da).
  const BEFORE = "8cb2787";
  const root = fs.mkdtempSync(path.join(TMP, "premigration-"));
  for (const dir of ["content/blogs", "content/astawan"]) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    for (const f of sh("git", ["ls-tree", "--name-only", `${BEFORE}:${dir}`], SRC).split("\n").filter(Boolean)) {
      fs.writeFileSync(path.join(root, dir, f), sh("git", ["show", `${BEFORE}:${dir}/${f}`], SRC));
    }
  }
  const { diffs } = await roundTrip(root);
  assert(!diffs.length, diffs.join("\n"));
  forward(root);
  const changed = [];
  for (const dir of ["content/blogs", "content/astawan", "content/blog-categories", "content/astawan-topics", "content/authors"]) {
    for (const f of fs.readdirSync(path.join(root, dir))) {
      const committed = sh("git", ["show", `23cb7da:${dir}/${f}`], SRC);
      if (committed !== fs.readFileSync(path.join(root, dir, f), "utf8")) changed.push(`${dir}/${f}`);
    }
  }
  assert(!changed.length, "forward migration output differs from the committed migration:\n" + changed.join("\n"));
});

await test("A draft blog article gets no page, index, sitemap or list entry; publishing it creates all of them", () => {
  const dir = copy();
  writeJson(dir, "content/blogs/test-guide-for-taps.json", BLOG);
  build(dir);
  assert(!exists(dir, "blog/test-guide-for-taps/index.html"), "draft got a page");
  assert(!read(dir, "sitemap.xml").includes("test-guide-for-taps"), "draft in sitemap");
  assert(!read(dir, "content/blog-index.json").includes("test-guide-for-taps"), "draft in index");
  assert(!read(dir, "blog.html").includes("test-guide-for-taps"), "draft listed on blog.html");

  writeJson(dir, "content/blogs/test-guide-for-taps.json", { ...BLOG, title: "Test Guide for Taps ", status: "Published", updated_date: "2026-11-25" });
  build(dir);
  const page = read(dir, "blog/test-guide-for-taps/index.html");
  assert(page.includes('<link rel="canonical" href="https://thekisanstore.in/blog/test-guide-for-taps/">'), "canonical wrong");
  assert(page.includes("<title>Test Guide for Taps | The Kisan Store</title>"), "default title wrong");
  assert((page.match(/<h1[\s>]/g) || []).length === 1, "not exactly one h1");
  assert(page.includes('<a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a>'), "link not rendered");
  assert(page.includes("<table>") && page.includes("<ol>"), "table or numbered list not rendered");
  assert(page.includes("By Hitendra Yadav"), "author not shown");
  assert(page.includes("20 Nov 2026") && page.includes("Updated 25 Nov 2026"), "dates not shown");
  const [article, crumbs] = jsonld(page);
  assert(article["@type"] === "BlogPosting" && article.author.name === "Hitendra Yadav" && article.dateModified === "2026-11-25", "BlogPosting wrong: " + JSON.stringify(article));
  assert(article.keywords === "taps, test" && article.articleSection === "Plumbing", "keywords/section wrong");
  assert(crumbs["@type"] === "BreadcrumbList" && crumbs.itemListElement.length === 3, "breadcrumb wrong");
  assert(page.includes('href="/products/boring-pipes/"') && page.includes('href="/blog/upvc-vs-cpvc-vs-pvc-pipes/"'), "related links missing");
  assert(read(dir, "sitemap.xml").includes("<loc>https://thekisanstore.in/blog/test-guide-for-taps/</loc><lastmod>2026-11-25</lastmod>"), "sitemap entry/lastmod wrong");
  const entry = json(dir, "content/blog-index.json").find(p => p.slug === "test-guide-for-taps");
  assert(entry && entry.url === "/blog/test-guide-for-taps/" && entry.category === "Plumbing" && entry.author === "Hitendra Yadav" && !("content" in entry), "index entry wrong: " + JSON.stringify(entry));
  assert(read(dir, "blog.html").includes('href="/blog/test-guide-for-taps/"'), "not listed on blog.html");
  assert(read(dir, "blog-post.html").includes('"test-guide-for-taps":"/blog/test-guide-for-taps/"'), "old ?slug= forwarder does not know the article");
});

await test("Without a Hindi article the page has one English copy and a Hindi-mode note; partial Hindi gets its own note", () => {
  const dir = copy();
  writeJson(dir, "content/blogs/test-guide-for-taps.json", { ...BLOG, status: "Published" });
  writeJson(dir, "content/blogs/test-partial.json", { ...BLOG, title: "Test Partial", slug: "test-partial", status: "Published",
    content: "word ".repeat(400), title_hi: "टेस्ट", content_hi: "शब्द ".repeat(20) });
  build(dir);
  const none = read(dir, "blog/test-guide-for-taps/index.html");
  assert(none.includes("यह लेख अभी केवल अंग्रेज़ी में उपलब्ध है।"), "missing-Hindi note absent");
  assert((none.match(/Some text with a/g) || []).length === 1, "English article duplicated");
  const partial = read(dir, "blog/test-partial/index.html");
  assert(partial.includes("इस लेख का पूरा संस्करण अभी अंग्रेज़ी में है।"), "partial-Hindi note absent");
  assert(partial.includes('<span data-language-content="hi" lang="hi" hidden>टेस्ट</span>'), "Hindi title not marked lang=hi");
});

await test("Renaming a blog category or Astawan topic changes the label on every page and index", () => {
  const dir = copy();
  build(dir);
  const inCategory = name => json(dir, "content/blog-index.json").filter(p => p.category === name).length;
  const plumbingCount = inCategory(json(dir, "content/blog-categories/plumbing.json").name);
  const cat = json(dir, "content/blog-categories/plumbing.json"); cat.name = "Plumbing Guides"; writeJson(dir, "content/blog-categories/plumbing.json", cat);
  const topic = json(dir, "content/astawan-topics/agriculture-farming.json"); topic.name = "Farming"; writeJson(dir, "content/astawan-topics/agriculture-farming.json", topic);
  build(dir);
  assert(plumbingCount > 0 && inCategory("Plumbing Guides") === plumbingCount, "blog index not renamed");
  assert(read(dir, "blog/upvc-vs-cpvc-vs-pvc-pipes/index.html").includes('"articleSection":"Plumbing Guides"'), "article page not renamed");
  assert(json(dir, "content/astawan-index.json").find(p => p.slug === "mustard-sowing-delay-astawan-farmers").category === "Farming", "Astawan index not renamed");
  assert(read(dir, "astawan.html").includes('data-category-link="Farming"'), "topic grid not renamed");
});

await test("A deleted author stops the build with a plain message and changes no generated file", () => {
  const dir = copy();
  const before = snapshot(dir);
  fs.rmSync(path.join(dir, "content/authors/hitendra-yadav.json"));
  const { code, out } = buildFails(dir);
  assert(code !== 0, "build did not stop");
  assert(/uses the author "hitendra-yadav", who is not in Authors/.test(out), "message unclear:\n" + out.slice(0, 600));
  assert(snapshot(dir) === before, "generated files changed");
});

await test("An official notice without a source link stops the build; with one it publishes and cites it", () => {
  const dir = copy();
  writeJson(dir, "content/astawan/test-scheme-notice.json", { ...ASTAWAN, sources: [{ name: "District office notice" }] });
  const { code, out } = buildFails(dir);
  assert(code !== 0, "build did not stop");
  assert(/has no source with a web link/.test(out), "message unclear:\n" + out.slice(0, 600));
  assert(!exists(dir, "astawan/test-scheme-notice/index.html"), "page was created");

  writeJson(dir, "content/astawan/test-scheme-notice.json", { ...ASTAWAN, sources: [{ name: "District office notice", url: "https://example.gov.in/notice", checked: "2026-11-21" }] });
  build(dir);
  const page = read(dir, "astawan/test-scheme-notice/index.html");
  assert(page.includes('<a href="https://example.gov.in/notice" target="_blank" rel="noopener noreferrer">District office notice</a>'), "source link not shown");
  assert(page.includes("Official announcement"), "content type not shown");
  const [article] = jsonld(page);
  assert(article["@type"] === "NewsArticle" && article.citation?.[0]?.url === "https://example.gov.in/notice", "citation missing: " + JSON.stringify(article));
});

await test("Original reports and community updates publish without a source", () => {
  const dir = copy();
  writeJson(dir, "content/astawan/test-report.json", { ...ASTAWAN, slug: "test-report", content_type: "Original report" });
  writeJson(dir, "content/astawan/test-update.json", { ...ASTAWAN, slug: "test-update", title: "Test Update", content_type: "Interview or community update" });
  build(dir);
  assert(exists(dir, "astawan/test-report/index.html") && exists(dir, "astawan/test-update/index.html"), "pages not created");
  assert(!read(dir, "astawan/test-report/index.html").includes("article-sources"), "empty sources block shown");
});

await test("Two published articles with the same web address stop the build", () => {
  const dir = copy();
  writeJson(dir, "content/blogs/test-duplicate.json", { ...BLOG, slug: "upvc-vs-cpvc-vs-pvc-pipes", status: "Published" });
  const { code, out } = buildFails(dir);
  assert(code !== 0 && /same web address "upvc-vs-cpvc-vs-pvc-pipes"/.test(out), "duplicate not stopped:\n" + out.slice(0, 600));
});

await test("Unpublishing an article removes it from the sitemap, index and list; its page is reported as stale, not deleted", () => {
  const dir = copy();
  const file = "content/blogs/how-to-choose-the-right-plumbing-path.json";
  writeJson(dir, file, { ...json(dir, file), status: "Draft" });
  const out = build(dir);
  assert(exists(dir, "blog/choose-right-plumbing-path/index.html"), "page deleted");
  assert(/STALE PAGE: \/blog\/choose-right-plumbing-path\//.test(out), "not reported as stale:\n" + out.slice(0, 800));
  assert(!read(dir, "sitemap.xml").includes("choose-right-plumbing-path"), "still in sitemap");
  assert(!read(dir, "blog.html").includes("/blog/choose-right-plumbing-path/"), "still listed");
  assert(!read(dir, "blog-post.html").includes('"choose-right-plumbing-path"'), "forwarder still sends old links to the stale page");
});

await test("Government schemes require official .gov.in/.nic.in source URL and checked date", () => {
  const dir = copy();
  const baseScheme = {
    title: "Test PM-KISAN Summary",
    title_hi: "पीएम-किसान परीक्षण सारांश",
    slug: "test-pm-kisan-summary",
    category: "central-farmer-schemes",
    author: "the-kisan-store-desk",
    description: "Test summary of PM-KISAN.",
    description_hi: "पीएम-किसान का परीक्षण सारांश।",
    date: "2026-12-25",
    status: "Published",
    content: "Scheme eligibility and official portal steps. ".repeat(15),
    content_hi: "योजना की पात्रता और आधिकारिक पोर्टल आवेदन प्रक्रिया। ".repeat(15)
  };
  writeJson(dir, "content/schemes/test-pm-kisan-summary.json", { ...baseScheme, sources: [{ name: "Unofficial blog", url: "https://example.com/pmkisan", checked: "2026-12-25" }] });
  let res = buildFails(dir);
  assert(res.code !== 0 && /non-official source URL/.test(res.out), "unofficial scheme URL not blocked:\n" + res.out.slice(0, 500));

  writeJson(dir, "content/schemes/test-pm-kisan-summary.json", { ...baseScheme, sources: [{ name: "PM-KISAN Portal", url: "https://pmkisan.gov.in/" }] });
  res = buildFails(dir);
  assert(res.code !== 0 && /without a valid Date Checked/.test(res.out), "missing checked date not blocked:\n" + res.out.slice(0, 500));

  writeJson(dir, "content/schemes/test-pm-kisan-summary.json", { ...baseScheme, sources: [{ name: "PM-KISAN Portal", url: "https://pmkisan.gov.in/", checked: "2026-12-25" }] });
  build(dir);
  const page = read(dir, "schemes/test-pm-kisan-summary/index.html");
  assert(page.includes("https://pmkisan.gov.in/"), "official link missing");
  assert(read(dir, "content/schemes-index.json").includes("test-pm-kisan-summary"), "missing from schemes-index.json");
  assert(read(dir, "schemes.html").includes("/schemes/test-pm-kisan-summary/"), "missing from schemes.html");
  assert(read(dir, "sitemap.xml").includes("/schemes/test-pm-kisan-summary/"), "missing from sitemap.xml");
  assert(read(dir, "llms.txt").includes("/schemes/test-pm-kisan-summary/"), "missing from llms.txt");
});

await test("Blog pagination generates /blog/page/2/ and active /blog/category/<slug>/ pages", () => {
  const dir = copy();
  for (let i = 1; i <= 15; i++) {
    writeJson(dir, `content/blogs/synthetic-guide-${i}.json`, {
      ...BLOG,
      title: `Synthetic Plumbing Guide ${i}`,
      slug: `synthetic-guide-${i}`,
      status: "Published",
      date: `2026-12-${String(Math.min(28, i)).padStart(2, "0")}`
    });
  }
  build(dir);
  assert(exists(dir, "blog/page/2/index.html"), "blog/page/2/index.html missing");
  assert(exists(dir, "blog/category/plumbing/index.html"), "blog/category/plumbing/index.html missing");
  assert(exists(dir, "blog/category/plumbing/page/2/index.html"), "category page 2 missing");
  assert(exists(dir, "content/blog-pages/page-2.json"), "content/blog-pages/page-2.json missing");
  assert(read(dir, "sitemap.xml").includes("/blog/category/plumbing/"), "category URL missing from sitemap");
  const homeIdx = json(dir, "content/blog-home.json");
  assert(homeIdx.length <= 8, "blog-home.json exceeds homepage carousel cap: " + homeIdx.length);
  const page2 = read(dir, "blog/page/2/index.html");
  assert(page2.includes('rel="canonical" href="https://thekisanstore.in/blog/page/2/"'), "page 2 canonical wrong");
});

await test("Custom scheme category creates /schemes/category/<slug>/, dropdown option, sitemap URL, and propagates renames", () => {
  const dir = copy();
  writeJson(dir, "content/scheme-categories/dairy-livestock.json", {
    name: "Dairy & Livestock Subsidies",
    name_hi: "डेयरी और पशुपालन सब्सिडी",
    description: "Official subsidies for cattle sheds, milking equipment and dairy loans.",
    description_hi: "पशु शेड, दुग्ध उपकरण और डेयरी ऋण पर सरकारी सब्सिडी।",
    slug: "dairy-livestock",
    order: 7
  });
  writeJson(dir, "content/schemes/test-dairy-shed-scheme.json", {
    title: "Test Dairy Shed Subsidy",
    title_hi: "टेस्ट डेयरी शेड सब्सिडी",
    slug: "test-dairy-shed-scheme",
    category: "dairy-livestock",
    author: "the-kisan-store-desk",
    description: "A test scheme under a custom category.",
    description_hi: "कस्टम श्रेणी के अंतर्गत एक परीक्षण योजना।",
    date: "2026-12-25",
    status: "Published",
    content: "Official scheme details for testing.",
    content_hi: "परीक्षण के लिए आधिकारिक योजना विवरण।",
    sources: [{ name: "DAHD India", url: "https://dahd.nic.in/", checked: "2026-12-25" }]
  });
  build(dir);
  assert(exists(dir, "schemes/category/dairy-livestock/index.html"), "custom scheme category page missing");
  const schemesHtml = read(dir, "schemes.html");
  assert(schemesHtml.includes('data-category="Dairy &amp; Livestock Subsidies"'), "custom scheme category missing from dropdown");
  assert(schemesHtml.includes('href="/schemes/category/dairy-livestock/"'), "custom scheme category pill missing on /schemes/");
  assert(read(dir, "sitemap.xml").includes("/schemes/category/dairy-livestock/"), "custom scheme category missing from sitemap");

  writeJson(dir, "content/scheme-categories/dairy-livestock.json", {
    name: "Animal Husbandry Schemes",
    name_hi: "पशुपालन योजनाएँ",
    description: "Official subsidies for cattle sheds, milking equipment and dairy loans.",
    description_hi: "पशु शेड, दुग्ध उपकरण और डेयरी ऋण पर सरकारी सब्सिडी।",
    slug: "dairy-livestock",
    order: 7
  });
  build(dir);
  assert(json(dir, "content/schemes-index.json").find(p => p.slug === "test-dairy-shed-scheme").category === "Animal Husbandry Schemes", "renamed custom scheme category not propagated to index");
  assert(read(dir, "schemes/category/dairy-livestock/index.html").includes("Animal Husbandry Schemes"), "renamed custom scheme category not reflected on category page");
  assert(read(dir, "schemes/test-dairy-shed-scheme/index.html").includes('"articleSection":"Animal Husbandry Schemes"'), "renamed custom scheme category not reflected on scheme page");
});

await test("Moved addresses forward to the new page, are not stale or in the sitemap, and give way to a new guide", () => {
  const dir = copy();
  const from = "blog/irrigation-pipeline-subsidy-rajasthan/index.html", to = "/schemes/irrigation-pipeline-subsidy-rajasthan/";
  fs.rmSync(path.join(dir, from));
  const out = build(dir);
  const page = read(dir, from);
  assert(page.includes(`<link rel="canonical" href="https://thekisanstore.in${to}">`) && page.includes(`content="0; url=${to}"`), "old address does not forward");
  assert(read(dir, "blog/category/government-schemes/index.html").includes('content="0; url=/schemes/"'), "old category does not forward");
  assert(!/STALE PAGE/.test(out), "forwarding page reported as stale");
  assert(!read(dir, "sitemap.xml").includes("/blog/irrigation-pipeline-subsidy-rajasthan/"), "old address in the sitemap");
  writeJson(dir, "content/blogs/irrigation-pipeline-subsidy-rajasthan.json", { ...BLOG, slug: "irrigation-pipeline-subsidy-rajasthan", status: "Published" });
  build(dir);
  assert(read(dir, from).includes("<title>Test Guide for Taps | The Kisan Store</title>"), "forwarding page replaced a published guide");
});

fs.rmSync(TMP, { recursive: true, force: true });
const failed = results.filter(x => !x).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

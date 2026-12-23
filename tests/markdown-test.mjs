// Unit tests for scripts/lib/markdown.mjs, plus checks on the real articles.
// Usage: node tests/markdown-test.mjs
import fs from "node:fs";
import path from "node:path";
import { markdownToHtml, renderInline, markdownToPlainText, safeUrl } from "../scripts/lib/markdown.mjs";

let passed = 0, failed = 0;
const eq = (name, actual, expected) => {
  if (actual === expected) { passed++; return; }
  failed++;
  console.log(`FAIL  ${name}\n      expected: ${JSON.stringify(expected)}\n      actual:   ${JSON.stringify(actual)}`);
};
const ok = (name, cond, detail = "") => { if (cond) passed++; else { failed++; console.log(`FAIL  ${name} ${detail}`); } };

// ---- inline
eq("bold", renderInline("a **b** c"), "a <strong>b</strong> c");
eq("italic", renderInline("a *b* c"), "a <em>b</em> c");
eq("underscores inside words are not italic", renderInline("snake_case_word and 5*3*2"), "snake_case_word and 5*3*2");
eq("code span keeps formatting characters", renderInline("use `**x**` here"), "use <code>**x**</code> here");
eq("internal link", renderInline("[Products](/products.html)"), '<a href="/products.html">Products</a>');
eq("own domain is internal", renderInline("[Store](https://thekisanstore.in/)"), '<a href="https://thekisanstore.in/">Store</a>');
eq("external link opens safely", renderInline("[W](https://example.org/a?b=1&c=2)"), '<a href="https://example.org/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">W</a>');
eq("link with parentheses", renderInline("[W](https://en.wikipedia.org/wiki/PVC_(material))"), '<a href="https://en.wikipedia.org/wiki/PVC_(material)" target="_blank" rel="noopener noreferrer">W</a>');
eq("underscores inside an address are kept", renderInline("[a](https://example.org/_foo_/b_c)"), '<a href="https://example.org/_foo_/b_c" target="_blank" rel="noopener noreferrer">a</a>');
eq("two external links on one line stay intact", renderInline("[a](https://a.example) and [b](https://b.example)"), '<a href="https://a.example" target="_blank" rel="noopener noreferrer">a</a> and <a href="https://b.example" target="_blank" rel="noopener noreferrer">b</a>');
eq("bold and italic still work around and inside links", renderInline("**[*a*](/x)** _b_"), '<strong><a href="/x"><em>a</em></a></strong> <em>b</em>');
eq("backslash address is dropped", renderInline("[x](/\\evil.example)"), "x");
eq("mailto and tel allowed", renderInline("[m](mailto:a@b.in) [t](tel:+911234567890)"), '<a href="mailto:a@b.in">m</a> <a href="tel:+911234567890">t</a>');
eq("CMS-relative image resolves from site root", renderInline("![Pipe](assets/images/p.webp)"), '<img src="/assets/images/p.webp" alt="Pipe" loading="lazy" decoding="async">');
eq("Hindi text and link", renderInline("[The Kisan Store](https://thekisanstore.in/) में"), '<a href="https://thekisanstore.in/">The Kisan Store</a> में');

// ---- safety
eq("javascript: link dropped", renderInline("[x](javascript:alert(1))"), "x");
eq("data: image dropped", renderInline("![x](data:image/svg+xml;base64,AAA)"), "x");
eq("raw HTML escaped", renderInline('<img src=x onerror="alert(1)">'), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
eq("script tag escaped", markdownToHtml("<script>alert(1)</script>"), "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
eq("quote in link URL cannot break the attribute", renderInline('[x](https://a.b/"onmouseover="alert(1))'), '<a href="https://a.b/&quot;onmouseover=&quot;alert(1)" target="_blank" rel="noopener noreferrer">x</a>');
eq("vbscript dropped", safeUrl("VBScript:msgbox(1)"), "");

// ---- blocks
eq("headings: # and ## become h2, ### stays h3", markdownToHtml("# a\n## b\n### c"), "<h2>a</h2>\n<h2>b</h2>\n<h3>c</h3>");
eq("paragraph lines join with spaces", markdownToHtml("one\ntwo\n\nthree"), "<p>one two</p>\n<p>three</p>");
eq("two trailing spaces make a line break", markdownToHtml("one  \ntwo"), "<p>one<br> two</p>");
eq("bulleted list", markdownToHtml("- a\n- b"), "<ul><li>a</li><li>b</li></ul>");
eq("numbered list", markdownToHtml("1. a\n2. b"), "<ol><li>a</li><li>b</li></ol>");
eq("numbered list keeps its start number", markdownToHtml("3. c\n4. d"), '<ol start="3"><li>c</li><li>d</li></ol>');
eq("nested list", markdownToHtml("- a\n  - a1\n- b"), "<ul><li>a<ul><li>a1</li></ul></li><li>b</li></ul>");
eq("list items separated by blank lines stay one list", markdownToHtml("- a\n\n- b"), "<ul><li>a</li><li>b</li></ul>");
eq("table", markdownToHtml("| A | B |\n|---|---:|\n| 1 | 2 |"),
  '<div class="table-scroll" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table><thead><tr><th scope="col">A</th><th scope="col" style="text-align:right">B</th></tr></thead><tbody><tr><td>1</td><td style="text-align:right">2</td></tr></tbody></table></div>');
eq("table rows are shown exactly as written (extra cells are kept)", markdownToHtml("| A | B |\n|---|---|\n| 1 | | 2 |"),
  '<div class="table-scroll" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table><thead><tr><th scope="col">A</th><th scope="col">B</th><th scope="col"></th></tr></thead><tbody><tr><td>1</td><td></td><td>2</td></tr></tbody></table></div>');
eq("block quote", markdownToHtml("> hi"), "<blockquote><p>hi</p></blockquote>");
eq("horizontal rule", markdownToHtml("a\n\n---\n\nb"), "<p>a</p>\n<hr>\n<p>b</p>");
eq("fenced code is escaped, not executed", markdownToHtml("```\n<b>x</b>\n```"), "<pre><code>&lt;b&gt;x&lt;/b&gt;</code></pre>");
eq("plain text", markdownToPlainText("## T\n\n- **a** [b](/x)"), "T a b");

// ---- the real articles
const files = [
  ...fs.readdirSync("content/blogs").filter(f => f.endsWith(".json")).map(f => path.join("content/blogs", f)),
  ...fs.readdirSync("content/astawan").filter(f => f.endsWith(".json")).map(f => path.join("content/astawan", f))
];
for (const file of files) {
  const article = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const key of ["content", "content_hi"]) {
    if (!article[key]) continue;
    const html = markdownToHtml(article[key]);
    ok(`${file} ${key}: no literal Markdown link`, !/\]\(https?:/.test(html.replace(/<pre>[\s\S]*?<\/pre>/g, "")));
    ok(`${file} ${key}: no <h1> inside the article`, !html.includes("<h1"));
    // The only <div> the renderer creates is its own table wrapper.
    ok(`${file} ${key}: no unescaped tags from the content`, !/<(script|iframe|style)/.test(html) && !/<div(?! class="table-scroll" tabindex="0")/.test(html));
  }
}
const upvc = JSON.parse(fs.readFileSync("content/blogs/upvc-vs-cpvc-vs-pvc-pipes-differences-uses-and-which-is-best.json", "utf8"));
const upvcEn = markdownToHtml(upvc.content), upvcHi = markdownToHtml(upvc.content_hi);
// After 4E (owner approved): the comparison table and the section-7 table (C5).
ok("UPVC English: both tables rendered", (upvcEn.match(/<table>/g) || []).length === 2);
ok("UPVC English: section-7 table (C5) has 8 rows", ((upvcEn.split('<th scope="col">Requirement</th>')[1] || "").split("</table>")[0].match(/<tr>/g) || []).length === 8);
ok("UPVC English: 10 headings h2 + 10 h3", (upvcEn.match(/<h2>/g) || []).length === 10 && (upvcEn.match(/<h3>/g) || []).length === 10);
ok("UPVC Hindi: link is clickable", upvcHi.includes('<a href="https://thekisanstore.in/">The Kisan Store</a>'));
ok("UPVC Hindi: numbered lists rendered", (upvcHi.match(/<ol/g) || []).length > 0);
ok("UPVC Hindi: both tables rendered as tables, no code block (C2, C2b)", (upvcHi.match(/<table>/g) || []).length === 2 && !/<pre>/.test(upvcHi));
const pipes = JSON.parse(fs.readFileSync("content/blogs/how-to-choose-the-right-pipes-for-agriculture-borewell-plumbing-and-construction.json", "utf8"));
ok("Pipes guide English: numbered lists rendered", (markdownToHtml(pipes.content).match(/<ol/g) || []).length === 7);

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

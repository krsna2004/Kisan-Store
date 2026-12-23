// Safe Markdown renderer for articles (blog and Astawan), used at build time so
// that article text is in the HTML without JavaScript.
//
// Supports what the Pages CMS rich-text editor produces in Markdown:
//   headings, paragraphs, **bold**, *italic*, `code`, links, images,
//   bulleted and numbered lists (nested by indentation), tables (GitHub style),
//   block quotes, horizontal rules and fenced code blocks.
//
// Safety: all text is HTML-escaped first, so raw HTML in an article is shown as
// text and never executed. Links and images only accept http(s), mailto, tel and
// site-relative addresses; anything else (javascript:, data:, ...) is dropped.

const SITE_HOSTS = new Set(["thekisanstore.in", "www.thekisanstore.in"]);

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** Decode the few entities produced by escapeHtml, to inspect an already-escaped URL. */
const unescape = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Returns a safe href/src (escaped for an attribute) or "" when not allowed. */
export function safeUrl(raw, { asset = false } = {}) {
  const url = unescape(String(raw || "").trim());
  // Browsers read "/\host" as "//host" (another website), so a backslash is never allowed.
  if (!url || /[\\\u0000-\u001f]/.test(url)) return "";
  if (/^(https?:)?\/\//i.test(url) || /^(mailto:|tel:)/i.test(url)) {
    if (asset && /^(mailto:|tel:)/i.test(url)) return "";
    return escapeHtml(url.startsWith("//") ? "https:" + url : url);
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return ""; // javascript:, data:, vbscript:, ...
  if (url.startsWith("#") || url.startsWith("/")) return escapeHtml(url);
  // Site-relative paths stored by the CMS (e.g. "assets/images/x.webp") resolve from the root.
  return escapeHtml("/" + url.replace(/^\.\//, ""));
}

function isExternal(url) {
  const u = unescape(url);
  if (!/^https?:\/\//i.test(u)) return false;
  try { return !SITE_HOSTS.has(new URL(u).hostname); } catch { return true; }
}

// ------------------------------------------------------------------ inline
export function renderInline(text) {
  // Finished pieces (code, images, link tags) are put aside while bold and italic
  // are applied, so "_" and "*" inside an address are never read as formatting.
  const pieces = [];
  const keep = piece => { pieces.push(piece); return `\u0000${pieces.length - 1}\u0000`; };
  let html = escapeHtml(String(text ?? "").replace(/\u0000/g, ""));
  // Code spans first, so nothing inside them is formatted.
  html = html.replace(/`([^`]+)`/g, (m, code) => keep(`<code>${code}</code>`));

  // Images: ![alt](src "title")
  html = html.replace(/!\[([^\]]*)\]\(\s*((?:[^()\s]|\([^()\s]*\))+)(?:\s+&quot;([^&]*)&quot;)?\s*\)/g, (m, alt, src) => {
    const safe = safeUrl(src, { asset: true });
    return safe ? keep(`<img src="${safe}" alt="${alt}" loading="lazy" decoding="async">`) : alt;
  });
  // Links: [text](href "title")
  html = html.replace(/\[([^\]]+)\]\(\s*((?:[^()\s]|\([^()\s]*\))+)(?:\s+&quot;([^&]*)&quot;)?\s*\)/g, (m, label, href) => {
    const safe = safeUrl(href);
    if (!safe) return label;
    const open = `<a href="${safe}"${isExternal(safe) ? ' target="_blank" rel="noopener noreferrer"' : ""}>`;
    return keep(open) + label + keep("</a>");
  });
  // Autolinks: <https://example.com> (escaped as &lt;...&gt;)
  html = html.replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, (m, url) => {
    const safe = safeUrl(url);
    return safe ? keep(`<a href="${safe}"${isExternal(safe) ? ' target="_blank" rel="noopener noreferrer"' : ""}>${safe}</a>`) : m;
  });

  html = html
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, "$1<strong>$2</strong>")
    .replace(/(^|[^*\w])\*(?=[^\s*])([^*]*?[^\s*])\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/(^|[^\w])_(?=[^\s_])([^_]*?[^\s_])_(?!\w)/g, "$1<em>$2</em>")
    .replace(/\\\n/g, "<br>");

  // A piece can hold another one (code inside an image description).
  const restore = s => s.replace(/\u0000(\d+)\u0000/g, (m, i) => restore(pieces[Number(i)]));
  return restore(html);
}

// ------------------------------------------------------------------ blocks
const isBlank = line => !line.trim();
const indentOf = line => line.match(/^ */)[0].length;
const LIST_ITEM = /^( *)([-*+]|\d+[.)])\s+(.*)$/;
const FENCE = /^ *(```|~~~)/;
const HEADING = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const HR = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;

function splitRow(line) {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  const cells = [];
  let current = "";
  for (let i = 0; i < row.length; i++) {
    if (row[i] === "\\" && row[i + 1] === "|") { current += "|"; i++; continue; }
    if (row[i] === "|") { cells.push(current.trim()); current = ""; continue; }
    current += row[i];
  }
  cells.push(current.trim());
  return cells;
}
const isTableSeparator = line => /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(line) && line.includes("-");

function renderTable(lines) {
  const header = splitRow(lines[0]);
  const aligns = splitRow(lines[1]).map(c => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : ""));
  const attr = i => (aligns[i] ? ` style="text-align:${aligns[i]}"` : "");
  const body = lines.slice(2).map(splitRow);
  // Rows are rendered exactly as written: a row with more cells than the header
  // keeps them (it is a content problem the validator reports, not something to hide).
  const width = Math.max(header.length, ...body.map(r => r.length));
  const pad = row => row.concat(Array(Math.max(0, width - row.length)).fill(""));
  return [
    '<div class="table-scroll" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table>',
    `<thead><tr>${pad(header).map((c, i) => `<th scope="col"${attr(i)}>${renderInline(c)}</th>`).join("")}</tr></thead>`,
    `<tbody>${body.map(r => `<tr>${pad(r).map((c, i) => `<td${attr(i)}>${renderInline(c)}</td>`).join("")}</tr>`).join("")}</tbody>`,
    "</table></div>"
  ].join("");
}

function renderList(lines) {
  // Parse into a tree using indentation.
  const root = { children: [], indent: -1 };
  const stack = [root];
  let lastItem = null;
  for (const raw of lines) {
    const m = raw.match(LIST_ITEM);
    if (m) {
      const indent = m[1].length;
      while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
      const parent = stack[stack.length - 1];
      const ordered = /\d/.test(m[2]);
      let list = parent === root ? root.list : parent.sublist;
      if (!list || list.ordered !== ordered) {
        list = { ordered, start: ordered ? parseInt(m[2], 10) : 1, items: [] };
        if (parent === root) { root.children.push(list); root.list = list; }
        else { parent.lists = parent.lists || []; parent.lists.push(list); parent.sublist = list; }
      }
      lastItem = { text: m[3], indent, lists: [] };
      list.items.push(lastItem);
      stack.push(lastItem);
    } else if (lastItem && raw.trim()) {
      lastItem.text += " " + raw.trim(); // continuation line
    }
  }
  const renderItems = list => {
    const tag = list.ordered ? "ol" : "ul";
    const start = list.ordered && list.start !== 1 ? ` start="${list.start}"` : "";
    return `<${tag}${start}>${list.items.map(item => `<li>${renderInline(item.text)}${(item.lists || []).map(renderItems).join("")}</li>`).join("")}</${tag}>`;
  };
  return root.children.map(renderItems).join("\n");
}

/**
 * Render Markdown to HTML.
 * @param {string} markdown
 * @param {object} [options]
 * @param {number} [options.minHeading=2] Lowest heading level used. The page title is
 *   the only <h1>, so "# x" and "## x" both become <h2>; "### x" stays <h3>.
 */
export function markdownToHtml(markdown = "", { minHeading = 2 } = {}) {
  const lines = String(markdown).replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let i = 0;
  let paragraph = [];
  const flush = () => {
    if (!paragraph.length) return;
    // A line ending in two spaces is a line break; other line breaks are spaces.
    const text = paragraph.map((l, n) => (n < paragraph.length - 1 && / {2,}$/.test(l) ? l.replace(/ +$/, "") + "\\\n" : l.trim())).join("\n");
    out.push(`<p>${renderInline(text).replace(/\n/g, " ")}</p>`);
    paragraph = [];
  };

  while (i < lines.length) {
    const line = lines[i];

    if (isBlank(line)) { flush(); i++; continue; }

    const fence = line.match(FENCE);
    if (fence) {
      flush();
      const marker = fence[1];
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(marker)) body.push(lines[i++]);
      i++; // closing fence
      out.push(`<pre><code>${escapeHtml(body.join("\n"))}</code></pre>`);
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      flush();
      const level = Math.min(6, Math.max(minHeading, heading[1].length));
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      i++;
      continue;
    }

    if (HR.test(line)) {
      flush();
      out.push("<hr>");
      i++;
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      flush();
      const block = [line, lines[i + 1]];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && !isBlank(lines[i])) block.push(lines[i++]);
      out.push(renderTable(block));
      continue;
    }

    if (/^ {0,3}>/.test(line)) {
      flush();
      const block = [];
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) block.push(lines[i++].replace(/^ {0,3}> ?/, ""));
      out.push(`<blockquote>${markdownToHtml(block.join("\n"), { minHeading })}</blockquote>`);
      continue;
    }

    if (LIST_ITEM.test(line)) {
      flush();
      const block = [];
      while (i < lines.length) {
        const l = lines[i];
        if (LIST_ITEM.test(l)) { block.push(l); i++; continue; }
        if (isBlank(l)) {
          // A blank line ends the list unless the next line continues it.
          const next = lines[i + 1];
          if (next !== undefined && (LIST_ITEM.test(next) || (indentOf(next) >= 2 && next.trim()))) { i++; continue; }
          break;
        }
        if (indentOf(l) >= 2) { block.push(l); i++; continue; }
        break;
      }
      out.push(renderList(block));
      continue;
    }

    paragraph.push(line.replace(/^ +/, ""));
    i++;
  }
  flush();
  return out.join("\n");
}

/** Plain text (for descriptions, reading time and search). */
export function markdownToPlainText(markdown = "") {
  return String(markdown)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*([-*+]|\d+[.)])\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\|/g, " ")
    .replace(/[*_`]/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function wordCount(markdown = "") {
  return markdownToPlainText(markdown).split(/\s+/).filter(Boolean).length;
}

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.dirname(__dirname);

const mdPath = path.join(projectRoot, "docs", "FocusFlowAI_Complete_Project_Journey.md");
const pdfPath = path.join(projectRoot, "docs", "FocusFlowAI_Complete_Project_Journey.pdf");

console.log("Reading markdown from:", mdPath);
let mdContent = fs.readFileSync(mdPath, "utf8");

// Convert local image paths to base64 Data URLs so Puppeteer embeds them reliably
mdContent = mdContent.replace(/!\[(.*?)\]\((docs\/screenshots\/.*?)\)/g, (match, alt, relPath) => {
  const fullPath = path.join(projectRoot, relPath);
  if (fs.existsSync(fullPath)) {
    const ext = path.extname(fullPath).slice(1);
    const base64 = fs.readFileSync(fullPath).toString("base64");
    return `![${alt}](data:image/${ext};base64,${base64})`;
  }
  return match;
});

// A robust, zero-dependency Markdown to HTML converter
function markdownToHtml(md) {
  let html = md;

  // Escape HTML entities inside inline code first
  html = html.replace(/`([^`]+)`/g, (m, code) => {
    return (
      "<code>" + code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") + "</code>"
    );
  });

  // Code blocks ```lang ... ```
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (m, lang, code) => {
    const escaped = code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return `<pre class="code-block ${lang}"><code>${escaped}</code></pre>`;
  });

  // Tables
  html = html.replace(/((?:\|(?:[^\n]+)\|\r?\n)+)/g, (match) => {
    const lines = match.trim().split(/\r?\n/);
    if (lines.length < 2) return match;
    const headerLine = lines[0];
    const dividerLine = lines[1];
    if (!dividerLine.includes("---")) return match;

    const headers = headerLine
      .split("|")
      .slice(1, -1)
      .map((h) => h.trim());
    const rows = lines.slice(2).map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim()),
    );

    let tableHtml = '<table class="data-table"><thead><tr>';
    headers.forEach((h) => {
      tableHtml += `<th>${h}</th>`;
    });
    tableHtml += "</tr></thead><tbody>";
    rows.forEach((r) => {
      tableHtml += "<tr>";
      r.forEach((c) => {
        tableHtml += `<td>${c}</td>`;
      });
      tableHtml += "</tr>";
    });
    tableHtml += "</tbody></table>";
    return tableHtml;
  });

  // Headers
  html = html.replace(/^###### (.*$)/gim, "<h6>$1</h6>");
  html = html.replace(/^##### (.*$)/gim, "<h5>$1</h5>");
  html = html.replace(/^#### (.*$)/gim, "<h4>$1</h4>");
  html = html.replace(/^### (.*$)/gim, "<h3>$1</h3>");
  html = html.replace(/^## (.*$)/gim, '<h2 class="section-title">$1</h2>');
  html = html.replace(/^# (.*$)/gim, '<h1 class="document-title">$1</h1>');

  // Blockquotes
  html = html.replace(/^\> (.*$)/gim, "<blockquote>$1</blockquote>");

  // Images
  html = html.replace(
    /!\[(.*?)\]\((.*?)\)/g,
    '<div class="img-container"><img src="$2" alt="$1" /><p class="caption">$1</p></div>',
  );

  // Links
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');

  // Bold & Italic
  html = html.replace(/\*\*\*(.*?)\*\*\*/g, "<strong><em>$1</em></strong>");
  html = html.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*(.*?)\*/g, "<em>$1</em>");

  // Math equations $...$ and $$...$$
  html = html.replace(/\$\$([\s\S]*?)\$\$/g, '<div class="math-block"><code>$1</code></div>');
  html = html.replace(/\$([^\$\n]+)\$/g, '<span class="math-inline"><code>$1</code></span>');

  // Horizontal rules
  html = html.replace(/^---$/gim, '<hr class="divider" />');

  // Unordered list items
  html = html.replace(/^\s*-\s+(.*$)/gim, "<li>$1</li>");
  // Ordered list items
  html = html.replace(/^\s*\d+\.\s+(.*$)/gim, '<li class="ordered">$1</li>');

  // Wrap lists
  html = html.replace(
    /(<li>(?:(?!<li class="ordered">)[\s\S])*?<\/li>)/gim,
    (m) => `<ul>${m}</ul>`,
  );
  html = html.replace(
    /(<li class="ordered">[\s\S]*?<\/li>)/gim,
    (m) => `<ol>${m.replace(/class="ordered"/g, "")}</ol>`,
  );

  // Paragraphs
  const split = html.split(/\n\n+/);
  html = split
    .map((chunk) => {
      const trimmed = chunk.trim();
      if (
        trimmed.startsWith("<h") ||
        trimmed.startsWith("<table") ||
        trimmed.startsWith("<pre") ||
        trimmed.startsWith("<div") ||
        trimmed.startsWith("<ul") ||
        trimmed.startsWith("<ol") ||
        trimmed.startsWith("<blockquote") ||
        trimmed.startsWith("<hr")
      ) {
        return trimmed;
      }
      return `<p>${trimmed.replace(/\n/g, "<br />")}</p>`;
    })
    .join("\n\n");

  return html;
}

const bodyHtml = markdownToHtml(mdContent);

const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>FocusFlow AI — Complete Project Journey</title>
  <style>
    @page {
      size: A4;
      margin: 20mm 15mm 20mm 15mm;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 10pt;
      line-height: 1.6;
      color: #1e293b;
      margin: 0;
      padding: 0;
    }
    .document-title {
      font-size: 24pt;
      color: #0f172a;
      border-bottom: 2px solid #3b82f6;
      padding-bottom: 8px;
      margin-top: 0;
      margin-bottom: 8px;
    }
    .section-title {
      font-size: 16pt;
      color: #1e3a8a;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 6px;
      margin-top: 24pt;
      margin-bottom: 12pt;
      page-break-after: avoid;
    }
    h3 {
      font-size: 12pt;
      color: #1e293b;
      margin-top: 16pt;
      margin-bottom: 6pt;
      page-break-after: avoid;
    }
    h4 {
      font-size: 11pt;
      color: #334155;
      margin-top: 12pt;
      margin-bottom: 4pt;
      page-break-after: avoid;
    }
    p {
      margin: 0 0 10pt 0;
      text-align: justify;
    }
    strong {
      color: #0f172a;
    }
    a {
      color: #2563eb;
      text-decoration: none;
    }
    blockquote {
      margin: 12pt 0;
      padding: 8pt 14pt;
      background-color: #f1f5f9;
      border-left: 4px solid #3b82f6;
      font-style: italic;
      color: #334155;
    }
    .code-block {
      background-color: #0f172a;
      color: #f8fafc;
      padding: 10pt 12pt;
      border-radius: 6px;
      font-family: "Consolas", "Courier New", monospace;
      font-size: 8.5pt;
      line-height: 1.45;
      overflow-x: auto;
      margin: 10pt 0;
      page-break-inside: avoid;
    }
    code {
      font-family: "Consolas", "Courier New", monospace;
      font-size: 9pt;
      background-color: #f1f5f9;
      padding: 1.5pt 4pt;
      border-radius: 3pt;
      color: #0f172a;
    }
    pre code {
      background-color: transparent;
      padding: 0;
      color: inherit;
    }
    .math-block {
      background-color: #f8fafc;
      border: 1px solid #e2e8f0;
      padding: 8pt 12pt;
      border-radius: 6px;
      margin: 10pt 0;
      text-align: center;
      font-size: 9.5pt;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      margin: 12pt 0;
      font-size: 8.5pt;
      page-break-inside: avoid;
    }
    .data-table th, .data-table td {
      border: 1px solid #cbd5e1;
      padding: 6pt 8pt;
      text-align: left;
    }
    .data-table th {
      background-color: #f1f5f9;
      font-weight: 600;
      color: #0f172a;
    }
    .data-table tr:nth-child(even) {
      background-color: #f8fafc;
    }
    .img-container {
      margin: 16pt 0;
      text-align: center;
      page-break-inside: avoid;
    }
    .img-container img {
      max-width: 95%;
      height: auto;
      border-radius: 6px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.12);
      border: 1px solid #e2e8f0;
    }
    .caption {
      font-size: 8pt;
      color: #64748b;
      margin-top: 4pt;
      font-style: italic;
    }
    .divider {
      border: 0;
      height: 1px;
      background: #e2e8f0;
      margin: 20pt 0;
    }
    ul, ol {
      margin: 0 0 10pt 18pt;
      padding: 0;
    }
    li {
      margin-bottom: 4pt;
    }
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;

const tempHtmlPath = path.join(projectRoot, "docs", "temp_pdf_render.html");
fs.writeFileSync(tempHtmlPath, fullHtml, "utf8");

console.log("Rendering PDF via Puppeteer...");
(async () => {
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });
  const page = await browser.newPage();
  await page.setContent(fullHtml, { waitUntil: "load" });

  await page.pdf({
    path: pdfPath,
    format: "A4",
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate:
      '<div style="font-size: 8pt; font-family: sans-serif; color: #94a3b8; width: 100%; text-align: right; padding-right: 15mm;">FocusFlow AI — Complete Engineering & Product Journey</div>',
    footerTemplate:
      '<div style="font-size: 8pt; font-family: sans-serif; color: #94a3b8; width: 100%; text-align: center;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
    margin: {
      top: "25mm",
      bottom: "25mm",
      left: "15mm",
      right: "15mm",
    },
  });

  await browser.close();

  if (fs.existsSync(tempHtmlPath)) {
    fs.unlinkSync(tempHtmlPath);
  }

  const stats = fs.statSync(pdfPath);
  console.log(
    `PDF successfully generated: ${pdfPath} (${(stats.size / 1024 / 1024).toFixed(2)} MB)`,
  );
})();

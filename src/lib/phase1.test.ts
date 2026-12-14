import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatCount,
  formatDate,
  formatDuration,
  formatLongDate,
  formatShortDate,
  parseDateValue,
  pluralize,
} from "./format.ts";
import { parseMarkdownBlocks } from "./markdown.ts";

describe("format helpers", () => {
  it("handles singular and plural forms dynamically", () => {
    assert.equal(pluralize(0, "day"), "days");
    assert.equal(pluralize(1, "day"), "day");
    assert.equal(pluralize(2, "day"), "days");
    assert.equal(formatCount(1, "entry", "entries"), "1 entry");
    assert.equal(formatCount(0, "entry", "entries"), "0 entries");
    assert.equal(formatCount(5, "completion"), "5 completions");
  });

  it("formats durations consistently", () => {
    assert.equal(formatDuration(0), "0m");
    assert.equal(formatDuration(45), "45m");
    assert.equal(formatDuration(60), "1h");
    assert.equal(formatDuration(90), "1h 30m");
  });

  it("parses YYYY-MM-DD in local calendar without UTC day shift", () => {
    const d = parseDateValue("2026-12-14");
    assert.ok(d);
    assert.equal(d.getFullYear(), 2026);
    assert.equal(d.getMonth(), 11);
    assert.equal(d.getDate(), 14);
    assert.equal(formatDate("2026-12-14"), "Dec 14, 2026");
    assert.equal(formatShortDate("2026-12-14"), "Dec 14");
    assert.match(formatLongDate("2026-12-14"), /Dec 14, 2026/);
    assert.equal(formatDate(null), "—");
  });
});

describe("markdown parser", () => {
  it("parses headings, lists, quotes, paragraphs, and fenced code blocks", () => {
    const md = [
      "## Weekly Focus Summary",
      "",
      "You logged **6.4h** of deep work.",
      "",
      "- Keep mornings protected",
      "- Limit reels to 20m",
      "",
      "1. Plan tomorrow",
      "2. Start with Study",
      "",
      "> Small daily improvements compound.",
      "",
      "```ts",
      "const score = 82;",
      "```",
    ].join("\n");

    const blocks = parseMarkdownBlocks(md);
    assert.deepEqual(
      blocks.map((b) => b.type),
      ["heading", "paragraph", "ul", "ol", "blockquote", "code"],
    );
    assert.equal(blocks[0].type === "heading" ? blocks[0].level : 0, 2);
    assert.equal(blocks[2].type === "ul" ? blocks[2].items.length : 0, 2);
    assert.equal(blocks[3].type === "ol" ? blocks[3].items.length : 0, 2);
    assert.equal(blocks[5].type === "code" ? blocks[5].lang : "", "ts");
    assert.equal(blocks[5].type === "code" ? blocks[5].code : "", "const score = 82;");
  });

  it("handles unclosed fenced code blocks gracefully while streaming", () => {
    const blocks = parseMarkdownBlocks('```json\n{"ok":true}');
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0].type, "code");
    if (blocks[0].type === "code") {
      assert.equal(blocks[0].lang, "json");
      assert.equal(blocks[0].code, '{"ok":true}');
    }
  });
});

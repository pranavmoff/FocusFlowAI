import { Fragment, type ReactNode } from "react";
import { parseMarkdownBlocks } from "@/lib/markdown";

/** Safe, dependency-free React Markdown renderer supporting headings, lists, code blocks, quotes, and inline formatting. */
export function MarkdownRenderer({ content }: { content: string }) {
  const blocks = parseMarkdownBlocks(content);
  return (
    <div className="space-y-2.5 text-sm leading-relaxed break-words">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case "code":
            return (
              <div
                key={idx}
                className="overflow-hidden rounded-xl border border-border/60 bg-background/80"
              >
                {block.lang && (
                  <div className="border-b border-border/60 px-3 py-1 text-[10px] uppercase tracking-widest text-muted-foreground">
                    {block.lang}
                  </div>
                )}
                <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-foreground">
                  <code>{block.code}</code>
                </pre>
              </div>
            );
          case "heading": {
            const cls =
              block.level === 1
                ? "font-display text-base font-semibold text-foreground pt-1"
                : block.level === 2
                  ? "font-display text-[15px] font-semibold text-foreground pt-1"
                  : "font-display text-sm font-semibold text-foreground pt-0.5";
            return (
              <p key={idx} className={cls}>
                {renderInline(block.text)}
              </p>
            );
          }
          case "ul":
            return (
              <ul key={idx} className="list-disc space-y-1 pl-5">
                {block.items.map((item, i) => (
                  <li key={i}>{renderInline(item)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={idx} className="list-decimal space-y-1 pl-5">
                {block.items.map((item, i) => (
                  <li key={i}>{renderInline(item)}</li>
                ))}
              </ol>
            );
          case "blockquote":
            return (
              <blockquote
                key={idx}
                className="border-l-2 border-primary/60 pl-3 text-muted-foreground italic"
              >
                {renderInline(block.text)}
              </blockquote>
            );
          case "hr":
            return <hr key={idx} className="border-border/60" />;
          case "paragraph":
            return (
              <p key={idx} className="whitespace-pre-line">
                {renderInline(block.text)}
              </p>
            );
        }
      })}
    </div>
  );
}

const INLINE_TOKEN_RE =
  /(`[^`\n]+`|\*\*[^*\n]+?\*\*|__[^_\n]+?__|\*[^*\n]+?\*|_[^_\n]+?_|\[[^\]\n]+\]\((https?:\/\/[^)\s]+)\))/g;

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;

  for (const match of text.matchAll(INLINE_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      nodes.push(<Fragment key={key++}>{text.slice(lastIndex, idx)}</Fragment>);
    }

    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key++}
          className="rounded bg-background/70 px-1.5 py-0.5 font-mono text-[12px] text-primary"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (
      (token.startsWith("**") && token.endsWith("**")) ||
      (token.startsWith("__") && token.endsWith("__"))
    ) {
      nodes.push(
        <strong key={key++} className="font-semibold text-foreground">
          {renderInline(token.slice(2, -2))}
        </strong>,
      );
    } else if (
      (token.startsWith("*") && token.endsWith("*")) ||
      (token.startsWith("_") && token.endsWith("_"))
    ) {
      nodes.push(<em key={key++}>{renderInline(token.slice(1, -1))}</em>);
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
      if (linkMatch) {
        nodes.push(
          <a
            key={key++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-2 hover:opacity-80"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        nodes.push(<Fragment key={key++}>{token}</Fragment>);
      }
    }

    lastIndex = idx + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(<Fragment key={key++}>{text.slice(lastIndex)}</Fragment>);
  }

  return nodes.length > 0 ? nodes : [text];
}

import React, { useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { CitationSource } from "../../types";

interface ChatMarkdownProps {
  content: string;
  citations?: CitationSource[];
  renderCitation: (citation: CitationSource, index: number, key: string) => React.ReactNode;
}

/**
 * Converts \( ... \) and \[ ... \] LaTeX delimiters to $...$ and $$...$$
 * for remark-math while leaving fenced and inline code blocks untouched.
 */
export function normalizeLatexDelimiters(raw: string): string {
  if (!raw) return "";

  // Split by fenced code blocks (backtick or tilde) and inline code spans so code is never altered
  const segments = raw.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g);

  return segments
    .map((segment, idx) => {
      // Odd indices are code blocks/spans matched by the capturing group
      if (idx % 2 === 1) return segment;

      // Convert block math \[ ... \] -> $$\n...\n$$
      let normalized = segment.replace(/\\\[([\s\S]*?)\\\]/g, (_match, expr: string) => {
        const trimmed = expr.trim();
        return `\n$$\n${trimmed}\n$$\n`;
      });

      // Convert inline math \( ... \) -> $...$
      normalized = normalized.replace(/\\\(([\s\S]*?)\\\)/g, (_match, expr: string) => {
        const trimmed = expr.trim();
        return `$${trimmed}$`;
      });

      return normalized;
    })
    .join("");
}

/**
 * Recursively replaces [N] citation markers in plain text nodes with interactive CitationChip nodes,
 * skipping code and KaTeX math subtrees.
 */
function injectCitations(
  nodes: React.ReactNode,
  citations: CitationSource[],
  renderCitation: (citation: CitationSource, index: number, key: string) => React.ReactNode,
  keyPrefix = "cit"
): React.ReactNode {
  if (!citations.length) return nodes;

  return React.Children.map(nodes, (child, childIdx) => {
    if (typeof child === "string") {
      if (!/\[\d+\]/.test(child)) return child;

      const parts = child.split(/(\[\d+\])/g);
      return parts.map((part, partIdx) => {
        const match = part.match(/^\[(\d+)\]$/);
        if (match && match[1]) {
          const citationIndex = parseInt(match[1], 10);
          const citationObj = citations[citationIndex - 1];
          if (citationObj) {
            return renderCitation(
              citationObj,
              citationIndex,
              `${keyPrefix}-${childIdx}-${partIdx}`
            );
          }
        }
        return part;
      });
    }

    if (React.isValidElement<{ children?: React.ReactNode; className?: string; "data-code"?: string }>(child)) {
      const className = child.props?.className || "";
      const tagName = typeof child.type === "string" ? child.type : "";
      if (
        tagName === "code" ||
        tagName === "pre" ||
        child.props?.["data-code"] === "true" ||
        className.includes("katex")
      ) {
        return child;
      }

      if (child.props?.children !== undefined) {
        return React.cloneElement(child, {
          children: injectCitations(
            child.props.children,
            citations,
            renderCitation,
            `${keyPrefix}-${childIdx}`
          ),
        });
      }
    }

    return child;
  });
}

export const ChatMarkdown: React.FC<ChatMarkdownProps> = ({
  content,
  citations = [],
  renderCitation,
}) => {
  const normalizedContent = useMemo(() => normalizeLatexDelimiters(content), [content]);

  const components: Components = useMemo(
    () => ({
      h1: ({ children }) => (
        <h1
          style={{ fontFamily: "var(--font-serif)", color: "var(--text-primary)" }}
          className="text-base sm:text-lg font-bold mt-4 mb-2 leading-snug"
        >
          {injectCitations(children, citations, renderCitation, "h1")}
        </h1>
      ),
      h2: ({ children }) => (
        <h2
          style={{ fontFamily: "var(--font-serif)", color: "var(--text-primary)" }}
          className="text-sm sm:text-base font-bold mt-3.5 mb-1.5 leading-snug"
        >
          {injectCitations(children, citations, renderCitation, "h2")}
        </h2>
      ),
      h3: ({ children }) => (
        <h3
          style={{ fontFamily: "var(--font-serif)", color: "var(--text-primary)" }}
          className="text-xs sm:text-sm font-bold mt-3 mb-1.5 leading-snug"
        >
          {injectCitations(children, citations, renderCitation, "h3")}
        </h3>
      ),
      h4: ({ children }) => (
        <h4
          style={{ fontFamily: "var(--font-serif)", color: "var(--text-primary)" }}
          className="text-xs sm:text-sm font-semibold mt-2.5 mb-1 leading-snug"
        >
          {injectCitations(children, citations, renderCitation, "h4")}
        </h4>
      ),
      p: ({ children }) => (
        <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed mb-2.5 last:mb-0">
          {injectCitations(children, citations, renderCitation, "p")}
        </p>
      ),
      ul: ({ children }) => (
        <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed mb-2.5">
          {children}
        </ul>
      ),
      ol: ({ start, children }) => (
        <ol
          start={start}
          className="list-decimal pl-5 space-y-1 text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed mb-2.5"
        >
          {children}
        </ol>
      ),
      li: ({ children }) => (
        <li className="leading-relaxed">
          {injectCitations(children, citations, renderCitation, "li")}
        </li>
      ),
      blockquote: ({ children }) => (
        <blockquote
          style={{
            borderLeft: "3px solid var(--color-success)",
            backgroundColor: "var(--surface-muted)",
            borderRadius: "0 var(--radius-sm) var(--radius-sm) 0",
          }}
          className="pl-3.5 pr-3 py-2 my-2.5 text-xs sm:text-sm text-neutral-700 italic"
        >
          {injectCitations(children, citations, renderCitation, "bq")}
        </blockquote>
      ),
      table: ({ children }) => (
        <div
          style={{
            borderColor: "var(--border-default)",
            borderRadius: "var(--radius-md)",
          }}
          className="w-full overflow-x-auto my-3 border"
        >
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            {children}
          </table>
        </div>
      ),
      thead: ({ children }) => (
        <thead style={{ backgroundColor: "var(--surface-muted)" }}>{children}</thead>
      ),
      tr: ({ children }) => (
        <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>{children}</tr>
      ),
      th: ({ children }) => (
        <th className="px-3 py-2 font-semibold text-[var(--text-primary)] whitespace-nowrap">
          {injectCitations(children, citations, renderCitation, "th")}
        </th>
      ),
      td: ({ children }) => (
        <td className="px-3 py-2 text-[var(--text-primary)] align-top">
          {injectCitations(children, citations, renderCitation, "td")}
        </td>
      ),
      pre: ({ children }) => (
        <pre
          data-code="true"
          style={{
            backgroundColor: "var(--surface-muted)",
            borderColor: "var(--border-default)",
            borderRadius: "var(--radius-md)",
          }}
          className="border p-3 my-2.5 overflow-x-auto font-mono text-xs leading-relaxed text-[var(--text-primary)]"
        >
          {children}
        </pre>
      ),
      code: ({ className, children, ...props }) => {
        const isBlock = Boolean(className && className.includes("language-"));
        if (isBlock) {
          return (
            <code data-code="true" className={`font-mono text-xs ${className}`} {...props}>
              {children}
            </code>
          );
        }
        return (
          <code
            data-code="true"
            style={{
              backgroundColor: "var(--surface-muted)",
              borderRadius: "var(--radius-sm)",
            }}
            className="px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--text-primary)]"
            {...props}
          >
            {children}
          </code>
        );
      },
      a: ({ href, children }) => (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--sky-dark)] underline underline-offset-2 hover:opacity-80 transition-opacity"
        >
          {children}
        </a>
      ),
      hr: () => (
        <hr style={{ borderColor: "var(--border-subtle)" }} className="my-3 border-t" />
      ),
    }),
    [citations, renderCitation]
  );

  return (
    <div className="chat-markdown-body min-w-0 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
        components={components}
      >
        {normalizedContent}
      </ReactMarkdown>
    </div>
  );
};

export default ChatMarkdown;

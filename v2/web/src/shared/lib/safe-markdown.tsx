// SafeMarkdown (PLAN W9): the ONE renderer for user-written Markdown (knowledge bodies, task
// descriptions). Raw HTML is never rendered (`skipHtml`, no rehype-raw), there is no
// dangerouslySetInnerHTML, and every URL goes through an allowlist. Heavy (react-markdown + GFM):
// import it only through `LazySafeMarkdown` (src/shared/lib/lazy-safe-markdown.tsx).
import { useLingui } from "@lingui/react/macro";
import type { ComponentPropsWithoutRef } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { cn } from "@/shared/lib/utils";

/**
 * URL allowlist: http(s), mailto and relative URLs (path, `#hash`, `?query`). Everything else
 * (javascript:, data:, vbscript:, file:, …) becomes "" and the link/image is rendered as text.
 * Control characters and whitespace are stripped first so "java\tscript:" can't sneak through.
 */
export function safeUrl(url: string): string {
  const value = url.replace(/[\u0000- \u007f-\u009f]/g, "");
  const colon = value.indexOf(":");
  const firstDelimiter = value.search(/[/?#]/);
  // No scheme (no colon, or the colon comes after a path/query/hash delimiter): relative.
  if (colon === -1 || (firstDelimiter !== -1 && colon > firstDelimiter)) return value;
  const scheme = value.slice(0, colon).toLowerCase();
  return scheme === "http" || scheme === "https" || scheme === "mailto" ? value : "";
}

/** Same-origin path ("/files/x.png", "img.png"), not protocol-relative ("//host"). */
function isSameOriginPath(url: string): boolean {
  return url !== "" && !url.startsWith("//") && !/^[a-z][a-z0-9+.-]*:/i.test(url);
}

type Props<T extends keyof React.JSX.IntrinsicElements> = ComponentPropsWithoutRef<T> & {
  node?: unknown;
};

const heading = "font-heading text-foreground scroll-mt-(--shell-header-h) text-pretty";
const headingClass = [
  cn(heading, "mt-8 mb-3 text-xl font-bold tracking-[-0.01em]"),
  cn(heading, "mt-6 mb-2 text-lg font-semibold"),
  cn(heading, "mt-5 mb-2 text-base font-semibold"),
  cn(heading, "mt-4 mb-2 text-sm font-semibold"),
] as const;

const headingCache = new Map<number, Components>();

/**
 * Headings shift down by `offset` (default 1: a Markdown "#" becomes <h2> under the page <h1>).
 * Cached per offset so component identities are stable across renders (no remounts).
 */
function headingComponents(offset: number): Components {
  const cached = headingCache.get(offset);
  if (cached) return cached;
  const make = (level: number) => {
    const shifted = Math.min(6, level + offset);
    const Tag = `h${shifted}` as "h2";
    const className = headingClass[Math.min(headingClass.length - 1, Math.max(0, shifted - 2))];
    return function MarkdownHeading({ node: _node, ...props }: Props<"h2">) {
      return <Tag {...props} className={className} />;
    };
  };
  const result = { h1: make(1), h2: make(2), h3: make(3), h4: make(4), h5: make(5), h6: make(6) };
  headingCache.set(offset, result);
  return result;
}

function MarkdownLink({ node: _node, href = "", children, ...props }: Props<"a">) {
  if (!href) return <span>{children}</span>;
  const external = !isSameOriginPath(href) && !href.startsWith("#");
  return (
    <a
      {...props}
      href={href}
      className="font-medium text-primary underline underline-offset-4 hover:no-underline"
      {...(external ? { target: "_blank", rel: "noopener noreferrer nofollow ugc" } : {})}
    >
      {children}
    </a>
  );
}

function MarkdownImage({ node: _node, src, alt = "" }: Props<"img">) {
  const { t } = useLingui();
  const url = typeof src === "string" ? src : "";
  // Only same-origin images load (CSP img-src 'self'); others become a plain link, never a request.
  if (!isSameOriginPath(url)) {
    const label = alt || t`Image`;
    return url ? (
      <MarkdownLink href={url}>{t`Image: ${label}`}</MarkdownLink>
    ) : (
      <span>{label}</span>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="my-4 h-auto max-w-full rounded-lg"
    />
  );
}

function MarkdownTable({ node: _node, ...props }: Props<"table">) {
  const { t } = useLingui();
  // Wide tables scroll inside their own focusable region (keyboard scrolling, WCAG 2.1.1).
  return (
    <div
      role="region"
      aria-label={t`Table`}
      tabIndex={0}
      className="my-4 max-w-full overflow-x-auto rounded-lg border focus-visible:outline-2 focus-visible:outline-ring"
    >
      <table {...props} className="w-full border-collapse text-sm" />
    </div>
  );
}

const staticComponents: Components = {
  a: MarkdownLink,
  img: MarkdownImage,
  table: MarkdownTable,
  p: ({ node: _node, ...props }) => <p {...props} className="my-3" />,
  ul: ({ node: _node, className, ...props }) => (
    <ul
      {...props}
      className={cn(
        "my-3 grid list-disc gap-1 ps-6",
        className?.includes("contains-task-list") && "list-none ps-1",
      )}
    />
  ),
  ol: ({ node: _node, ...props }) => (
    <ol {...props} className="my-3 grid list-decimal gap-1 ps-6 marker:font-numeric" />
  ),
  li: ({ node: _node, ...props }) => <li {...props} className="ps-1" />,
  input: ({ node: _node, ...props }) => (
    // GFM task list items: read-only checkboxes.
    <input {...props} disabled className="me-2 size-4 translate-y-0.5 accent-primary" />
  ),
  blockquote: ({ node: _node, ...props }) => (
    <blockquote {...props} className="my-4 border-s-4 ps-4 text-muted-foreground" />
  ),
  hr: ({ node: _node, ...props }) => <hr {...props} className="my-6" />,
  pre: ({ node: _node, ...props }) => (
    <pre
      {...props}
      tabIndex={0}
      className="my-4 max-w-full overflow-x-auto rounded-lg bg-muted p-4 font-mono text-[0.8125rem]/6 [&>code]:bg-transparent [&>code]:p-0"
    />
  ),
  code: ({ node: _node, ...props }) => (
    <code {...props} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.875em]" />
  ),
  th: ({ node: _node, ...props }) => (
    <th {...props} className="border-b bg-muted px-3 py-2 text-start align-bottom font-semibold" />
  ),
  td: ({ node: _node, ...props }) => <td {...props} className="border-t px-3 py-2 align-top" />,
};

const remarkPlugins = [remarkGfm];

export interface SafeMarkdownProps {
  /** Raw Markdown from the API (never HTML). */
  children: string;
  /** Levels to shift headings by (default 1: "#" renders as <h2>). */
  headingOffset?: number;
  className?: string;
}

export function SafeMarkdown({ children, headingOffset = 1, className }: SafeMarkdownProps) {
  const { t } = useLingui();
  const components: Components = { ...staticComponents, ...headingComponents(headingOffset) };
  return (
    <div
      className={cn(
        "max-w-[65ch] text-sm/6 [overflow-wrap:anywhere] text-foreground md:text-base/7 [&>:first-child]:mt-0 [&>:last-child]:mb-0",
        className,
      )}
    >
      <Markdown
        skipHtml
        urlTransform={safeUrl}
        remarkPlugins={remarkPlugins}
        remarkRehypeOptions={{
          footnoteLabel: t`Footnotes`,
          footnoteBackLabel: t`Back to reference`,
        }}
        components={components}
      >
        {children}
      </Markdown>
    </div>
  );
}

export default SafeMarkdown;

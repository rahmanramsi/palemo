import { useLingui } from "@lingui/react/macro";
import { ChevronRightIcon } from "lucide-react";
import { Component, type ComponentPropsWithoutRef, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { isNestedTooDeep } from "@/shared/editor/markdown-content";
import { CalloutLabel } from "@/shared/lib/callout-label";
import { calloutKinds, remarkBlocks } from "@/shared/lib/markdown-blocks";
import { headingClass, headingTag, markdownClass } from "@/shared/lib/markdown-classes";
import { safeUrl } from "@/shared/lib/safe-markdown-url";
import { cn } from "@/shared/lib/utils";

function isSameOriginPath(url: string): boolean {
  return url !== "" && !url.startsWith("//") && !/^[a-z][a-z0-9+.-]*:/i.test(url);
}

type Props<T extends keyof React.JSX.IntrinsicElements> = ComponentPropsWithoutRef<T> & {
  node?: unknown;
};

const headingCache = new Map<number, Components>();

function headingComponents(offset: number): Components {
  const cached = headingCache.get(offset);
  if (cached) return cached;
  const make = (level: number) => {
    const Tag = headingTag(level, offset);
    const className = headingClass(level, offset);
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
      className={markdownClass.link}
      {...(external ? { target: "_blank", rel: "noopener noreferrer nofollow ugc" } : {})}
    >
      {children}
    </a>
  );
}

function MarkdownImage({ node: _node, src, alt = "" }: Props<"img">) {
  const { t } = useLingui();
  const url = typeof src === "string" ? src : "";
  const blockedByCspImgSrcSelf = !isSameOriginPath(url);
  if (blockedByCspImgSrcSelf) {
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

function MarkdownCallout({
  node: _node,
  children,
  "data-callout": value,
}: Props<"aside"> & { "data-callout"?: string }) {
  const kind = calloutKinds.find((k) => k === value) ?? "note";
  return (
    <aside data-callout={kind} className={markdownClass.callout}>
      <CalloutLabel kind={kind} />
      <div className={markdownClass.calloutBody}>{children}</div>
    </aside>
  );
}

const staticComponents: Components = {
  aside: MarkdownCallout,
  details: ({ node: _node, children }) => (
    <details className={markdownClass.toggle} data-markdown-toggle="">
      {children}
    </details>
  ),
  div: ({ node: _node, children }) => <div className={markdownClass.toggleContent}>{children}</div>,
  summary: ({ node: _node, children }) => (
    <summary className={markdownClass.toggleSummary}>
      <ChevronRightIcon aria-hidden="true" className={markdownClass.toggleIcon} />
      <span className="min-w-0 flex-1">{children}</span>
    </summary>
  ),
  a: MarkdownLink,
  img: MarkdownImage,
  table: MarkdownTable,
  p: ({ node: _node, ...props }) => <p {...props} className={markdownClass.paragraph} />,
  ul: ({ node: _node, className, ...props }) => (
    <ul
      {...props}
      className={cn(
        markdownClass.bulletList,
        className?.includes("contains-task-list") && markdownClass.taskList,
      )}
    />
  ),
  ol: ({ node: _node, ...props }) => <ol {...props} className={markdownClass.orderedList} />,
  li: ({ node: _node, className, ...props }) => (
    <li
      {...props}
      className={
        className?.includes("task-list-item") ? markdownClass.taskItem : markdownClass.listItem
      }
    />
  ),
  input: ({ node: _node, ...props }) => (
    <input {...props} disabled className={markdownClass.checkbox} />
  ),
  blockquote: ({ node: _node, ...props }) => (
    <blockquote {...props} className={markdownClass.blockquote} />
  ),
  hr: ({ node: _node, ...props }) => <hr {...props} className={markdownClass.rule} />,
  pre: ({ node: _node, ...props }) => (
    <pre {...props} tabIndex={0} className={markdownClass.codeBlock} />
  ),
  code: ({ node: _node, ...props }) => <code {...props} className={markdownClass.code} />,
  th: ({ node: _node, ...props }) => (
    <th {...props} className="border-b bg-muted px-3 py-2 text-start align-bottom font-semibold" />
  ),
  td: ({ node: _node, ...props }) => <td {...props} className="border-t px-3 py-2 align-top" />,
};

const remarkPlugins = [remarkGfm, remarkBlocks];

export interface SafeMarkdownProps {
  children: string;
  headingOffset?: number;
  className?: string;
}

class PlainTextOnFailure extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function SafeMarkdown(props: SafeMarkdownProps) {
  const plainText = (
    <p
      className={cn(
        "max-w-[72ch] text-sm/6 [overflow-wrap:anywhere] whitespace-pre-wrap md:text-base/7",
        props.className,
      )}
    >
      {props.children}
    </p>
  );
  if (isNestedTooDeep(props.children)) return plainText;
  return (
    <PlainTextOnFailure key={props.children} fallback={plainText}>
      <RenderedMarkdown {...props} />
    </PlainTextOnFailure>
  );
}

function RenderedMarkdown({ children, headingOffset = 1, className }: SafeMarkdownProps) {
  const { t } = useLingui();
  const components: Components = { ...staticComponents, ...headingComponents(headingOffset) };
  return (
    <div className={cn(markdownClass.root, className)}>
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

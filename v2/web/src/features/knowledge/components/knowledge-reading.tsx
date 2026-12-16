import { useLingui } from "@lingui/react/macro";
import { useRouter } from "@tanstack/react-router";
import { createContext, use, useEffect, useRef, type MouseEvent, type ReactNode } from "react";

import type { KnowledgeReadingBlock } from "@/api/generated/model/knowledgeReadingBlock";
import type { KnowledgeReadingImage } from "@/api/generated/model/knowledgeReadingImage";
import type { KnowledgeReadingInline } from "@/api/generated/model/knowledgeReadingInline";
import { appRouteOf } from "@/features/knowledge/editor/links";
import { LazySafeMarkdown } from "@/shared/lib/lazy-safe-markdown";
import { safeExternalUrl } from "@/shared/lib/safe-url";

const TextAlternative = createContext(false);

function isPlainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

function Inlines({ inlines }: { inlines: readonly KnowledgeReadingInline[] }) {
  const router = useRouter();
  const alternative = use(TextAlternative);
  const tabIndex = alternative ? -1 : undefined;
  return (
    <>
      {inlines.map((inline, i) => {
        const href = safeExternalUrl(inline.href);
        const route = href ? appRouteOf(href) : null;
        if (route) {
          return (
            <a
              key={i}
              href={route}
              tabIndex={tabIndex}
              data-slot="app-link"
              onClick={(event) => {
                if (!isPlainClick(event)) return;
                event.preventDefault();
                void router.navigate({ href: route });
              }}
              className="text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
            >
              {inline.text}
            </a>
          );
        }
        return href ? (
          <a
            key={i}
            href={href}
            tabIndex={tabIndex}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
          >
            {inline.text}
          </a>
        ) : (
          <span key={i}>{inline.text}</span>
        );
      })}
    </>
  );
}

const MEDIA_PREFIX = "/api/v1/knowledge/";

function sameOriginDocumentMediaSrc(src: unknown): string | null {
  if (typeof src !== "string" || !src.startsWith(MEDIA_PREFIX) || /[\\\s]/.test(src)) return null;
  try {
    const url = new URL(src, window.location.origin);
    if (url.origin !== window.location.origin || !url.pathname.startsWith(MEDIA_PREFIX))
      return null;
    if (url.pathname.split("/").some((part) => part === ".." || part === ".")) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

function Picture({ image }: { image: KnowledgeReadingImage }) {
  const alternative = use(TextAlternative);
  const src = sameOriginDocumentMediaSrc(image.src);
  if (!src) return null;
  const altOrDecorative = image.alt?.trim() ? image.alt : "";
  if (alternative) return altOrDecorative ? <p>{altOrDecorative}</p> : null;
  const { width, height } = image;
  if (width && height) {
    return (
      <img
        src={src}
        alt={altOrDecorative}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        style={{ aspectRatio: `${width} / ${height}` }}
        className="my-2 block h-auto max-w-full rounded-md object-contain"
      />
    );
  }
  return (
    <div className="my-2 aspect-[4/3] w-full max-w-xl overflow-hidden rounded-md bg-muted/40">
      <img
        src={src}
        alt={altOrDecorative}
        loading="lazy"
        decoding="async"
        className="size-full object-contain"
      />
    </div>
  );
}

export function headingAnchor(index: number): string {
  return `knowledge-heading-${index}`;
}

export type OutlineEntry = { id: string; level: number; text: string };

export function documentOutline(blocks: readonly KnowledgeReadingBlock[]): OutlineEntry[] {
  const out: OutlineEntry[] = [];
  blocks.forEach((block, i) => {
    if (block.type !== "heading" || block.image) return;
    const text = block.inlines
      .map((inline) => inline.text)
      .join("")
      .trim();
    if (text) out.push({ id: headingAnchor(i), level: block.level, text });
  });
  return out;
}

function Heading({ id, level, children }: { id: string; level: number; children: ReactNode }) {
  const n = Math.min(6, Math.max(2, level + 1));
  const className =
    n === 2
      ? "mt-6 font-heading text-xl font-semibold first:mt-0"
      : n === 3
        ? "mt-5 font-heading text-lg font-semibold first:mt-0"
        : "mt-4 font-heading text-base font-semibold first:mt-0";
  const Tag = `h${n}` as "h2" | "h3" | "h4" | "h5" | "h6";
  return (
    <Tag id={id} tabIndex={-1} className={`${className} scroll-mt-24 [overflow-wrap:anywhere]`}>
      {children}
    </Tag>
  );
}

type Group =
  | { kind: "block"; block: KnowledgeReadingBlock; key: number }
  | { kind: "list"; ordered: boolean; items: KnowledgeReadingBlock[]; key: number };

function group(blocks: readonly KnowledgeReadingBlock[]): Group[] {
  const out: Group[] = [];
  blocks.forEach((block, i) => {
    const last = out.at(-1);
    if (block.type === "list_item" && !block.image) {
      if (last?.kind === "list" && last.ordered === block.ordered) last.items.push(block);
      else out.push({ kind: "list", ordered: block.ordered, items: [block], key: i });
    } else {
      out.push({ kind: "block", block, key: i });
    }
  });
  return out;
}

function Table({ rows }: { rows: readonly string[][] }) {
  const [head, ...body] = rows;
  if (!head) return null;
  const hasHeader = body.length > 0;
  return (
    <div className="my-3 max-w-full overflow-x-auto rounded-lg border">
      <table className="w-full border-collapse text-sm">
        {hasHeader ? (
          <thead className="bg-muted/50">
            <tr>
              {head.map((cell, j) => (
                <th
                  key={j}
                  scope="col"
                  className="border-b px-3 py-2 text-start align-top font-medium whitespace-pre-line"
                >
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {(hasHeader ? body : [head]).map((row, i) => (
            <tr key={i} className="border-b last:border-b-0">
              {row.map((cell, j) => (
                <td
                  key={j}
                  className="px-3 py-2 align-top whitespace-pre-line [overflow-wrap:anywhere]"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function useOutOfTabOrder() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const apply = () => {
      for (const el of root.querySelectorAll<HTMLElement>("a[href], button, [tabindex]")) {
        if (el.tabIndex !== -1) el.tabIndex = -1;
      }
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return ref;
}

export function KnowledgeTextAlternative({
  label,
  blocks,
  markdown,
}: {
  label: string;
  blocks?: readonly KnowledgeReadingBlock[];
  markdown?: string | undefined;
}) {
  const ref = useOutOfTabOrder();
  return (
    <section ref={ref} aria-label={label} data-slot="document-text" className="sr-only">
      {blocks ? (
        <TextAlternative value>
          <KnowledgeReading blocks={blocks} />
        </TextAlternative>
      ) : (
        <LazySafeMarkdown fallbackLines={1}>{markdown ?? ""}</LazySafeMarkdown>
      )}
    </section>
  );
}

export function KnowledgeReading({ blocks }: { blocks: readonly KnowledgeReadingBlock[] }) {
  const { t } = useLingui();
  if (blocks.length === 0) return <p className="text-sm text-muted-foreground">{t`No text yet`}</p>;
  return (
    <div className="grid gap-2 text-base leading-relaxed" data-slot="knowledge-reading">
      {group(blocks).map((g) => {
        if (g.kind === "list") {
          const List = g.ordered ? "ol" : "ul";
          return (
            <List
              key={g.key}
              className={`grid gap-1 ps-6 ${g.ordered ? "list-decimal" : "list-disc"}`}
            >
              {g.items.map((item, i) => (
                <li
                  key={i}
                  className="[overflow-wrap:anywhere]"
                  style={
                    item.level > 0 ? { marginInlineStart: `${item.level * 1.5}rem` } : undefined
                  }
                >
                  <Inlines inlines={item.inlines} />
                </li>
              ))}
            </List>
          );
        }
        const { block } = g;
        if (block.image) return <Picture key={g.key} image={block.image} />;
        switch (block.type) {
          case "heading":
            return (
              <Heading key={g.key} id={headingAnchor(g.key)} level={block.level}>
                <Inlines inlines={block.inlines} />
              </Heading>
            );
          case "table":
            return <Table key={g.key} rows={block.rows} />;
          default:
            return block.inlines.length === 0 ? null : (
              <p key={g.key} className="[overflow-wrap:anywhere] whitespace-pre-line">
                <Inlines inlines={block.inlines} />
              </p>
            );
        }
      })}
    </div>
  );
}

import { useLingui } from "@lingui/react/macro";
import { useRouter } from "@tanstack/react-router";
import {
  createContext,
  Fragment,
  use,
  useEffect,
  useRef,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";

import type { KnowledgeReadingBlock } from "@/api/generated/model/knowledgeReadingBlock";
import type { KnowledgeReadingImage } from "@/api/generated/model/knowledgeReadingImage";
import type { KnowledgeReadingInline } from "@/api/generated/model/knowledgeReadingInline";
import type { KnowledgeReadingNumberStyle } from "@/api/generated/model/knowledgeReadingNumberStyle";
import { appRouteOf } from "@/features/knowledge/editor/links";
import {
  listTree,
  markerWidth,
  type ListEntry,
  type ListNode,
} from "@/features/knowledge/phone/list-tree";
import { safeExternalUrl } from "@/shared/lib/safe-url";

const TextAlternative = createContext(false);

function isPlainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

type TextRun = { href: string | null; parts: KnowledgeReadingInline[] };

function runsByLink(inlines: readonly KnowledgeReadingInline[]): TextRun[] {
  const runs: TextRun[] = [];
  for (const inline of inlines) {
    const last = runs.at(-1);
    if (last && last.href === inline.href) last.parts.push(inline);
    else runs.push({ href: inline.href, parts: [inline] });
  }
  return runs;
}

function marked({ text, bold, italic }: KnowledgeReadingInline): ReactNode {
  const slanted = italic ? <em>{text}</em> : text;
  return bold ? <strong>{slanted}</strong> : slanted;
}

function Inlines({ inlines }: { inlines: readonly KnowledgeReadingInline[] }) {
  const router = useRouter();
  const alternative = use(TextAlternative);
  const tabIndex = alternative ? -1 : undefined;
  return (
    <>
      {runsByLink(inlines).map((run, i) => {
        const href = safeExternalUrl(run.href);
        const route = href ? appRouteOf(href) : null;
        const content = run.parts.map((part, j) => <Fragment key={j}>{marked(part)}</Fragment>);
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
              className="text-tone-text underline underline-offset-4 [overflow-wrap:anywhere]"
            >
              {content}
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
            className="text-tone-text underline underline-offset-4 [overflow-wrap:anywhere]"
          >
            {content}
          </a>
        ) : (
          <span key={i}>{content}</span>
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

function Picture({ image, index }: { image: KnowledgeReadingImage; index: number }) {
  const alternative = use(TextAlternative);
  const src = sameOriginDocumentMediaSrc(image.src);
  if (!src) return null;
  const altOrDecorative = image.alt?.trim() ? image.alt : "";
  if (alternative) return altOrDecorative ? <p>{altOrDecorative}</p> : null;
  const { width, height } = image;
  if (width && height) {
    return (
      <img
        data-block={index}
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
    <div
      data-block={index}
      className="my-2 aspect-[4/3] w-full max-w-xl overflow-hidden rounded-md bg-muted/40"
    >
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

function Heading({
  index,
  level,
  children,
}: {
  index: number;
  level: number;
  children: ReactNode;
}) {
  const n = Math.min(6, Math.max(2, level + 1));
  const className =
    n === 2
      ? "mt-6 font-heading text-xl font-semibold first:mt-0"
      : n === 3
        ? "mt-5 font-heading text-lg font-semibold first:mt-0"
        : "mt-4 font-heading text-base font-semibold first:mt-0";
  const Tag = `h${n}` as "h2" | "h3" | "h4" | "h5" | "h6";
  return (
    <Tag
      id={headingAnchor(index)}
      tabIndex={-1}
      data-block={index}
      className={`${className} scroll-mt-24 [overflow-wrap:anywhere]`}
    >
      {children}
    </Tag>
  );
}

type Group =
  | { kind: "block"; block: KnowledgeReadingBlock; key: number }
  | { kind: "list"; items: ListEntry[]; key: number };

function group(blocks: readonly KnowledgeReadingBlock[]): Group[] {
  const out: Group[] = [];
  blocks.forEach((block, i) => {
    const last = out.at(-1);
    if (block.type === "list_item" && !block.image) {
      const entry = { block, index: i };
      if (last?.kind === "list") last.items.push(entry);
      else out.push({ kind: "list", items: [entry], key: i });
    } else {
      out.push({ kind: "block", block, key: i });
    }
  });
  return out;
}

const DEEPEST_COMPACT_INDENT = 4;
const MARKER_WIDTH_THAT_FITS = 3;
const MARKER_WIDTH_BESIDE_TEXT = 12;

const NUMBERING = {
  decimal: { type: "1", listStyleType: "decimal" },
  lower_alpha: { type: "a", listStyleType: "lower-alpha" },
  upper_alpha: { type: "A", listStyleType: "upper-alpha" },
  lower_roman: { type: "i", listStyleType: "lower-roman" },
  upper_roman: { type: "I", listStyleType: "upper-roman" },
} as const satisfies Record<KnowledgeReadingNumberStyle, { type: string; listStyleType: string }>;

function ownMarker(block: KnowledgeReadingBlock): CSSProperties | undefined {
  if (block.continuation) return { listStyleType: "none" };
  if (!block.marker) return undefined;
  return { listStyleType: JSON.stringify(`${block.marker.replace(/\s+/gu, " ")} `) };
}

function markerSpace(list: ListNode): CSSProperties | undefined {
  const width = markerWidth(list);
  if (width <= MARKER_WIDTH_THAT_FITS) return undefined;
  return width > MARKER_WIDTH_BESIDE_TEXT
    ? { listStylePosition: "inside" }
    : { paddingInlineStart: `${width}ch` };
}

function NestedLists({
  lists,
  compact,
  depth = 0,
}: {
  lists: readonly ListNode[];
  compact: boolean;
  depth?: number;
}) {
  return lists.map((list, i) => {
    const indent = compact && depth >= DEEPEST_COMPACT_INDENT ? "" : "ps-6";
    const className = `grid grid-cols-1 gap-1 ${indent} ${depth > 0 ? "mt-1" : ""}`;
    const items = list.items.map((item) => (
      <li key={item.index} value={item.value} style={ownMarker(item.block)}>
        {[item, ...item.more].map(({ block, index }) => (
          <div key={index} data-block={index} className="[overflow-wrap:anywhere]">
            <Inlines inlines={block.inlines} />
          </div>
        ))}
        {item.children.length > 0 ? (
          <NestedLists lists={item.children} compact={compact} depth={depth + 1} />
        ) : null}
      </li>
    ));
    if (!list.ordered) {
      return (
        <ul key={i} className={`${className} list-disc`}>
          {items}
        </ul>
      );
    }
    const { type, listStyleType } = NUMBERING[list.numberStyle ?? "decimal"];
    return (
      <ol
        key={i}
        type={type}
        start={list.start}
        className={className}
        style={{ listStyleType, ...markerSpace(list) }}
      >
        {items}
      </ol>
    );
  });
}

const LONG_CELL = 24;

type Cell = KnowledgeReadingInline[];

function textLength(cell: Cell): number {
  return cell.reduce((length, { text }) => length + text.length, 0);
}

function columnsWithLongText(rows: readonly Cell[][]): boolean[] {
  const long: boolean[] = [];
  for (const row of rows) {
    row.forEach((cell, j) => {
      long[j] = long[j] === true || textLength(cell) > LONG_CELL;
    });
  }
  return long;
}

function Table({
  rows,
  index,
  label,
}: {
  rows: readonly Cell[][];
  index: number;
  label?: string | undefined;
}) {
  const [head, ...body] = rows;
  if (!head) return null;
  const hasHeader = body.length > 0;
  const compact = label !== undefined;
  const long = compact ? columnsWithLongText(rows) : [];
  const cellClass = (column: number) => {
    if (!compact) return "[overflow-wrap:anywhere]";
    return `max-w-72 break-words ${long[column] ? "min-w-40" : ""}`;
  };
  return (
    <div
      {...(compact ? { role: "region", "aria-label": label, tabIndex: 0 } : {})}
      className={`my-3 max-w-full overflow-x-auto rounded-lg border ${compact ? "overscroll-x-contain focus-visible:outline-2 focus-visible:outline-ring" : ""}`}
    >
      <table className={`w-full border-collapse ${compact ? "text-base/normal" : "text-sm"}`}>
        {hasHeader ? (
          <thead className="bg-muted/50">
            <tr data-block={index} data-row={0}>
              {head.map((cell, j) => (
                <th
                  key={j}
                  scope="col"
                  className={`border-b px-3 py-2 text-start align-top font-medium whitespace-pre-line ${compact ? cellClass(j) : ""}`}
                >
                  <Inlines inlines={cell} />
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {(hasHeader ? body : [head]).map((row, i) => (
            <tr
              key={i}
              data-block={index}
              data-row={hasHeader ? i + 1 : i}
              className="border-b last:border-b-0"
            >
              {row.map((cell, j) => (
                <td key={j} className={`px-3 py-2 align-top whitespace-pre-line ${cellClass(j)}`}>
                  <Inlines inlines={cell} />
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
}: {
  label: string;
  blocks: readonly KnowledgeReadingBlock[];
}) {
  const ref = useOutOfTabOrder();
  return (
    <section ref={ref} aria-label={label} data-slot="document-text" className="sr-only">
      <TextAlternative value>
        <KnowledgeReading blocks={blocks} />
      </TextAlternative>
    </section>
  );
}

function tableNumbers(blocks: readonly KnowledgeReadingBlock[]): Map<number, number> {
  const numbers = new Map<number, number>();
  blocks.forEach((block, i) => {
    if (block.type === "table") numbers.set(i, numbers.size + 1);
  });
  return numbers;
}

export function KnowledgeReading({
  blocks,
  compact = false,
}: {
  blocks: readonly KnowledgeReadingBlock[];
  compact?: boolean;
}) {
  const { t } = useLingui();
  if (blocks.length === 0) return <p className="text-sm text-muted-foreground">{t`No text yet`}</p>;
  const numbers = tableNumbers(blocks);
  return (
    <div
      className={`grid gap-2 text-base leading-relaxed ${compact ? "grid-cols-1" : ""}`}
      data-slot="knowledge-reading"
    >
      {group(blocks).map((g) => {
        if (g.kind === "list") {
          return <NestedLists key={g.key} lists={listTree(g.items)} compact={compact} />;
        }
        const { block } = g;
        if (block.image) return <Picture key={g.key} image={block.image} index={g.key} />;
        switch (block.type) {
          case "heading":
            return (
              <Heading key={g.key} index={g.key} level={block.level}>
                <Inlines inlines={block.inlines} />
              </Heading>
            );
          case "table": {
            const number = numbers.get(g.key) ?? 1;
            return (
              <Table
                key={g.key}
                rows={block.rows}
                index={g.key}
                label={compact ? t`Table ${number}` : undefined}
              />
            );
          }
          default:
            return block.inlines.length === 0 ? null : (
              <p
                key={g.key}
                data-block={g.key}
                className="[overflow-wrap:anywhere] whitespace-pre-line"
              >
                <Inlines inlines={block.inlines} />
              </p>
            );
        }
      })}
    </div>
  );
}

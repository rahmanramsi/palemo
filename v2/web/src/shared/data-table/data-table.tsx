import { useLingui } from "@lingui/react/macro";
import { useSearch } from "@tanstack/react-router";
import { useEffect, useId, useState, type ReactNode } from "react";

import { CursorPagination } from "@/shared/data-table/cursor-pagination";
import { SortableHeader } from "@/shared/data-table/sortable-header";
import type { DataTableColumn, ListQueryState, SortState } from "@/shared/data-table/types";
import { useInvalidCursorReset, useListSearch } from "@/shared/data-table/use-list-search";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonCards, SkeletonText } from "@/shared/async/skeletons";
import { isInvalidCursorError } from "@/api/client";
import { cn } from "@/shared/lib/utils";

export type DataTableProps<T> = {
  /** Table caption (WCAG 1.3.1). Visually hidden unless `captionVisible`. */
  caption: ReactNode;
  captionVisible?: boolean;
  /**
   * Title of a failed first load, one whole translated string ("Audit log couldn’t be loaded",
   * W-18, W-26). Never built from the caption: captions are sentences like "…, newest first".
   */
  errorTitle: string;
  columns: readonly DataTableColumn<T>[];
  /** The list query (generated `useListX(...)` with `placeholderData: keepPreviousData`). */
  query: ListQueryState<T>;
  getRowKey: (row: T) => string;
  /** Shown when the page has no rows: `<EmptyState kind="no-data" | "no-results" …/>`. */
  empty: ReactNode;
  sort?: SortState;
  /** Mobile (< md) card for one row (UX §9.6). Without it the table scrolls horizontally. */
  renderCard?: (row: T) => ReactNode;
  /**
   * When `renderCard` replaces the table: below the `md` viewport (default), or whenever the
   * table's own container is narrower than 48rem (`container`): for tables inside a column, e.g.
   * a detail page's main column next to the aside, so the table never gets wider than the column
   * it sits in (F-r4-012).
   */
  cardsBelow?: "md" | "container";
  /** Height class shared by skeleton rows and real rows, so loading does not shift layout. */
  rowClassName?: string;
  /** Height class of skeleton cards on mobile. */
  cardSkeletonClassName?: string;
  /**
   * Skeleton rows on first load (default: the page size, at most 10; cards at most 5). Pass a
   * smaller typical count when content follows the list, so it doesn't jump up when rows arrive.
   */
  skeletonRows?: number;
  /** Accessible name of the pagination landmark. */
  paginationLabel?: string;
  /** Freeze the first column when the table scrolls horizontally (comparison tables, UX §9.6). */
  stickyFirstColumn?: boolean;
  className?: string | undefined;
};

/** Search params that select WHICH rows are listed (everything but the page cursor). */
function filterSignature(search: Record<string, unknown>): string {
  return JSON.stringify(
    Object.keys(search)
      .filter((key) => key !== "cursor")
      .toSorted()
      .map((key) => [key, search[key]]),
  );
}

/**
 * True while the element's content is wider than its box. A horizontally scrollable table region
 * must then be focusable so keyboard users can scroll it (WCAG 2.1.1, axe scrollable-region-focusable).
 */
function useOverflowsX(el: HTMLElement | null): boolean {
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    if (!el) return;
    const measure = () => setOverflows(el.scrollWidth > el.clientWidth + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    measure();
    return () => observer.disconnect();
  }, [el]);
  return overflows;
}

const alignClass = (align: "start" | "end" | undefined) =>
  align === "end" ? "text-right font-numeric tabular-nums" : "text-left";

/**
 * Server-paginated table (UX §9): native `<table>` with caption and scoped headers, optional sort
 * buttons with `aria-sort` on the active column only, cursor pagination from URL search params,
 * skeleton rows on first load and after a filter/sort change, dimmed previous page while the next
 * page loads, empty and error states, cards below `md` (CSS only, no JS breakpoint), a focusable
 * scroll region when the table overflows, and fixed column widths when columns set `width`.
 * A 400 `invalid_cursor` resets to page one.
 */
export function DataTable<T>({
  caption,
  captionVisible = false,
  errorTitle,
  columns,
  query,
  getRowKey,
  empty,
  sort,
  renderCard,
  cardsBelow = "md",
  rowClassName = "h-12",
  cardSkeletonClassName,
  skeletonRows,
  paginationLabel,
  stickyFirstColumn = false,
  className,
}: DataTableProps<T>) {
  const { t } = useLingui();
  const { limit } = useListSearch();
  useInvalidCursorReset(query.error);

  const captionId = useId();
  // Callback ref (state): the scroll container mounts later than the table component when the
  // first response is empty or an error.
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const scrollable = useOverflowsX(scrollEl);

  // Placeholder data is kept (dimmed) only while paging. When a filter, search, sort or page size
  // changes, the old rows are replaced by skeletons at once (within the input's 500 ms window), so
  // results that land late on a slow network don't move rows under the user (CLS 0.21 at 390).
  const filterKey = filterSignature(useSearch({ strict: false }) as Record<string, unknown>);
  const [settledFilterKey, setSettledFilterKey] = useState(filterKey);
  const settled = !query.isPending && !query.isPlaceholderData;
  if (settled && settledFilterKey !== filterKey) setSettledFilterKey(filterKey);
  const refiltering = query.isPlaceholderData && settledFilterKey !== filterKey;

  const rows = query.data?.items;
  const busy = query.isPlaceholderData && !refiltering;
  const resettingCursor = isInvalidCursorError(query.error);
  const loading = (query.isPending && !query.error) || resettingCursor || refiltering;
  const fixedLayout = columns.some((c) => c.width !== undefined);
  // Fixed layout: the flexible columns keep a minimum, so the table scrolls in its region rather
  // than cutting the record name to a few characters (percent widths add nothing to the sum).
  const tableMinWidth = fixedLayout
    ? `calc(${columns
        .map((c) =>
          c.width !== undefined
            ? c.width.endsWith("%")
              ? "0px"
              : c.width
            : (c.minWidth ?? (c.rowHeader ? "15rem" : "6rem")),
        )
        .join(" + ")})`
    : undefined;
  const skeletonCount = Math.min(limit, skeletonRows ?? 10);
  const hasSort = sort !== undefined && columns.some((c) => c.sortable);
  const firstColumnId = columns[0]?.id;
  const stickyClass = (colId: string) =>
    stickyFirstColumn && colId === firstColumnId ? "sticky left-0 z-[1] bg-card" : undefined;

  if (query.error && !resettingCursor && !rows) {
    return (
      <ErrorState
        error={query.error}
        title={errorTitle}
        onRetry={() => void query.refetch()}
        className={className}
      />
    );
  }

  if (!loading && rows && rows.length === 0) {
    return <div className={className}>{empty}</div>;
  }

  const table = (
    <div
      ref={setScrollEl}
      // Only when it scrolls: a focusable, named region (keyboard scrolling, WCAG 2.1.1).
      {...(scrollable ? { tabIndex: 0, role: "region", "aria-labelledby": captionId } : {})}
      className={cn(
        "relative w-full overflow-x-auto rounded-xl border border-border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        renderCard && (cardsBelow === "md" ? "hidden md:block" : "hidden @3xl/datatable:block"),
      )}
    >
      <table
        className={cn("w-full text-sm", fixedLayout && "table-fixed")}
        style={tableMinWidth ? { minWidth: tableMinWidth } : undefined}
      >
        <caption
          id={captionId}
          className={cn(captionVisible ? "p-3 text-left text-muted-foreground" : "sr-only")}
        >
          {/* One whole message with the caption (W-18), not an appended fragment. */}
          {hasSort && typeof caption === "string" && !captionVisible ? (
            t`${caption}. Columns with buttons can be sorted.`
          ) : (
            <>
              {caption}
              {hasSort ? (
                <span className="sr-only"> {t`Columns with buttons can be sorted.`}</span>
              ) : null}
            </>
          )}
        </caption>
        {fixedLayout ? (
          <colgroup>
            {columns.map((col) => (
              <col key={col.id} style={col.width ? { width: col.width } : undefined} />
            ))}
          </colgroup>
        ) : null}
        <thead className="sticky top-0 z-10 bg-card [&_tr]:border-b">
          <tr>
            {columns.map((col) => {
              const active = sort?.by === col.id;
              const ariaSort = active
                ? sort.dir === "asc"
                  ? "ascending"
                  : "descending"
                : undefined;
              return (
                <th
                  key={col.id}
                  scope="col"
                  aria-sort={ariaSort}
                  className={cn(
                    "h-10 px-3 py-2 align-middle font-medium text-balance text-muted-foreground",
                    alignClass(col.align),
                    stickyClass(col.id),
                    col.className,
                    // Headers wrap between words instead of widening the table past its card or
                    // being clipped (Indonesian labels are ~30% longer, F-r8-004); a column's
                    // nowrap/truncate is meant for its cells.
                    "overflow-visible whitespace-normal",
                  )}
                >
                  {col.headerHidden ? (
                    <span className="sr-only">{col.header}</span>
                  ) : col.sortable && sort ? (
                    <SortableHeader columnId={col.id} sort={sort}>
                      {col.header}
                    </SortableHeader>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody
          aria-busy={busy || loading || undefined}
          className={cn(
            "transition-opacity duration-150 [&_tr:last-child]:border-0",
            busy && "opacity-60",
          )}
        >
          {loading
            ? Array.from({ length: skeletonCount }, (_, i) => (
                <tr key={i} aria-hidden="true" className={cn("border-b", rowClassName)}>
                  {columns.map((col) => (
                    <td
                      key={col.id}
                      className={cn("px-3", alignClass(col.align), stickyClass(col.id))}
                    >
                      <SkeletonText
                        width={col.skeletonWidth ?? "70%"}
                        className={col.align === "end" ? "ml-auto" : undefined}
                      />
                    </td>
                  ))}
                </tr>
              ))
            : rows?.map((row) => (
                <tr
                  key={getRowKey(row)}
                  className={cn("border-b transition-colors hover:bg-muted/50", rowClassName)}
                >
                  {columns.map((col) => {
                    const Cell = col.rowHeader ? "th" : "td";
                    return (
                      <Cell
                        key={col.id}
                        scope={col.rowHeader ? "row" : undefined}
                        className={cn(
                          "px-3 py-2 align-middle",
                          // The identity column wraps a long unbroken name instead of widening
                          // the table (anywhere also lowers its min-content width).
                          col.rowHeader && "font-medium [overflow-wrap:anywhere]",
                          alignClass(col.align),
                          stickyClass(col.id),
                          col.className,
                        )}
                        // Auto layout: anywhere lowers the identity cell's min-content width to
                        // one character, so the table would squeeze it until names break
                        // mid-word; a min width keeps short names whole (F-r6-033).
                        style={
                          col.rowHeader && !fixedLayout
                            ? { minWidth: col.minWidth ?? "10rem" }
                            : undefined
                        }
                      >
                        {col.cell(row)}
                      </Cell>
                    );
                  })}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );

  const cards = renderCard ? (
    <div className={cardsBelow === "md" ? "md:hidden" : "@3xl/datatable:hidden"}>
      {loading ? (
        <SkeletonCards
          count={Math.min(skeletonCount, 5)}
          {...(cardSkeletonClassName ? { cardClassName: cardSkeletonClassName } : {})}
        />
      ) : (
        <ul
          aria-label={typeof caption === "string" ? caption : undefined}
          aria-busy={busy || undefined}
          className={cn(
            "grid grid-cols-1 gap-3 transition-opacity duration-150",
            busy && "opacity-60",
          )}
        >
          {rows?.map((row) => (
            <li key={getRowKey(row)} className="min-w-0">
              {renderCard(row)}
            </li>
          ))}
        </ul>
      )}
    </div>
  ) : null;

  // min-w-0: as a grid/flex item, the table or a truncated card title must not widen the page
  // (break-ui: unbreakable names widened /projects to 1 505 px at 390 px).
  return (
    <div className={cn("min-w-0", cardsBelow === "container" && "@container/datatable", className)}>
      {loading ? <LoadingStatus /> : null}
      {table}
      {cards}
      <CursorPagination
        nextCursor={query.data?.next_cursor}
        prevCursor={query.data?.prev_cursor}
        busy={busy}
        {...(paginationLabel ? { label: paginationLabel } : {})}
      />
    </div>
  );
}

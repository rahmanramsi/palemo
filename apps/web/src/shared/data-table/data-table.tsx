import { useLingui } from "@lingui/react/macro";
import { useSearch } from "@tanstack/react-router";
import { useEffect, useId, useState, type ReactNode } from "react";

import { cardClass } from "@/shared/components/card";
import { CursorPagination } from "@/shared/data-table/cursor-pagination";
import { framedTableClass } from "@/shared/data-table/framed-table";
import { SortableHeader } from "@/shared/data-table/sortable-header";
import type { DataTableColumn, ListQueryState, SortState } from "@/shared/data-table/types";
import { useInvalidCursorReset, useListSearch } from "@/shared/data-table/use-list-search";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonCards, SkeletonText } from "@/shared/async/skeletons";
import { isInvalidCursorError } from "@/api/client";
import { cn } from "@/shared/lib/utils";

export type DataTableProps<T> = {
  caption: ReactNode;
  captionVisible?: boolean;
  errorTitle: string;
  columns: readonly DataTableColumn<T>[];
  query: ListQueryState<T>;
  getRowKey: (row: T) => string;
  empty: ReactNode;
  sort?: SortState;
  renderCard?: (row: T) => ReactNode;
  cardsBelow?: "md" | "container" | "reader";
  narrow?: "cards" | "rows";
  rowClassName?: string;
  cardSkeletonClassName?: string;
  skeletonRows?: number;
  paginationLabel?: string;
  stickyFirstColumn?: boolean;
  className?: string | undefined;
};

function filterSignature(search: Record<string, unknown>): string {
  return JSON.stringify(
    Object.keys(search)
      .filter((key) => key !== "cursor")
      .toSorted()
      .map((key) => [key, search[key]]),
  );
}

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

function typicalContentWidth(col: {
  rowHeader?: boolean;
  align?: "start" | "end";
  minWidth?: string;
}): string {
  if (col.rowHeader) return col.minWidth ?? "10rem";
  return col.align === "end" ? "3rem" : "6rem";
}

function columnWidthStyle({ width, grow }: { width?: string; grow?: number }) {
  if (!width) return undefined;
  return { width: grow ? `max(${width}, ${grow}cqi)` : width };
}

const alignClass = (align: "start" | "end" | undefined) =>
  align === "end" ? "text-right font-numeric tabular-nums" : "text-left";

const tableFrom = {
  md: "hidden md:block",
  container: "hidden @3xl/datatable:block",
  reader: "hidden @min-[41rem]/datatable:block",
} as const;

const cardsUntil = {
  md: "md:hidden",
  container: "@3xl/datatable:hidden",
  reader: "@min-[41rem]/datatable:hidden",
} as const;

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
  narrow = "cards",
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
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const overflowingNeedsKeyboardScrollRegion = useOverflowsX(scrollEl);

  const filterKey = filterSignature(useSearch({ strict: false }) as Record<string, unknown>);
  const [settledFilterKey, setSettledFilterKey] = useState(filterKey);
  const settled = !query.isPending && !query.isPlaceholderData;
  if (settled && settledFilterKey !== filterKey) setSettledFilterKey(filterKey);
  const refiltering = query.isPlaceholderData && settledFilterKey !== filterKey;

  const rows = query.data?.items;
  const keepRowsMountedWhileRefiltering = refiltering && rows !== undefined && rows.length > 0;
  const busy = query.isPlaceholderData;
  const resettingCursor = isInvalidCursorError(query.error);
  const loading =
    (query.isPending && !query.error) ||
    resettingCursor ||
    (refiltering && !keepRowsMountedWhileRefiltering);
  const fixedLayout = columns.some((c) => c.width !== undefined);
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
  const rowHeaderMinWidth = (col: DataTableColumn<T>) =>
    col.rowHeader && !fixedLayout ? { minWidth: col.minWidth ?? "10rem" } : undefined;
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
      {...(overflowingNeedsKeyboardScrollRegion
        ? { tabIndex: 0, role: "region", "aria-labelledby": captionId }
        : {})}
      className={cn(
        cardClass,
        "relative w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        framedTableClass,
        renderCard && tableFrom[cardsBelow],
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
              <col key={col.id} style={columnWidthStyle(col)} />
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
                    "h-10 px-3 py-2 align-middle text-[0.8125rem] font-normal text-balance text-muted-foreground",
                    alignClass(col.align),
                    stickyClass(col.id),
                    col.className,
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
                      className={cn(
                        "px-3",
                        alignClass(col.align),
                        stickyClass(col.id),
                        col.className,
                      )}
                      style={rowHeaderMinWidth(col)}
                    >
                      <SkeletonText
                        width={col.skeletonWidth ?? typicalContentWidth(col)}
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
                          col.rowHeader && "font-medium [overflow-wrap:anywhere]",
                          alignClass(col.align),
                          stickyClass(col.id),
                          col.className,
                        )}
                        style={rowHeaderMinWidth(col)}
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
    <div className={cardsUntil[cardsBelow]}>
      {loading && narrow === "rows" ? (
        <div aria-hidden="true" className={cn(cardClass, "divide-y overflow-hidden")}>
          {Array.from({ length: Math.min(skeletonCount, 5) }, (_, i) => (
            <div
              key={i}
              className={cn("grid content-center gap-2 px-4", cardSkeletonClassName ?? "h-24")}
            >
              <SkeletonText width="55%" />
              <SkeletonText width="80%" />
            </div>
          ))}
        </div>
      ) : loading ? (
        <SkeletonCards
          count={Math.min(skeletonCount, 5)}
          {...(cardSkeletonClassName ? { cardClassName: cardSkeletonClassName } : {})}
        />
      ) : (
        <ul
          aria-label={typeof caption === "string" ? caption : undefined}
          aria-busy={busy || undefined}
          className={cn(
            "transition-opacity duration-150",
            narrow === "rows"
              ? cn(cardClass, "divide-y overflow-hidden")
              : "grid grid-cols-1 gap-2",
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

  return (
    <div className={cn("@container/datatable min-w-0", className)}>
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

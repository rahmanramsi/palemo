import { Trans } from "@lingui/react/macro";
import { ChevronRightIcon } from "lucide-react";
import { memo, useEffect, useEffectEvent, useId, useMemo, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { LoadingStatus } from "@/shared/async/skeletons";
import { cn } from "@/shared/lib/utils";
import { RowContext } from "@/shared/list-reader/context";
import { ListRowSkeleton } from "@/shared/list-reader/list-row";
import type { ListReaderGroup, ListReaderPaging, RowLink } from "@/shared/list-reader/types";

const loadAheadPx = 800;

function RowSlotView<T>({
  item,
  rowKey,
  link,
  selected,
  tabStop,
  replace,
  single,
  renderRow,
}: {
  item: T;
  rowKey: string;
  link: RowLink | null;
  selected: boolean;
  tabStop: boolean;
  replace: boolean;
  single: boolean;
  renderRow: (item: T) => ReactNode;
}) {
  const row = useMemo(
    () => ({ rowKey, link, selected, tabStop, replace, single }),
    [rowKey, link, selected, tabStop, replace, single],
  );
  return <RowContext value={row}>{renderRow(item)}</RowContext>;
}

const RowSlot = memo(RowSlotView) as typeof RowSlotView;

export interface RowState<T> {
  getKey: (item: T) => string;
  linkTo: (item: T) => RowLink | null;
  renderRow: (item: T) => ReactNode;
  selectedKey: string | null;
  tabStopKey: string | null;
  single: boolean;
}

function MoreRows({ paging, count }: { paging: ListReaderPaging; count: number }) {
  const markRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError = false } = paging;
  const loadMore = useEffectEvent(() => {
    if (!paging.isFetchingNextPage) void paging.fetchNextPage();
  });
  const watching = hasNextPage && !isFetchingNextPage && !isFetchNextPageError;
  useEffect(() => {
    const mark = markRef.current;
    if (!watching || !mark) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { root: mark.closest("[data-list-scroll]"), rootMargin: `0px 0px ${loadAheadPx}px` },
    );
    observer.observe(mark);
    return () => observer.disconnect();
  }, [watching, count]);
  if (!hasNextPage) return null;
  return (
    <div ref={markRef} className="min-h-15 max-md:min-h-16.5">
      {isFetchNextPageError && !isFetchingNextPage ? (
        <div role="alert" className="flex min-h-15 items-center gap-3 px-2.5 text-sm max-md:px-4">
          <span className="min-w-0 flex-1 text-muted-foreground">
            <Trans>Not available right now</Trans>
          </span>
          <Button type="button" variant="outline" onClick={() => void paging.fetchNextPage()}>
            <Trans>Try again</Trans>
          </Button>
        </div>
      ) : (
        <ListRowSkeleton />
      )}
      {isFetchingNextPage ? <LoadingStatus /> : null}
    </div>
  );
}

const headingClass =
  "flex w-full items-center gap-1.5 rounded-lg px-2.5 pt-3.5 pb-1.5 text-start text-[0.8125rem]/5 font-semibold text-muted-foreground tabular-nums group-first/list-group:pt-1.5 max-md:min-h-11 max-md:px-4";

export function ListGroup<T>({
  group,
  collapsed,
  onCollapsedChange,
  rows,
}: {
  group: ListReaderGroup<T>;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  rows: RowState<T>;
}) {
  const headingId = useId();
  const { getKey, linkTo, renderRow, selectedKey, tabStopKey, single } = rows;
  const heading = (
    <>
      <span
        id={headingId}
        className={cn(
          "min-w-0 [overflow-wrap:anywhere]",
          group.tone === "late" && "text-status-late",
        )}
      >
        {group.label}
      </span>
      {group.count === undefined ? null : <span className="ms-auto">{group.count}</span>}
    </>
  );
  const content = (
    <>
      <ul>
        {group.items.map((item) => {
          const key = getKey(item);
          return (
            <RowSlot
              key={key}
              item={item}
              rowKey={key}
              link={linkTo(item)}
              selected={key === selectedKey}
              tabStop={key === tabStopKey}
              replace={selectedKey !== null}
              single={single}
              renderRow={renderRow}
            />
          );
        })}
      </ul>
      {group.paging ? <MoreRows paging={group.paging} count={group.items.length} /> : null}
    </>
  );
  if (group.label === undefined) return <section className="group/list-group">{content}</section>;
  if (!group.collapsible)
    return (
      <section aria-labelledby={headingId} className="group/list-group">
        <h2 className={headingClass}>{heading}</h2>
        {content}
      </section>
    );
  return (
    <Collapsible
      open={!collapsed}
      onOpenChange={(open) => onCollapsedChange(!open)}
      render={<section aria-labelledby={headingId} />}
      className="group/list-group"
    >
      <h2>
        <CollapsibleTrigger
          className={cn(
            headingClass,
            "group/list-heading pointer-coarse:min-h-11 pointer-fine:hover:bg-muted focus-visible:-outline-offset-2 active:bg-muted",
          )}
        >
          <ChevronRightIcon
            aria-hidden="true"
            className="-ms-0.5 size-3.5 shrink-0 transition-[rotate] duration-150 group-aria-expanded/list-heading:rotate-90 motion-reduce:transition-none rtl:-scale-x-100"
          />
          {heading}
        </CollapsibleTrigger>
      </h2>
      <CollapsibleContent>{content}</CollapsibleContent>
    </Collapsible>
  );
}

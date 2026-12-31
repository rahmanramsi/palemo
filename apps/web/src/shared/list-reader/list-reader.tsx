import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { cn } from "@/shared/lib/utils";
import { ReaderContext } from "@/shared/list-reader/context";
import { ListGroup } from "@/shared/list-reader/list-groups";
import { recallList, rememberList } from "@/shared/list-reader/list-memory";
import { ListRowSkeleton } from "@/shared/list-reader/list-row";
import {
  isCollapsed,
  nextPosition,
  shownItems,
  stepKey,
  type Position,
} from "@/shared/list-reader/model";
import { ReaderPending } from "@/shared/list-reader/reader-parts";
import type { ListReaderGroup, ListReaderQuery, RowLink } from "@/shared/list-reader/types";
import { useListNavigation } from "@/shared/list-reader/use-list-navigation";
import { useListScroll } from "@/shared/list-reader/use-list-scroll";
import { usePhoneReader } from "@/shared/list-reader/use-phone-reader";
import { useRowPrefetch } from "@/shared/list-reader/use-row-prefetch";
import { useSingleColumn } from "@/shared/list-reader/use-single-column";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const defaultSkeletonRows = 8;

const listWidths = {
  narrow: "grid-cols-[clamp(16.875rem,32%,22.5rem)_minmax(0,1fr)]",
  medium: "grid-cols-[clamp(min(19.375rem,55%),36%,26.25rem)_minmax(0,1fr)]",
  wide: "grid-cols-[clamp(20rem,42%,30rem)_minmax(0,1fr)]",
} as const;

export interface ListReaderProps<T> {
  name: string;
  scrollKey?: string;
  listLabel: string;
  readerLabel: string;
  groups: readonly ListReaderGroup<T>[];
  getKey: (item: T) => string;
  linkTo: (item: T) => RowLink | null;
  renderRow: (item: T) => ReactNode;
  selectedKey: string | null;
  closeTo: RowLink;
  query: ListReaderQuery;
  empty: ReactNode;
  errorTitle?: string;
  total?: number | undefined;
  tools?: ReactNode;
  listTop?: ReactNode;
  phoneAction?: ReactNode;
  listFooter?: ReactNode;
  listWidth?: keyof typeof listWidths;
  skeletonRows?: number;
  skeletonLead?: boolean;
  autoSelectFirst?: boolean;
  onPrefetch?: (key: string) => unknown;
  readerEmpty?: ReactNode;
  children?: ReactNode;
}

function useFolds(
  name: string,
  groups: readonly ListReaderGroup<unknown>[],
  selected: string | null,
  getKey: (item: never) => string,
) {
  const [state, setState] = useState(() => ({
    name,
    folds: recallList(name).folds,
    selected: null as string | null,
  }));
  let current = state;
  if (current.name !== name) current = { name, folds: recallList(name).folds, selected: null };
  if (current.selected !== selected) {
    const home = groups.find((group) =>
      group.items.some((item) => getKey(item as never) === selected),
    );
    if (selected === null || home) {
      const opens =
        home !== undefined && isCollapsed(home, current.folds) && !(home.id in current.folds);
      current = {
        ...current,
        selected,
        folds: opens ? { ...current.folds, [home.id]: false } : current.folds,
      };
    }
  }
  if (current !== state) setState(current);
  useEffect(() => rememberList(name, { folds: current.folds }), [name, current.folds]);
  const setCollapsed = (id: string, collapsed: boolean) =>
    setState((prev) => ({ ...prev, folds: { ...prev.folds, [id]: collapsed } }));
  return [current.folds, setCollapsed] as const;
}

function usePosition(keys: readonly string[], selectedKey: string | null): Position {
  const [position, setPosition] = useState<Position>({ key: null, index: 0 });
  const next = nextPosition(position, keys, selectedKey);
  if (next !== position) setPosition(next);
  return next;
}

export function ListReader<T>({
  name,
  scrollKey,
  listLabel,
  readerLabel,
  groups,
  getKey,
  linkTo,
  renderRow,
  selectedKey,
  closeTo,
  query,
  empty,
  errorTitle,
  total,
  tools,
  listTop,
  phoneAction,
  listFooter,
  listWidth = "narrow",
  skeletonRows = defaultSkeletonRows,
  skeletonLead = true,
  autoSelectFirst = false,
  onPrefetch,
  readerEmpty,
  children,
}: ListReaderProps<T>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<HTMLElement>(null);
  const phone = useIsMobile();
  const { single, measured } = useSingleColumn(rootRef, phone);
  const scrollName = `${name}:${scrollKey ?? ""}`;
  const [folds, setCollapsed] = useFolds(name, groups, selectedKey, getKey);

  const links = new Map<string, RowLink>();
  for (const item of shownItems(groups, folds)) {
    const link = linkTo(item);
    if (link) links.set(getKey(item), link);
  }
  const keys = [...links.keys()];
  const linkOf = (key: string) => links.get(key) ?? null;
  const position = usePosition(keys, selectedKey);
  const inList = selectedKey !== null && links.has(selectedKey);

  const open = selectedKey !== null;
  const [closedOnce, setClosedOnce] = useState(!open);
  if (!open && !closedOnce) setClosedOnce(true);

  useListScroll(scrollRef, scrollName);
  usePhoneReader(rootRef, readerRef, phone && open);
  const { step, close, selectQuietly, lastDelta } = useListNavigation({
    rootRef,
    name,
    scrollName,
    keys,
    linkOf,
    selectedKey,
    lastIndex: position.index,
    single,
    closeTo,
  });
  const prefetchHandlers = useRowPrefetch({
    keys,
    linkOf,
    selectedKey,
    lastIndex: position.index,
    lastDelta,
    onPrefetch,
  });

  const firstKey = keys[0];
  const selectsFirst =
    autoSelectFirst && measured && !single && !open && !query.isPlaceholderData && !query.isPending;
  const selectFirst = useEffectEvent((key: string) => selectQuietly(key));
  useEffect(() => {
    if (selectsFirst && firstKey !== undefined) selectFirst(firstKey);
  }, [selectsFirst, firstKey]);

  const hasMore = groups.some((group) => group.paging?.hasNextPage);
  const wholeCount = total ?? (hasMore ? null : keys.length);
  const isEmpty = groups.every((group) => group.items.length === 0 && !group.paging?.hasNextPage);
  const waitingForFirst = autoSelectFirst && !open && (query.isPending || firstKey !== undefined);

  let list: ReactNode;
  if (query.isPending)
    list = (
      <>
        {Array.from({ length: skeletonRows }, (_, i) => (
          <ListRowSkeleton key={i} lead={skeletonLead} />
        ))}
        <LoadingStatus />
      </>
    );
  else if (query.error && isEmpty)
    list = (
      <ErrorState
        error={query.error}
        title={errorTitle}
        onRetry={() => void query.refetch()}
        className="max-md:mx-4"
      />
    );
  else if (isEmpty) list = <div className="max-md:px-4">{empty}</div>;
  else
    list = groups.map((group) => (
      <ListGroup
        key={group.id}
        group={group}
        collapsed={isCollapsed(group, folds)}
        onCollapsedChange={(collapsed) => setCollapsed(group.id, collapsed)}
        rows={{
          getKey,
          linkTo,
          renderRow,
          selectedKey,
          tabStopKey: inList ? selectedKey : (firstKey ?? null),
          single,
        }}
      />
    ));

  return (
    <ReaderContext
      value={{
        selectedKey,
        single,
        phone,
        listLabel,
        position:
          inList && wholeCount !== null ? { index: position.index, total: wholeCount } : null,
        canStep: {
          previous: stepKey(keys, selectedKey, position.index, -1) !== null,
          next: stepKey(keys, selectedKey, position.index, 1) !== null,
        },
        step,
        close,
      }}
    >
      <div
        ref={rootRef}
        data-list-reader=""
        className={cn(
          "relative grid h-full min-h-0 min-w-0 flex-1 grid-rows-[minmax(0,1fr)] gap-3 px-4 pt-3 pb-4 max-md:p-0",
          single ? "grid-cols-[minmax(0,1fr)]" : listWidths[listWidth],
        )}
      >
        <section
          aria-label={listLabel}
          inert={single && open}
          className="relative flex min-h-0 min-w-0 flex-col"
        >
          {tools ? <div className="flex-none px-3 pb-2 max-md:px-4">{tools}</div> : null}
          <div
            ref={scrollRef}
            data-list-scroll=""
            data-scroll-restoration-id={`list-${name}`}
            aria-busy={query.isPlaceholderData || undefined}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [scrollbar-width:thin]"
            {...prefetchHandlers}
          >
            <div className="pb-18 max-md:pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))]">
              {listTop}
              {list}
            </div>
          </div>
          {listFooter}
          {phoneAction ? (
            <div className="absolute end-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] md:hidden">
              {phoneAction}
            </div>
          ) : null}
        </section>
        <section
          ref={readerRef}
          data-list-reader-pane=""
          aria-label={readerLabel}
          tabIndex={-1}
          className={cn(
            "@container/reader min-h-0 min-w-0 flex-col overflow-hidden bg-card outline-none",
            single && !open ? "hidden" : "flex",
            phone
              ? "fixed inset-x-0 top-0 z-40 h-dvh"
              : cn("rounded-lg border", single && "absolute inset-x-4 top-3 bottom-4 z-10"),
            single &&
              closedOnce &&
              "transition-[translate] duration-[240ms] ease-drawer motion-reduce:transition-none starting:translate-x-full rtl:starting:-translate-x-full",
          )}
        >
          {open ? children : waitingForFirst ? <ReaderPending /> : readerEmpty}
        </section>
      </div>
    </ReaderContext>
  );
}

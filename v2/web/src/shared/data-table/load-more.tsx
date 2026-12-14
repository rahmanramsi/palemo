import { Loader2Icon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { ListPage } from "@/shared/data-table/types";

// K-UX15: phone card lists may use "Load more" (useInfiniteQuery) instead of Previous/Next. The
// cursor is not in the URL, so a refresh starts at the first page again (UX §9.3).
//
//   const query = useInfiniteQuery({
//     queryKey: getListUsersQueryKey(params),
//     queryFn: ({ pageParam, signal }) => listUsers({ ...params, cursor: pageParam }, { signal }),
//     initialPageParam: undefined as string | undefined,
//     getNextPageParam: nextCursorParam,
//   });
//   const items = flattenPages(query.data);

/** `getNextPageParam` for cursor lists. */
export function nextCursorParam<T>(lastPage: ListPage<T>): string | undefined {
  return lastPage.next_cursor ?? undefined;
}

/** All items of the loaded pages, in order. */
export function flattenPages<T>(data: { pages: ListPage<T>[] } | undefined): T[] {
  return data ? data.pages.flatMap((p) => p.items) : [];
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function visibleFocusables(container: Element): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.getClientRects().length > 0,
  );
}

/**
 * "Load more …" button under a card list; hidden when there is no next page. `children` names
 * what loads ("Load more tasks", W-30, F-r6-048): there is no generic default.
 * When the last page arrives the button unmounts; if it had focus (focus fell to <body>), focus
 * moves to the first newly loaded control of the list (WCAG 2.4.3), else to the list's last one.
 */
export function LoadMoreButton({
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  children,
}: {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
  children: ReactNode;
}) {
  // The list container and its last control before the load; set on click.
  const pending = useRef<{ container: Element; anchor: HTMLElement | null } | null>(null);
  useEffect(() => {
    if (isFetchingNextPage) return;
    const load = pending.current;
    pending.current = null;
    if (!load || hasNextPage) return; // the button is still there and keeps focus
    const active = document.activeElement;
    if (active && active !== document.body) return; // focus is somewhere on purpose
    const { container, anchor } = load;
    if (!container.isConnected) return;
    const all = visibleFocusables(container);
    const next = anchor?.isConnected
      ? all.find((el) => anchor.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
      : all[0];
    (next ?? anchor)?.focus();
  }, [hasNextPage, isFetchingNextPage]);

  if (!hasNextPage) return null;
  return (
    <div className="mt-4 flex justify-center">
      <Button
        type="button"
        variant="outline"
        aria-disabled={isFetchingNextPage || undefined}
        onClick={(e) => {
          if (isFetchingNextPage) return;
          const wrapper = e.currentTarget.parentElement;
          const container = wrapper?.parentElement;
          if (wrapper && container) {
            const before = visibleFocusables(container).filter(
              (el) => el.compareDocumentPosition(wrapper) & Node.DOCUMENT_POSITION_FOLLOWING,
            );
            pending.current = { container, anchor: before.at(-1) ?? null };
          }
          void fetchNextPage();
        }}
      >
        {isFetchingNextPage ? (
          <Loader2Icon
            aria-hidden="true"
            data-icon="inline-start"
            className="animate-spin transition-opacity delay-300 starting:opacity-0 motion-reduce:animate-none"
          />
        ) : null}
        {children}
      </Button>
    </div>
  );
}

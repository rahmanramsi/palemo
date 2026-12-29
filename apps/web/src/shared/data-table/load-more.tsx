import { Loader2Icon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { ListPage } from "@/shared/data-table/types";

export function nextCursorParam<T>(lastPage: ListPage<T>): string | undefined {
  return lastPage.next_cursor ?? undefined;
}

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
  const listAndLastControlBeforeLoad = useRef<{
    container: Element;
    anchor: HTMLElement | null;
  } | null>(null);
  useEffect(() => {
    if (isFetchingNextPage) return;
    const load = listAndLastControlBeforeLoad.current;
    listAndLastControlBeforeLoad.current = null;
    if (!load || hasNextPage) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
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
            listAndLastControlBeforeLoad.current = { container, anchor: before.at(-1) ?? null };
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

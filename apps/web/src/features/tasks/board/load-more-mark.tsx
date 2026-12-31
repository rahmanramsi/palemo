import { Trans } from "@lingui/react/macro";
import { useEffect, useEffectEvent, useRef } from "react";

import { Button } from "@/components/ui/button";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";

const loadAheadPx = 800;

export type TaskPaging = {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: () => unknown;
};

export function LoadMoreMark({
  paging,
  count,
  skeletonClassName,
}: {
  paging: TaskPaging;
  count: number;
  skeletonClassName: string;
}) {
  const markRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError } = paging;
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
      {
        root: mark.closest("[data-slot=scroll-area-viewport], [data-load-more-root], #main"),
        rootMargin: `0px 0px ${loadAheadPx}px`,
      },
    );
    observer.observe(mark);
    return () => observer.disconnect();
  }, [watching, count]);
  if (!hasNextPage) return null;
  return (
    <div ref={markRef} data-load-more="">
      {isFetchNextPageError && !isFetchingNextPage ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 p-1 text-sm">
          <span className="min-w-0 flex-1 text-muted-foreground">
            <Trans>Not available right now</Trans>
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="pointer-coarse:h-11"
            onClick={() => void paging.fetchNextPage()}
          >
            <Trans>Try again</Trans>
          </Button>
        </div>
      ) : (
        <SkeletonBlock className={skeletonClassName} />
      )}
      {isFetchingNextPage ? <LoadingStatus /> : null}
    </div>
  );
}

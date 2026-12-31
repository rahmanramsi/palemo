import { useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect } from "react";

import { claimNavigationFocus } from "@/app/shell/navigation-focus";
import { pageScroller } from "@/app/shell/page-scroller";

interface OpenedReview {
  reviewId: string;
  href: string;
  top: number;
}

let opened: OpenedReview | null = null;

const hrefNow = () => window.location.pathname + window.location.search;

export function rememberOpenedReview(reviewId: string): void {
  opened = { reviewId, href: hrefNow(), top: pageScroller().scrollTop };
}

export function openedReviewOn(href: string, previousPath: string | undefined) {
  return opened?.href === href && previousPath?.startsWith("/tasks/") ? opened : null;
}

const findLink = (reviewId: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-review-link="${CSS.escape(reviewId)}"]`)].find(
    (link) => link.offsetParent !== null,
  ) ?? null;

export function useReturnToOpenedReview(): void {
  const router = useRouter();
  useLayoutEffect(() => {
    const target = openedReviewOn(hrefNow(), router.state.resolvedLocation?.pathname);
    if (!target) return;
    return claimNavigationFocus(() => findLink(target.reviewId));
  }, [router]);
  useEffect(() => {
    const target = openedReviewOn(hrefNow(), router.state.resolvedLocation?.pathname);
    if (!target) return;
    const stop = router.subscribe("onRendered", () => {
      stop();
      pageScroller().scrollTo({ top: target.top });
    });
    return stop;
  }, [router]);
}

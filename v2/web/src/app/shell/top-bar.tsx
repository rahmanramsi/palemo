import { useLingui } from "@lingui/react";
import { useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import { Suspense, useCallback, useEffect, useState } from "react";

import { BrandMark } from "@/app/shell/brand-mark";
import { UserMenu } from "@/app/shell/lazy-menus";
import { useAreaLabel, usePageTitle, useTitleOverride } from "@/app/shell/use-page-title";
import { OpenPagesButton, TabStrip } from "@/app/workspace-tabs";
import { ShellTimer } from "@/features/time-tracking/shell";
import { useMediaQuery } from "@/shared/overlays/use-media-query";
import { lazyWithRetry } from "@/shared/lib/lazy";
import type { HeadingDuplicate } from "@/app/shell/heading-duplicate-watch";

// Lazy: only hides a repeated title, never needed for first paint (entry chunk budget). Its chunk
// is requested as soon as the shell loads, not when the top bar first renders.
const HeadingDuplicateWatch = lazyWithRetry(() => import("@/app/shell/heading-duplicate-watch"));
const watcherLoaded = HeadingDuplicateWatch.preload();
const LG_QUERY = "(min-width: 64rem)";
const MD_QUERY = "(min-width: 48rem)";

/**
 * Sticky top bar, one row (owner decision 2026-12-13, PLAN §4 "Shell aplikasi").
 * - Phones: brand + area name + account (the More sheet lists the open pages).
 * - Tablets (md to lg): area name, a fixed-width slot for the active timer (J-S3, W5; lazy content
 *   in a reserved slot so it never shifts the header) and the "Open pages" button; the account
 *   menu is at the bottom of the icon sidebar.
 * - Desktop (lg): no separate bar: the open pages strip (WT-9) and the timer slot share one 48 px
 *   row (--shell-header-bar-h); no area name (the page's heading or breadcrumb has it).
 */
export function TopBar() {
  const { i18n } = useLingui();
  // The area name (one label per area, W-15); the page's own title where no area contains it.
  const override = useTitleOverride();
  const area = useAreaLabel();
  const pageTitle = usePageTitle();
  const title = override ?? area ?? pageTitle;
  const text = title ? i18n._(title) : "Palemo";
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isLarge = useMediaQuery(LG_QUERY);
  const isMedium = useMediaQuery(MD_QUERY);
  const watchKey = `${pathname}\n${text}`;
  const [heading, setHeading] = useState<HeadingDuplicate>({ key: "", visible: false });
  // Until the watcher has reported for this page, the text stays invisible: shown and then hidden
  // again would flicker on area root pages (F-r4-045, F-r7-021). The watcher reports before paint
  // (layout effect), so pages without a duplicate show the text in the same frame (F-r8-019).
  const [reported, setReported] = useState(false);
  // The watcher can't run (chunk failed, no IntersectionObserver): always show the text.
  const [unwatched, setUnwatched] = useState(false);
  const onHeading = useCallback((value: HeadingDuplicate) => {
    setHeading(value);
    setReported(true);
  }, []);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void watcherLoaded.then((module) => {
      if (!live) return;
      // The watcher can't report (chunk failed, no IntersectionObserver): show the text. Else a
      // short safety net in case it never does.
      if (!module || typeof IntersectionObserver === "undefined") setUnwatched(true);
      else timer = setTimeout(() => setReported(true), 1000);
    });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  // A report for another page counts as unknown, not as "no duplicate".
  const duplicate = !unwatched && (!reported || heading.key !== watchKey || heading.visible);
  return (
    <header
      data-slot="top-bar"
      className="sticky top-0 z-30 border-b bg-background pt-[env(safe-area-inset-top,0px)]"
    >
      <RoutePendingBar />
      <div className="flex h-(--shell-header-bar-h) items-center gap-2 px-4 md:gap-3 md:px-[clamp(28px,5vw,72px)]">
        <BrandMark className="md:hidden" />
        {/* Hidden (space kept) while the page's own <h1> says the same and is on screen, e.g. an
            area's root page: no "Organization" twice (F-r4-045). Not shown from lg. */}
        <p
          className={cn(
            "min-w-0 flex-1 truncate font-heading text-base font-semibold md:text-sm md:font-medium md:text-muted-foreground lg:hidden",
            duplicate && "invisible",
          )}
        >
          {text}
        </p>
        {isLarge ? null : (
          <Suspense fallback={null}>
            <HeadingDuplicateWatch watchKey={watchKey} text={text} onChange={onHeading} />
          </Suspense>
        )}
        {/* Open pages (WT-9): lg and up, the rest of the row; lazy content in a reserved slot, so
            it never shifts the page. Phones list them in the More sheet. */}
        <div data-slot="workspace-tabs" className="hidden h-full min-w-0 flex-1 lg:block">
          {isLarge ? (
            <Suspense fallback={null}>
              <TabStrip />
            </Suspense>
          ) : null}
        </div>
        {/* Active timer (W5): fixed w-44 slot, lazy content, so the header never reflows. */}
        <div data-slot="timer" className="hidden w-44 shrink-0 md:block">
          <Suspense fallback={null}>
            <ShellTimer />
          </Suspense>
        </div>
        {/* Open pages on tablets (md to lg; the strip takes over at lg): reserved slot. */}
        <div data-slot="open-pages" className="hidden size-9 shrink-0 md:block lg:hidden">
          {isMedium && !isLarge ? (
            <Suspense fallback={null}>
              <OpenPagesButton />
            </Suspense>
          ) : null}
        </div>
        {/* Phones only: from md the account menu is at the bottom of the sidebar. */}
        {isMedium ? null : <UserMenu />}
      </div>
    </header>
  );
}

/**
 * Slim progress bar along the header's bottom edge while a navigation's loaders run. It fades in
 * only after 300 ms (base.css `[data-slot="route-pending"]`), so fast navigations never flash it; the old page
 * stays usable meanwhile and a second click still wins.
 */
function RoutePendingBar() {
  const pending = useRouterState({ select: (s) => s.status === "pending" });
  if (!pending) return null;
  return (
    // Styled in base.css ([data-slot="route-pending"]) to keep the entry chunk small.
    <div aria-hidden="true" data-slot="route-pending" />
  );
}

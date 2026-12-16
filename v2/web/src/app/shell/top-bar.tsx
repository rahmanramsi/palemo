import { useLingui } from "@lingui/react";
import { useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import { Suspense, useCallback, useEffect, useState } from "react";

import { usePreferences } from "@/app/preferences";
import { BrandMark } from "@/app/shell/brand-mark";
import { UserMenu } from "@/app/shell/lazy-menus";
import { NotificationBell } from "@/app/shell/notification-bell";
import { useAreaLabel, usePageTitle, useTitleOverride } from "@/app/shell/use-page-title";
import { OpenPagesButton, TabStrip } from "@/app/workspace-tabs";
import { useMediaQuery } from "@/shared/overlays/use-media-query";
import { lazyWithRetry } from "@/shared/lib/lazy";
import type { HeadingDuplicate } from "@/app/shell/heading-duplicate-watch";

const HeadingDuplicateWatch = lazyWithRetry(() => import("@/app/shell/heading-duplicate-watch"));
const watcherLoaded = HeadingDuplicateWatch.preload();
const LG_QUERY = "(min-width: 64rem)";
const MD_QUERY = "(min-width: 48rem)";
const WATCHER_NEVER_REPORTS_SAFETY_NET_MS = 1000;

export function TopBar() {
  const { i18n } = useLingui();
  const override = useTitleOverride();
  const area = useAreaLabel();
  const pageTitle = usePageTitle();
  const title = override ?? area ?? pageTitle;
  const text = title ? i18n._(title) : "Palemo";
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isLarge = useMediaQuery(LG_QUERY);
  const isMedium = useMediaQuery(MD_QUERY);
  const { workspaceTabs } = usePreferences();
  const watchKey = `${pathname}\n${text}`;
  const [heading, setHeading] = useState<HeadingDuplicate>({ key: "", visible: false });
  const [reported, setReported] = useState(false);
  const [watcherUnavailable, setWatcherUnavailable] = useState(false);
  const onHeading = useCallback((value: HeadingDuplicate) => {
    setHeading(value);
    setReported(true);
  }, []);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void watcherLoaded.then((module) => {
      if (!live) return;
      if (!module || typeof IntersectionObserver === "undefined") setWatcherUnavailable(true);
      else timer = setTimeout(() => setReported(true), WATCHER_NEVER_REPORTS_SAFETY_NET_MS);
    });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  const duplicate =
    !watcherUnavailable && (!reported || heading.key !== watchKey || heading.visible);
  return (
    <header
      data-slot="top-bar"
      className="sticky top-0 z-30 border-b bg-background pt-[env(safe-area-inset-top,0px)]"
    >
      <RoutePendingBar />
      <div className="flex h-(--shell-header-bar-h) items-center gap-2 px-4 md:gap-3 md:px-[clamp(28px,5vw,72px)]">
        <BrandMark className="md:hidden" />
        <div className="relative flex h-full min-w-0 flex-1 items-center lg:hidden">
          <p
            className={cn(
              "min-w-0 flex-1 truncate font-heading text-base font-semibold md:text-sm md:font-medium md:text-muted-foreground",
              duplicate && "invisible",
            )}
          >
            {text}
          </p>
        </div>
        {isLarge ? null : (
          <Suspense fallback={null}>
            <HeadingDuplicateWatch watchKey={watchKey} text={text} onChange={onHeading} />
          </Suspense>
        )}
        <div data-slot="workspace-tabs" className="hidden h-full min-w-0 flex-1 lg:flex">
          {isLarge && workspaceTabs ? (
            <Suspense fallback={null}>
              <div className="h-full min-w-0 flex-1">
                <TabStrip />
              </div>
            </Suspense>
          ) : null}
        </div>
        <div data-slot="open-pages" className="hidden size-9 shrink-0 md:block lg:hidden">
          {isMedium && !isLarge && workspaceTabs ? (
            <Suspense fallback={null}>
              <OpenPagesButton />
            </Suspense>
          ) : null}
        </div>
        {isMedium ? null : <NotificationBell />}
        {isMedium ? null : <UserMenu />}
      </div>
    </header>
  );
}

function RoutePendingBar() {
  const pending = useRouterState({ select: (s) => s.status === "pending" });
  const [wasPending, setWasPending] = useState(pending);
  const [run, setRun] = useState(pending ? 1 : 0);
  const [shown, setShown] = useState(pending);
  if (pending !== wasPending) {
    setWasPending(pending);
    if (pending) {
      setRun((n) => n + 1);
      setShown(true);
    }
  }
  if (!shown) return null;
  return (
    <div
      key={run}
      aria-hidden="true"
      data-slot="route-pending"
      data-done={pending ? undefined : ""}
      onTransitionEnd={(event) => {
        if (!pending && getComputedStyle(event.currentTarget).opacity === "0") setShown(false);
      }}
    />
  );
}

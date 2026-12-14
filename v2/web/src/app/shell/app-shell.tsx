import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { Outlet, useRouter } from "@tanstack/react-router";
import { Suspense, useEffect } from "react";

import { BottomNav } from "@/app/shell/bottom-nav";
import { Sidebar } from "@/app/shell/sidebar";
import { TopBar } from "@/app/shell/top-bar";
import {
  useAreaLabel,
  useEntityTitle,
  usePageTitle,
  useTitleOverride,
} from "@/app/shell/use-page-title";
import { WorkspaceTabsController } from "@/app/workspace-tabs";
import { TimerBar } from "@/features/time-tracking/shell";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";

/**
 * Mobile-first application shell (W11, UX §4–5). Phones: top bar + fixed bottom nav (+ reserved
 * timer bar). md: icon rail. lg: full 248px sidebar. The window is the scroll container, so the
 * browser chrome collapses on phones and scroll restoration works per route.
 */
export function AppShell() {
  const { t } = useLinguiMacro();
  useFocusHeadingOnNavigate();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[4.5rem_minmax(0,1fr)] lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="fixed start-3 top-3 z-50 -translate-y-[200%] rounded-lg border bg-background px-4 py-3 text-sm font-semibold text-foreground shadow-lg focus-visible:translate-y-0 focus-visible:-outline-offset-4"
      >
        {t`Skip to content`}
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-col">
        <TopBar />
        <main
          id="main"
          tabIndex={-1}
          className="flex-1 px-4 pt-6 pb-[calc(var(--shell-bottom-h)+1.5rem)] outline-none md:px-[clamp(28px,5vw,72px)] md:pt-9 md:pb-16"
        >
          <Outlet />
        </main>
      </div>
      {/* Active timer bar on phones (W5): sits above the bottom nav; while it runs its height is
          added to --shell-bottom-h (base.css), so docked bars move up with it (F-r5-035). */}
      <div data-slot="timer-bar" className="shell-timer-bar">
        <Suspense fallback={null}>
          <TimerBar />
        </Suspense>
      </div>
      <BottomNav />
      {/* Open pages (WT): follows every page at every width; the strip itself is in the top bar. */}
      <Suspense fallback={null}>
        <WorkspaceTabsController />
      </Suspense>
    </div>
  );
}

/**
 * Keeps document.title in sync with the route title and the active language; a detail page's
 * entity title (useDocumentEntityTitle) takes precedence while that page is mounted.
 */
export function useDocumentTitle() {
  const { i18n } = useLingui();
  const title = usePageTitle();
  const override = useTitleOverride();
  const entity = useEntityTitle();
  const area = useAreaLabel();
  // List and settings pages: "<page> – <area> – Palemo" when the page sits inside a named area
  // ("Divisions – Organization – Palemo", D-18); entity titles already carry their module.
  const page = title ? i18n._(title) : null;
  const areaText = area ? i18n._(area) : null;
  const routeText = page && areaText && areaText !== page ? `${page} – ${areaText}` : page;
  const text = override ? i18n._(override) : (entity ?? routeText);
  useEffect(() => {
    document.title = text ? `${text} – Palemo` : "Palemo";
  }, [text]);
}

/**
 * After client-side navigation, move focus to the new page's <h1> (UX §5.2); when the link names a
 * section (`#hash`) that is on the page, to that section instead, where the router scrolls it.
 */
function useFocusHeadingOnNavigate() {
  const router = useRouter();
  useEffect(
    () =>
      router.subscribe("onResolved", (event) => {
        if (!event.pathChanged || !event.fromLocation) return;
        const hash = event.toLocation.hash;
        const section = hash ? document.getElementById(decodeURIComponent(hash)) : null;
        if (section) {
          if (section.tabIndex < 0 && !section.hasAttribute("tabindex")) section.tabIndex = -1;
          section.focus({ preventScroll: true });
          return;
        }
        const heading = document.getElementById(PAGE_HEADING_ID) ?? document.getElementById("main");
        heading?.focus({ preventScroll: true });
      }),
    [router],
  );
}

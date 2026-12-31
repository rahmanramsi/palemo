import { useLingui } from "@lingui/react/macro";
import { useRouterState } from "@tanstack/react-router";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";

import { AppSidebar } from "@/app/shell/app-sidebar";
import { NavTrigger, useNavTriggerShown } from "@/app/shell/nav-trigger";
import { PAGE_SCROLLER_ID } from "@/app/shell/page-scroller";
import { SearchProvider } from "@/app/shell/search/search";
import { ShellStateProvider, useShellState } from "@/app/shell/shell-state";
import { useSidebarOpen } from "@/app/shell/sidebar-open";
import { useFocusHeadingOnNavigate } from "@/app/shell/use-focus-heading";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip-provider";
import {
  PageHeaderLeadProvider,
  type PageHeaderLeadValue,
} from "@/shared/components/page-header-lead";

const appWidths = {
  "--sidebar-width": "18.5rem",
  "--sidebar-width-icon": "3.5rem",
} as CSSProperties;
const consoleWidths = { "--sidebar-width": "15.5rem" } as CSSProperties;

function NavigationArea({ children }: { children: ReactNode }) {
  const inConsole = useShellState().space === "console";
  const [open, setOpen] = useSidebarOpen(inConsole ? "console" : "app");
  return (
    <SidebarProvider
      open={open}
      onOpenChange={setOpen}
      style={inConsole ? consoleWidths : appWidths}
    >
      {children}
    </SidebarProvider>
  );
}

export function ShellFrame({ children }: { children: ReactNode }) {
  const { t } = useLingui();
  useFocusHeadingOnNavigate();
  return (
    <ShellStateProvider>
      <TooltipProvider>
        <NavigationArea>
          <a
            href={`#${PAGE_SCROLLER_ID}`}
            className="fixed start-3 top-3 z-50 -translate-y-[200%] rounded-lg border bg-background px-4 py-3 text-sm font-semibold text-foreground shadow-lg focus-visible:translate-y-0 focus-visible:-outline-offset-4"
          >
            {t`Skip to content`}
          </a>
          <SearchProvider>
            <AppSidebar />
            <PageArea>{children}</PageArea>
          </SearchProvider>
        </NavigationArea>
      </TooltipProvider>
    </ShellStateProvider>
  );
}

function PageArea({ children }: { children: ReactNode }) {
  const triggerShown = useNavTriggerShown();
  const [leadCount, setLeadCount] = useState(0);
  const lead = useMemo<PageHeaderLeadValue>(
    () => ({
      node: <NavTrigger />,
      register: () => {
        setLeadCount((n) => n + 1);
        return () => setLeadCount((n) => n - 1);
      },
    }),
    [],
  );
  return (
    <SidebarInset>
      <RoutePendingBar />
      <main
        id={PAGE_SCROLLER_ID}
        tabIndex={-1}
        data-scroll-restoration-id="page"
        className="relative min-h-0 flex-1 overflow-x-clip overflow-y-auto overscroll-contain outline-none [&:not(:has([data-slot=page-frame]))]:px-4 [&:not(:has([data-slot=page-frame]))]:pt-6 [&:not(:has([data-slot=page-frame]))]:pb-16"
      >
        {triggerShown && leadCount === 0 ? (
          <div data-slot="page-bar" className="-mt-6 flex h-12 items-center">
            <NavTrigger />
          </div>
        ) : null}
        <PageHeaderLeadProvider value={lead}>{children}</PageHeaderLeadProvider>
      </main>
    </SidebarInset>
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

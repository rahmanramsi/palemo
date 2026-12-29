import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import { Suspense, useMemo, useState, type ReactNode } from "react";

import { ShellPanelButton } from "@/app/shell/panel-button";
import { ShellColumns } from "@/app/shell/shell-columns";
import { inlinePanelOf, showsTabletPanelToggle } from "@/app/shell/shell-model";
import { ShellStateProvider, useShellState } from "@/app/shell/shell-state";
import { useFocusHeadingOnNavigate } from "@/app/shell/use-focus-heading";
import { lazyWithRetry } from "@/shared/lib/lazy";
import {
  PageHeaderLeadProvider,
  type PageHeaderLeadValue,
} from "@/shared/components/page-header-lead";

export interface ShellFrameSlots {
  divisionPicker: ReactNode;
  divisionTile: ReactNode;
  timer: ReactNode;
  account: ReactNode;
  workPanel: ReactNode;
}

const ShellDrawer = lazyWithRetry(() => import("@/app/shell/shell-drawer"));

export function ShellFrame({ children, ...slots }: ShellFrameSlots & { children: ReactNode }) {
  return (
    <ShellStateProvider>
      <ShellLayout slots={slots}>{children}</ShellLayout>
    </ShellStateProvider>
  );
}

function ShellLayout({ slots, children }: { slots: ShellFrameSlots; children: ReactNode }) {
  const { t } = useLinguiMacro();
  useFocusHeadingOnNavigate();
  const { width, space, tabletPanelOpen } = useShellState();
  const [leadCount, setLeadCount] = useState(0);
  const lead = useMemo<PageHeaderLeadValue>(
    () => ({
      node: <ShellPanelButton className="-ms-2" />,
      register: () => {
        setLeadCount((n) => n + 1);
        return () => setLeadCount((n) => n - 1);
      },
    }),
    [],
  );
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[auto_minmax(0,1fr)]">
      <a
        href="#main"
        className="fixed start-3 top-3 z-50 -translate-y-[200%] rounded-lg border bg-background px-4 py-3 text-sm font-semibold text-foreground shadow-lg focus-visible:translate-y-0 focus-visible:-outline-offset-4"
      >
        {t`Skip to content`}
      </a>
      {width === "phone" ? (
        <Suspense fallback={null}>
          <ShellDrawer slots={slots} />
        </Suspense>
      ) : (
        <aside aria-label={t`Sidebar`} className="sticky top-0 flex h-dvh">
          <ShellColumns slots={slots} panel={inlinePanelOf(width, space, tabletPanelOpen)} />
        </aside>
      )}
      <div className="flex min-w-0 flex-col">
        <PageBar inHeader={leadCount > 0} />
        <main
          id="main"
          tabIndex={-1}
          className="flex-1 outline-none [&:not(:has([data-slot=page-frame]))]:px-4 [&:not(:has([data-slot=page-frame]))]:pt-6 [&:not(:has([data-slot=page-frame]))]:pb-16"
        >
          <PageHeaderLeadProvider value={lead}>{children}</PageHeaderLeadProvider>
        </main>
      </div>
    </div>
  );
}

function PageBar({ inHeader }: { inHeader: boolean }) {
  const { width, space } = useShellState();
  const toggle = !inHeader && (width === "phone" || showsTabletPanelToggle(width, space));
  return (
    <div
      data-slot="page-bar"
      className={cn(
        "relative z-30 bg-background",
        width === "phone" ? "pt-[env(safe-area-inset-top,0px)]" : null,
      )}
    >
      <RoutePendingBar />
      {toggle ? (
        <div className="flex h-(--shell-header-bar-h) items-center px-4">
          <ShellPanelButton className="-ms-2" />
        </div>
      ) : null}
    </div>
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

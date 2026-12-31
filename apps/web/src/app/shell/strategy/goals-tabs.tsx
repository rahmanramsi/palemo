import { useLingui } from "@lingui/react/macro";
import { Link, useLocation } from "@tanstack/react-router";
import { useLayoutEffect, useSyncExternalStore } from "react";

import { useBadgeCounts } from "@/app/shell/badge-counts";
import {
  badgeText,
  goalsTabOf,
  goalsTabPaths,
  goalsTabs,
  hasWork,
  type GoalsTab,
} from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/shared/lib/utils";

const tabClass =
  "flex-none px-0.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 data-active:after:bg-mark";

let placed = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function place(change: 1 | -1): void {
  placed += change;
  listeners.forEach((listener) => listener());
}

function TabsRow({ current, className }: { current: GoalsTab; className?: string }) {
  const { t } = useLingui();
  const { viewer } = useShellState();
  const { actualsToFill } = useBadgeCounts(viewer);
  const count = badgeText(actualsToFill);
  const labels: Record<GoalsTab, string> = {
    map: t`Map`,
    division: t`Division goals`,
    mine: t`My KPIs`,
  };
  const shown = goalsTabs.filter((tab) => tab !== "mine" || (viewer !== null && hasWork(viewer)));
  return (
    <Tabs value={current} data-goals-tabs="" className={cn("min-w-0 shrink-0", className)}>
      <TabsList variant="line" aria-label={t`Goals`} className="gap-4 p-0">
        {shown.map((tab) => (
          <TabsTrigger
            key={tab}
            value={tab}
            nativeButton={false}
            className={tabClass}
            render={<Link to={goalsTabPaths[tab]} />}
          >
            {labels[tab]}
            {tab === "mine" && count ? (
              <span className="font-numeric text-xs text-muted-foreground tabular-nums">
                {count}
                <span className="sr-only"> {t`to fill in`}</span>
              </span>
            ) : null}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export function GoalsTabs({ className }: { className?: string }) {
  const current = goalsTabOf(useLocation({ select: (location) => location.pathname }));
  useLayoutEffect(() => {
    place(1);
    return () => place(-1);
  }, []);
  return current ? <TabsRow current={current} {...(className ? { className } : {})} /> : null;
}

export function GoalsTabsRow() {
  const current = goalsTabOf(useLocation({ select: (location) => location.pathname }));
  const pageHasTabs = useSyncExternalStore(
    subscribe,
    () => placed > 0,
    () => false,
  );
  if (!current || pageHasTabs) return null;
  return (
    <div className="flex min-h-11 items-center border-t px-4">
      <TabsRow current={current} />
    </div>
  );
}

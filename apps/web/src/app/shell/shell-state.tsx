import { useLocation } from "@tanstack/react-router";
import { createContext, use, useEffect, type ReactNode } from "react";

import { areaOfOrigin } from "@/app/navigation-origin";
import { storageKeys, writePreference } from "@/app/preferences-storage";
import { useSession } from "@/app/session";
import {
  activeItemsOf,
  bootHintOf,
  hasMenuItem,
  shellViewerOf,
  type ActiveItems,
  type ShellViewer,
} from "@/app/shell/shell-model";
import { useCurrentNavHref, useNavigationOrigin } from "@/app/shell/use-page-title";

export interface ShellState {
  viewer: ShellViewer | null;
  active: ActiveItems;
}

const noActive: ActiveItems = { item: null, org: null, work: null };

const ShellStateContext = createContext<ShellState | null>(null);

export function ShellStateProvider({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const pathname = useLocation({ select: (l) => l.pathname });
  const originArea = useCurrentNavHref();
  const linkOrigin = useNavigationOrigin();
  const viewer = me ? shellViewerOf(me) : null;
  const openedFromReviews = useLocation({
    select: (l) => (l.search as { from?: unknown }).from === "reviews",
  });
  const fromReviews =
    openedFromReviews && viewer !== null && hasMenuItem(viewer, "reviews") ? "reviews" : null;
  const origin = pathname.startsWith("/tasks/") ? fromReviews : linkOrigin;
  const linkOriginArea = origin ? areaOfOrigin[origin] : null;
  const active = viewer ? activeItemsOf(viewer, pathname, originArea, linkOriginArea) : noActive;
  const bootHint = viewer ? bootHintOf(viewer) : null;
  useEffect(() => {
    if (bootHint) writePreference(storageKeys.bootShell, bootHint);
  }, [bootHint]);
  return <ShellStateContext value={{ viewer, active }}>{children}</ShellStateContext>;
}

export function useShellState(): ShellState {
  const state = use(ShellStateContext);
  if (!state) throw new Error("useShellState outside ShellStateProvider");
  return state;
}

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
  type ShellSpace,
  type ShellViewer,
} from "@/app/shell/shell-model";
import { shownSpaceOf } from "@/app/shell/spaces/address";
import { useSpacesMemory, type SpacesMemory, type SpacesOwner } from "@/app/shell/spaces/memory";
import { useCurrentNavHref, useNavigationOrigin } from "@/app/shell/use-page-title";

export interface ShellState {
  viewer: ShellViewer | null;
  active: ActiveItems;
  space: ShellSpace;
  memory: SpacesMemory;
}

const noActive: ActiveItems = { space: null, item: null, work: null };

export function useSpacesOwner(): SpacesOwner | null {
  const { me } = useSession();
  return me ? { tenantId: me.tenant.id, userId: me.user.id } : null;
}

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
  const memory = useSpacesMemory(useSpacesOwner());
  const space = viewer ? shownSpaceOf(viewer, active.space, memory) : "work";
  const bootHint = viewer ? bootHintOf(viewer) : null;
  useEffect(() => {
    if (bootHint) writePreference(storageKeys.bootShell, bootHint);
  }, [bootHint]);
  return (
    <ShellStateContext value={{ viewer, active, space, memory }}>{children}</ShellStateContext>
  );
}

export function useShellState(): ShellState {
  const state = use(ShellStateContext);
  if (!state) throw new Error("useShellState outside ShellStateProvider");
  return state;
}

import { useLocation } from "@tanstack/react-router";
import { createContext, use, useEffect, useState, type ReactNode } from "react";

import { areaOfOrigin } from "@/app/navigation-origin";
import { storageKeys, writePreference } from "@/app/preferences-storage";
import { useSession } from "@/app/session";
import {
  activeItemsOf,
  bootHintOf,
  DESKTOP_QUERY,
  shellPathOf,
  shellViewerOf,
  spaceOf,
  TABLET_QUERY,
  type ActiveItems,
  type ShellSpace,
  type ShellViewer,
  type ShellWidth,
} from "@/app/shell/shell-model";
import { useTabletPanel } from "@/app/shell/tablet-panel";
import { useCurrentNavHref, useNavigationOrigin } from "@/app/shell/use-page-title";
import { useMediaQuery } from "@/shared/overlays/use-media-query";

export interface ShellState {
  viewer: ShellViewer | null;
  width: ShellWidth;
  space: ShellSpace;
  active: ActiveItems;
  tabletPanelOpen: boolean;
  drawerOpen: boolean;
  drawerClosedByNavigation: boolean;
  setDrawerOpen: (open: boolean) => void;
}

interface DrawerState {
  openedAt: string | null;
  closedByNavigation: boolean;
}

const noActive: ActiveItems = { rail: null, orgPanel: null, workPanel: null };

const ShellStateContext = createContext<ShellState | null>(null);

function useWidth(): ShellWidth {
  const tablet = useMediaQuery(TABLET_QUERY);
  const desktop = useMediaQuery(DESKTOP_QUERY);
  if (desktop) return "desktop";
  return tablet ? "tablet" : "phone";
}

export function ShellStateProvider({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const pathname = useLocation({ select: (l) => l.pathname });
  const href = useLocation({ select: (l) => l.href });
  const width = useWidth();
  const tabletPanelOpen = useTabletPanel();
  const [drawer, setDrawer] = useState<DrawerState>({ openedAt: null, closedByNavigation: false });
  if (drawer.openedAt !== null && drawer.openedAt !== href) {
    setDrawer({ openedAt: null, closedByNavigation: true });
  }
  const originArea = useCurrentNavHref();
  const linkOrigin = useNavigationOrigin();
  const linkOriginArea = linkOrigin ? areaOfOrigin[linkOrigin] : null;
  const viewer = me ? shellViewerOf(me) : null;
  const space = viewer
    ? spaceOf(viewer, shellPathOf(pathname, originArea, linkOriginArea))
    : "other";
  const active = viewer ? activeItemsOf(viewer, pathname, originArea, linkOriginArea) : noActive;
  const bootHint = viewer ? bootHintOf(viewer) : null;
  useEffect(() => {
    if (bootHint) writePreference(storageKeys.bootShell, bootHint);
  }, [bootHint]);
  const state: ShellState = {
    viewer,
    width,
    space,
    active,
    tabletPanelOpen,
    drawerOpen: drawer.openedAt === href,
    drawerClosedByNavigation: drawer.closedByNavigation,
    setDrawerOpen: (open) => setDrawer({ openedAt: open ? href : null, closedByNavigation: false }),
  };
  return <ShellStateContext value={state}>{children}</ShellStateContext>;
}

export function useShellState(): ShellState {
  const state = use(ShellStateContext);
  if (!state) throw new Error("useShellState outside ShellStateProvider");
  return state;
}

import type { AnyRouter } from "@tanstack/react-router";

import {
  activeItemsOf,
  appHomeOf,
  chosenGoalsTab,
  goalsTabPaths,
  hasSpace,
  spaceHomeOf,
  spaceOf,
  type ShellItem,
  type ShellSpace,
  type ShellViewer,
} from "@/app/shell/shell-model";
import type { ShellLinkTarget } from "@/app/shell/shell-link";
import { rememberedAddress, type SpacesMemory } from "@/app/shell/spaces/memory";

declare module "@tanstack/react-router" {
  interface HistoryState {
    palemoRestored?: boolean;
  }
}

const pagesNotKept = /\/(?:new|edit|import)\/?$/;
const redirectingPages = /^\/(?:goals|admin|reviews\/[^/]+)\/?$/;

const passingSearch = new Set([
  "about",
  "activity",
  "checkin",
  "edit",
  "editMission",
  "event",
  "member",
  "new",
  "peek",
  "people",
  "period",
  "record",
  "task",
  "team",
]);

const panelSearch = ["at", "kpi", "show"];

export function addressToKeep(
  pathname: string,
  searchStr: string,
  panelsFillScreen = false,
): string | null {
  if (pagesNotKept.test(pathname) || redirectingPages.test(pathname)) return null;
  const params = new URLSearchParams(searchStr);
  if (params.has("checkin")) params.delete("kpi");
  for (const key of [...params.keys()]) if (passingSearch.has(key)) params.delete(key);
  if (panelsFillScreen) for (const key of panelSearch) params.delete(key);
  const search = params.toString();
  return search ? `${pathname}?${search}` : pathname;
}

const pathOf = (address: string) => address.split(/[?#]/, 1)[0] ?? address;

export function mayReopen(viewer: ShellViewer, space: ShellSpace, address: string): boolean {
  const pathname = pathOf(address);
  if (spaceOf(viewer, pathname) !== space) return false;
  const { item, work } = activeItemsOf(viewer, pathname);
  if (item === null && work === null) return false;
  if (pathname === goalsTabPaths.mine) return chosenGoalsTab(viewer, "mine", 0) === "mine";
  return true;
}

export function goalsLink(
  viewer: ShellViewer,
  memory: SpacesMemory,
  actualsToFill: number,
): ShellLinkTarget {
  return { to: goalsTabPaths[chosenGoalsTab(viewer, memory.goals, actualsToFill)] };
}

export function itemLink(
  viewer: ShellViewer,
  item: ShellItem,
  memory: SpacesMemory,
  actualsToFill: number,
): ShellLinkTarget {
  return item.id === "goals" ? goalsLink(viewer, memory, actualsToFill) : { to: item.to };
}

export function linkOfAddress(router: AnyRouter, address: string): ShellLinkTarget {
  const url = new URL(address, "http://localhost");
  return {
    to: url.pathname,
    search: router.options.parseSearch?.(url.search) ?? {},
  } as ShellLinkTarget;
}

export function spaceLink(
  router: AnyRouter,
  viewer: ShellViewer,
  space: ShellSpace,
  memory: SpacesMemory,
  actualsToFill: number,
): ShellLinkTarget {
  const address = rememberedAddress(memory, space, viewer.activeDivisionId);
  if (address && mayReopen(viewer, space, address)) {
    return {
      ...linkOfAddress(router, address),
      state: { palemoRestored: true },
    } as ShellLinkTarget;
  }
  return spaceHomeLink(viewer, space, memory, actualsToFill);
}

export function spaceHomeLink(
  viewer: ShellViewer,
  space: ShellSpace,
  memory: SpacesMemory,
  actualsToFill: number,
): ShellLinkTarget {
  const home = spaceHomeOf(viewer, space);
  return home ? itemLink(viewer, home, memory, actualsToFill) : { to: "/" };
}

export function shownSpaceOf(
  viewer: ShellViewer,
  pageSpace: ShellSpace | null,
  memory: SpacesMemory,
): ShellSpace {
  if (pageSpace) return pageSpace;
  if (memory.space && hasSpace(viewer, memory.space)) return memory.space;
  return spaceOf(viewer, appHomeOf(viewer).to) ?? "knowledge";
}

export function lastAppSpaceOf(viewer: ShellViewer, memory: SpacesMemory): ShellSpace {
  return shownSpaceOf(viewer, null, memory);
}

// Tab actions shared by the strip, its menu and the phone list. Navigation goes through the router
// (Back/Forward stay the browser's history, WT-2); the tab list changes once the page resolved.
import type { useRouter } from "@tanstack/react-router";

import {
  getTabsState,
  markPendingActivate,
  neighbourOf,
  removeTabs,
  type TabsState,
} from "./store";
import type { Tab } from "./model";

type Router = ReturnType<typeof useRouter>;

/** Closing the page on screen: the next tab's page opens; the tab goes once it has resolved. */
let pendingClose: { id: string; href: string } | null = null;

export function takePendingClose(href: string): string | null {
  const pending = pendingClose;
  pendingClose = null;
  // Another location (an unsaved-changes guard kept the page): the tab stays.
  return pending && pending.href === href ? pending.id : null;
}

/** Show a tab: navigate to its last URL (a plain push, so Back returns to the previous page). */
export function openTab(router: Router, tab: Tab) {
  if (getTabsState().activeId === tab.id) return;
  markPendingActivate(tab.id);
  void router.navigate({ href: tab.href });
}

export function closeTab(router: Router, id: string) {
  const { activeId } = getTabsState();
  if (id !== activeId) {
    removeTabs([id]);
    return;
  }
  const next = neighbourOf(id);
  const href = next?.href ?? "/";
  pendingClose = { id, href };
  if (next) markPendingActivate(next.id);
  void router.navigate({ href });
}

/** Close every other unpinned tab (pinned tabs stay, like browsers and editors). */
export function closeOthers(router: Router, id: string) {
  const { tabs, activeId } = getTabsState();
  const keep = tabs.find((tab) => tab.id === id);
  if (!keep) return;
  const others = tabs.filter((tab) => tab.id !== id && !tab.pinned && tab.id !== activeId);
  removeTabs(others.map((tab) => tab.id));
  if (activeId && activeId !== id && !tabs.find((tab) => tab.id === activeId)?.pinned) {
    // The page on screen is one of the others: show the kept tab, then close it.
    pendingClose = { id: activeId, href: keep.href };
    openTab(router, keep);
  }
}

/**
 * One rule in the strip, its menu and the phone list: a pinned tab is closed after unpinning it
 * (like a pinned browser tab, it has no close button); the only tab, the home page, stays.
 */
export const canClose = (state: TabsState, tab: Tab) =>
  !tab.pinned && !(state.tabs.length === 1 && tab.routeId === "/_app/");

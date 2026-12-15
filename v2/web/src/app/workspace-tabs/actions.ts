import type { useRouter } from "@tanstack/react-router";

import { withoutInferredOrigin } from "@/app/navigation-origin";

import {
  getTabsState,
  markPendingActivate,
  neighbourOf,
  removeTabs,
  type TabsState,
} from "./store";
import type { Tab } from "./model";

type Router = ReturnType<typeof useRouter>;

let pendingClose: { id: string; href: string } | null = null;

export function takePendingClose(href: string): string | null {
  const pending = pendingClose;
  pendingClose = null;
  return pending && pending.href === href ? pending.id : null;
}

export function openTab(router: Router, tab: Tab) {
  if (getTabsState().activeId === tab.id) return;
  markPendingActivate(tab.id);
  void withoutInferredOrigin(() => router.navigate({ href: tab.href }));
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
  void withoutInferredOrigin(() => router.navigate({ href }));
}

export function closeOthers(router: Router, id: string) {
  const { tabs, activeId } = getTabsState();
  const keep = tabs.find((tab) => tab.id === id);
  if (!keep) return;
  const others = tabs.filter((tab) => tab.id !== id && !tab.pinned && tab.id !== activeId);
  removeTabs(others.map((tab) => tab.id));
  if (activeId && activeId !== id && !tabs.find((tab) => tab.id === activeId)?.pinned) {
    pendingClose = { id: activeId, href: keep.href };
    openTab(router, keep);
  }
}

export const canClose = (state: TabsState, tab: Tab) =>
  !tab.pinned && !(state.tabs.length === 1 && tab.routeId === "/_app/");

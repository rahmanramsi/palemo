// In-memory state of the open pages (one external store, no library: W8). Pinned tabs always come
// first. Only route identity is kept; titles are derived (WT-7). Purged with the session cache.
import { useSyncExternalStore } from "react";

import { recordSearch, sameTarget, TAB_LIMIT, type Tab, type TabSearch } from "./model";

export interface TabsState {
  tabs: readonly Tab[];
  activeId: string | null;
}

let state: TabsState = { tabs: [], activeId: null };
const listeners = new Set<() => void>();
/** History entry key (`__TSR_key`) → tab id, so Back/Forward return to the same tab. */
const entries = new Map<string, string>();
/** Tab chosen in the strip/list: the next resolved location belongs to it. */
let pendingActivate: string | null = null;

function set(next: TabsState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export const getTabsState = () => state;

export function subscribeTabs(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTabsState(): TabsState {
  return useSyncExternalStore(subscribeTabs, getTabsState);
}

const sortPinnedFirst = (tabs: Tab[]) => [
  ...tabs.filter((tab) => tab.pinned),
  ...tabs.filter((tab) => !tab.pinned),
];

export interface Visit {
  routeId: string;
  params: Record<string, string>;
  search: TabSearch;
  href: string;
  /** History entry key of the location. */
  entryKey: string | undefined;
  /** False when only the search/hash changed (same page, e.g. a filter). */
  pathChanged: boolean;
}

export interface Eviction {
  closed: Tab;
  index: number;
  openedId: string;
  previousId: string | null;
}

export type VisitResult =
  | { kind: "ok"; tabId: string; eviction?: Eviction | undefined; chosen?: boolean }
  | { kind: "refused"; previous: Tab | undefined };

const now = () => Date.now();

/**
 * A resolved location inside the shell (WT-2): activate the matching tab or open a new one to the
 * right of the active tab. When full, close the least recently used unpinned tab (WT-5); when
 * every tab is pinned, refuse.
 */
export function visit(location: Visit): VisitResult {
  const { tabs, activeId } = state;
  const update = (tab: Tab): Tab => ({
    ...tab,
    search: location.search,
    href: location.href,
    lastActiveAt: now(),
  });
  const activate = (tab: Tab): VisitResult => {
    if (location.entryKey) entries.set(location.entryKey, tab.id);
    set({ tabs: tabs.map((t) => (t.id === tab.id ? update(t) : t)), activeId: tab.id });
    return { kind: "ok", tabId: tab.id, chosen: tab.id === chosen };
  };
  const byId = (id: string | null | undefined) =>
    id ? tabs.find((tab) => tab.id === id && tab.routeId === location.routeId) : undefined;

  const chosen = pendingActivate;
  pendingActivate = null;
  const active = tabs.find((tab) => tab.id === activeId);
  const found =
    // A tab chosen in the strip, or the tab this history entry belongs to (Back/Forward).
    byId(chosen) ??
    byId(location.entryKey ? entries.get(location.entryKey) : undefined) ??
    // Same page, other search (a filter, a dialog in the URL), also on "new" forms; another
    // division (`?division=`) is another page.
    (!location.pathChanged &&
    active?.routeId === location.routeId &&
    recordSearch(active.routeId, active.search) === recordSearch(location.routeId, location.search)
      ? active
      : undefined) ??
    tabs.find((tab) => sameTarget(tab, location.routeId, location.params, location.search));
  if (found) return activate(found);

  const tab: Tab = {
    id: crypto.randomUUID(),
    routeId: location.routeId,
    params: location.params,
    search: location.search,
    pinned: false,
    href: location.href,
    lastActiveAt: now(),
  };
  let next = [...tabs];
  let eviction: Eviction | undefined;
  if (next.length >= TAB_LIMIT) {
    // Least recently used unpinned tab; tabs that are not shown hold no unsaved input (only the
    // active page is rendered, and leaving it passes the discard guard).
    const victim = next
      .filter((t) => !t.pinned)
      .reduce<Tab | undefined>(
        (lru, t) => (!lru || t.lastActiveAt < lru.lastActiveAt ? t : lru),
        undefined,
      );
    if (!victim) return { kind: "refused", previous: active };
    const index = next.indexOf(victim);
    next.splice(index, 1);
    eviction = { closed: victim, index, openedId: tab.id, previousId: activeId };
  }
  const at = active ? next.indexOf(active) : -1;
  next.splice(at < 0 ? next.length : at + 1, 0, tab);
  next = sortPinnedFirst(next);
  if (location.entryKey) entries.set(location.entryKey, tab.id);
  set({ tabs: next, activeId: tab.id });
  return { kind: "ok", tabId: tab.id, eviction };
}

/** The current location is no tab (not allowlisted): nothing is marked current. */
export function clearActive() {
  pendingActivate = null;
  if (state.activeId !== null) set({ ...state, activeId: null });
}

/** The next resolved location belongs to this tab (navigating from the strip or list). */
export function markPendingActivate(id: string) {
  pendingActivate = id;
}

export function removeTabs(ids: readonly string[]) {
  const drop = new Set(ids);
  const tabs = state.tabs.filter((tab) => !drop.has(tab.id));
  set({ tabs, activeId: state.activeId && drop.has(state.activeId) ? null : state.activeId });
}

/**
 * A record was deleted in the app: close every tab about it (its detail page and forms, matched
 * by path param). Call before leaving the page, so the next page doesn't evict another tab.
 */
export function removeRecordTabs(recordId: string) {
  const ids = state.tabs
    .filter((tab) => Object.values(tab.params).includes(recordId))
    .map((tab) => tab.id);
  if (ids.length) removeTabs(ids);
}

/** The tab to show after closing `id` (right neighbour, else left), like browsers. */
export function neighbourOf(id: string): Tab | undefined {
  const index = state.tabs.findIndex((tab) => tab.id === id);
  return state.tabs[index + 1] ?? state.tabs[index - 1];
}

export function setPinned(id: string, pinned: boolean) {
  const tabs = state.tabs.map((tab) => (tab.id === id ? { ...tab, pinned } : tab));
  // Pinning moves the tab to the end of the pinned group; unpinning to the start of the rest.
  const tab = tabs.find((t) => t.id === id);
  if (!tab) return;
  const rest = tabs.filter((t) => t.id !== id);
  const pinnedCount = rest.filter((t) => t.pinned).length;
  rest.splice(pinnedCount, 0, tab);
  set({ ...state, tabs: rest });
}

/** Valid positions for `id`: within its group (pinned tabs stay first). */
/** Pass the rendered list (`tabs`) from components, so memoized results follow it. */
export function moveRange(
  id: string,
  tabs: readonly Tab[] = state.tabs,
): [min: number, max: number] {
  const pinnedCount = tabs.filter((tab) => tab.pinned).length;
  const tab = tabs.find((t) => t.id === id);
  return tab?.pinned ? [0, pinnedCount - 1] : [pinnedCount, tabs.length - 1];
}

export function moveTab(id: string, to: number) {
  const from = state.tabs.findIndex((tab) => tab.id === id);
  if (from < 0) return;
  const [min, max] = moveRange(id);
  const target = Math.min(max, Math.max(min, to));
  if (target === from) return;
  const tabs = [...state.tabs];
  const [tab] = tabs.splice(from, 1);
  tabs.splice(target, 0, tab!);
  set({ ...state, tabs });
}

export function setLabel(id: string, label: string) {
  const tab = state.tabs.find((t) => t.id === id);
  if (!tab || tab.label === label) return;
  // Not persisted and not worth a re-render of the list on every page: mutate the runtime field.
  tab.label = label;
}

/**
 * Undo of an eviction: the closed tab comes back at its place and the tab whose opening closed it
 * goes (back to the tabs before). Returns the tab to show when that page is still on screen.
 */
export function undoEviction(eviction: Eviction): { restored: boolean; show?: Tab | undefined } {
  const tabs = state.tabs.filter((tab) => tab.id !== eviction.openedId);
  if (tabs.length >= TAB_LIMIT || tabs.some((tab) => tab.id === eviction.closed.id)) {
    return { restored: false };
  }
  tabs.splice(Math.min(eviction.index, tabs.length), 0, eviction.closed);
  const sorted = sortPinnedFirst(tabs);
  const wasShown = state.activeId === eviction.openedId;
  set({ tabs: sorted, activeId: wasShown ? null : state.activeId });
  const show = sorted.find((tab) => tab.id === eviction.previousId) ?? eviction.closed;
  return { restored: true, show: wasShown ? show : undefined };
}

/** Replace the list (initial load from the API, or a merge after 412). */
export function replaceTabs(tabs: Tab[], activeId: string | null, remap?: Map<string, string>) {
  if (remap?.size) {
    for (const [key, id] of entries) entries.set(key, remap.get(id) ?? id);
    if (pendingActivate) pendingActivate = remap.get(pendingActivate) ?? pendingActivate;
  }
  set({ tabs: sortPinnedFirst(tabs).slice(0, TAB_LIMIT), activeId });
}

/** Sign-out / user switch: nothing of the previous user stays in memory. */
export function resetTabs() {
  entries.clear();
  pendingActivate = null;
  set({ tabs: [], activeId: null });
}

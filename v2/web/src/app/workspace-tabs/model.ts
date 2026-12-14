// Workspace tabs ("Open pages", WT-1..WT-15 in v2/EXECUTION.md): the data model shared by the
// store, the persistence and the UI. Lazy chunk only (the entry carries just the loader).
import { WorkspaceTabRouteId } from "@/api/generated/model/workspaceTabRouteId";

/** WT-4: at most 8 open pages (constant; a tenant setting can be added later). */
export const TAB_LIMIT = 8;

/** Route ids that may be a tab: the contract allowlist (`replaceWorkspaceTabs`). */
const ALLOWED = new Set<string>(Object.values(WorkspaceTabRouteId));
// Legacy ids still accepted by the API for stored tabs, mapped to today's route.
const LEGACY: Record<string, string> = { "/_app/platform/ecopa": "/_app/platform/ecopa/" };

export function currentRouteId(routeId: string): string {
  return LEGACY[routeId] ?? routeId;
}

/**
 * Pages newer than the API's allowlist (`WorkspaceTabRouteId`): they open as tabs for this session
 * only and are never sent in the PUT (contract-web.md §H1; drop an entry once the API accepts it).
 * Empty: every tab route is stored.
 */
const SESSION_ONLY = new Set<string>();

/** True when the route may become a tab (WT: never /login, onboarding, the catch-all, …). */
export function isTabRoute(routeId: string): boolean {
  return isStoredRoute(routeId) || SESSION_ONLY.has(routeId);
}

/** True when the API stores tabs of this route (`WorkspaceTabRouteId`). */
export function isStoredRoute(routeId: string): boolean {
  return ALLOWED.has(routeId) && !(routeId in LEGACY);
}

/**
 * Search keys that name the record a page is about (`?division=` on the division and overview
 * pages): part of the tab's identity like a path param, so each division gets its own tab and the
 * list without it keeps its own.
 */
const RECORD_SEARCH: Record<string, string> = {
  "/_app/division/": "division",
  "/_app/division/members": "division",
  "/_app/division/kpis": "division",
  "/_app/division/import": "division",
  "/_app/overview/": "division",
  "/_app/overview/overdue-tasks": "division",
};

/** The record named in the search (`?division=`), when the route has one. */
export function recordSearch(routeId: string, search: TabSearch): string | undefined {
  const key = RECORD_SEARCH[routeId];
  const value = key ? search[key] : undefined;
  return typeof value === "string" && value ? value : undefined;
}

/** WT-15: "new" forms open a new tab every time (no dedup). */
export const isNewFormRoute = (routeId: string) => routeId.endsWith("/new");

/** Create and edit form pages (their tab closes once the form is saved). */
export const isFormRoute = (routeId: string) =>
  routeId.endsWith("/new") || routeId.endsWith("/edit");

export type TabSearch = Record<string, unknown>;

export interface Tab {
  /** Client-generated (crypto.randomUUID); stored by the API. */
  id: string;
  routeId: string;
  params: Record<string, string>;
  /** The route's validated search (free text included; stripped only before PUT). */
  search: TabSearch;
  pinned: boolean;
  /** Runtime only: last full URL of the tab (path + search + hash). */
  href: string;
  /** Runtime only: for LRU eviction (WT-5). */
  lastActiveAt: number;
  /** Runtime only: last known label of the record (never stored, WT-7). */
  label?: string;
}

/** Dedup (WT-2): same route id, path params and record search key; "new" forms never match. */
export function sameTarget(
  tab: Pick<Tab, "routeId" | "params" | "search">,
  routeId: string,
  params: Record<string, string>,
  search: TabSearch,
): boolean {
  if (tab.routeId !== routeId || isNewFormRoute(routeId)) return false;
  const names = Object.keys(tab.params);
  return (
    names.length === Object.keys(params).length &&
    names.every((name) => tab.params[name] === params[name]) &&
    recordSearch(routeId, tab.search) === recordSearch(routeId, search)
  );
}

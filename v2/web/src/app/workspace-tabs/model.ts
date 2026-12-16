import { WorkspaceTabRouteId } from "@/api/generated/model/workspaceTabRouteId";

export const TAB_LIMIT = 8;

const ALLOWED = new Set<string>(Object.values(WorkspaceTabRouteId));
const LEGACY_ROUTE_IDS_STILL_ACCEPTED: Record<string, string> = {
  "/_app/platform/ecopa": "/_app/platform/ecopa/",
};

export function currentRouteId(routeId: string): string {
  return LEGACY_ROUTE_IDS_STILL_ACCEPTED[routeId] ?? routeId;
}

const SESSION_ONLY = new Set<string>(["/_app/my-kpis"]);

export function isTabRoute(routeId: string): boolean {
  return isStoredRoute(routeId) || SESSION_ONLY.has(routeId);
}

export function isStoredRoute(routeId: string): boolean {
  return ALLOWED.has(routeId) && !(routeId in LEGACY_ROUTE_IDS_STILL_ACCEPTED);
}

const RECORD_SEARCH: Record<string, string> = {
  "/_app/division/": "division",
  "/_app/division/members": "division",
  "/_app/division/kpis": "division",
  "/_app/division/import": "division",
  "/_app/overview/": "division",
  "/_app/overview/overdue-tasks": "division",
};

export function recordSearch(routeId: string, search: TabSearch): string | undefined {
  const key = RECORD_SEARCH[routeId];
  const value = key ? search[key] : undefined;
  return typeof value === "string" && value ? value : undefined;
}

export const isNewFormRoute = (routeId: string) => routeId.endsWith("/new");

export const isFormRoute = (routeId: string) =>
  routeId.endsWith("/new") || routeId.endsWith("/edit");

export type TabSearch = Record<string, unknown>;

export interface Tab {
  id: string;
  routeId: string;
  params: Record<string, string>;
  search: TabSearch;
  pinned: boolean;
  href: string;
  lastActiveAt: number;
  label?: string;
}

const DIVISION_SIBLING_PAGES = new Set([
  "/_app/division/",
  "/_app/division/kpis",
  "/_app/division/members",
  "/_app/org/divisions/$divisionId/",
]);

const SECTION_SIBLING_PAGES: Record<string, string> = {
  "/_app/org/": "org",
  "/_app/org/settings": "org",
  "/_app/platform/ecopa/": "platform-ecopa",
  "/_app/platform/ecopa/sync": "platform-ecopa",
};

const PAGES_SHOWING_DEFAULT_DIVISION_WITHOUT_SEARCH = new Set([
  "/_app/division/",
  "/_app/division/kpis",
  "/_app/division/members",
]);

let defaultDivisionOfUser: string | undefined;

export function setDefaultDivisionOfUser(divisionId: string | null | undefined) {
  defaultDivisionOfUser = divisionId ?? undefined;
}

export function divisionOfSiblingPage(
  routeId: string,
  params: Record<string, string>,
  search: TabSearch,
): string | undefined {
  if (!DIVISION_SIBLING_PAGES.has(routeId)) return undefined;
  return (
    params.divisionId ??
    recordSearch(routeId, search) ??
    (PAGES_SHOWING_DEFAULT_DIVISION_WITHOUT_SEARCH.has(routeId) ? defaultDivisionOfUser : undefined)
  );
}

export function tabIdentity(
  routeId: string,
  params: Record<string, string>,
  search: TabSearch,
): string {
  if (DIVISION_SIBLING_PAGES.has(routeId)) {
    return `division:${divisionOfSiblingPage(routeId, params, search) ?? "own"}`;
  }
  const section = SECTION_SIBLING_PAGES[routeId];
  if (section) return section;
  const named = Object.keys(params)
    .sort()
    .map((name) => `${name}=${params[name]}`);
  return [routeId, ...named, recordSearch(routeId, search) ?? ""].join("|");
}

export function sameTarget(
  tab: Pick<Tab, "routeId" | "params" | "search">,
  routeId: string,
  params: Record<string, string>,
  search: TabSearch,
): boolean {
  if (isNewFormRoute(routeId) || isNewFormRoute(tab.routeId)) return false;
  return tabIdentity(tab.routeId, tab.params, tab.search) === tabIdentity(routeId, params, search);
}

export function sameNewForm(
  a: Pick<Tab, "routeId" | "params">,
  b: Pick<Tab, "routeId" | "params">,
): boolean {
  if (!isNewFormRoute(a.routeId) || a.routeId !== b.routeId) return false;
  const names = Object.keys(a.params);
  return (
    names.length === Object.keys(b.params).length &&
    names.every((name) => a.params[name] === b.params[name])
  );
}

export function withoutDuplicateTargets<T extends Pick<Tab, "routeId" | "params" | "search">>(
  tabs: readonly T[],
): T[] {
  return tabs.filter(
    (tab, index) =>
      isNewFormRoute(tab.routeId) ||
      tabs.findIndex((other) => sameTarget(other, tab.routeId, tab.params, tab.search)) === index,
  );
}

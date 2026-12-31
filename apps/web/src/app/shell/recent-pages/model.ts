import type { Me } from "@/api/generated/model/me";
import { viewRole } from "@/app/session";
import { areasFor } from "@/app/shell/shell-model";
import { canOpenWorkload } from "@/features/dashboard/workload-division";

export const RECENT_PAGES_SHOWN = 6;
export const RECENT_PAGES_STORED = RECENT_PAGES_SHOWN + 1;

export type RecordKind = "project" | "task" | "objective" | "kpi" | "review" | "division";

export interface RecordRef {
  kind: RecordKind;
  id: string;
}

export interface RecentPage {
  route: string;
  params: Record<string, string>;
  division?: string;
  at: number;
}

interface RecentRoute {
  params?: readonly string[];
  record?: { kind: RecordKind; param: string };
  group?: "division" | "org" | "platform-ecopa";
  opensFor?: (me: Me) => boolean;
}

const recordRoute = (kind: RecordKind, param: string): RecentRoute => ({
  params: [param],
  record: { kind, param },
});

const hasArea = (to: string) => (me: Me) =>
  areasFor(viewRole(me), me).some((area) => area.to === to);
const managesPlatform = (me: Me) => me.permissions.manage_platform;

export const OVERVIEW_ROUTE = "/_app/overview/";
const OVERDUE_ROUTE = "/_app/overview/overdue-tasks";
const divisionReportRoutes = new Set([OVERVIEW_ROUTE, OVERDUE_ROUTE]);

const recentRoutes = new Map<string, RecentRoute>(
  Object.entries({
    "/_app/tasks/": {
      opensFor: (me) => me.active_division_id !== null && hasArea("/tasks")(me),
    },
    "/_app/tasks/$taskId": recordRoute("task", "taskId"),
    "/_app/my-kpis": { opensFor: hasArea("/my-kpis") },
    "/_app/workload": { opensFor: canOpenWorkload },
    [OVERVIEW_ROUTE]: { opensFor: (me) => me.permissions.view_dashboard },
    [OVERDUE_ROUTE]: { opensFor: hasArea("/overview") },
    "/_app/division/": { group: "division" },
    "/_app/division/members": { group: "division" },
    "/_app/division/kpis": { group: "division" },
    "/_app/division/import": {},
    "/_app/objectives/$objectiveId/": recordRoute("objective", "objectiveId"),
    "/_app/objectives/$objectiveId/kpis/new": recordRoute("objective", "objectiveId"),
    "/_app/objectives/$objectiveId/kpis/$kpiId/edit": {
      params: ["objectiveId", "kpiId"],
      record: { kind: "kpi", param: "kpiId" },
    },
    "/_app/kpis/$kpiId": recordRoute("kpi", "kpiId"),
    "/_app/projects/": {},
    "/_app/projects/new": { opensFor: (me) => me.permissions.create_projects },
    "/_app/projects/$projectId": recordRoute("project", "projectId"),
    "/_app/projects/$projectId_/edit": recordRoute("project", "projectId"),
    "/_app/reviews/": { opensFor: (me) => me.permissions.review_tasks },
    "/_app/reviews/$reviewId": recordRoute("review", "reviewId"),
    "/_app/knowledge/": {},
    "/_app/org/": {
      group: "org",
      opensFor: (me) => me.permissions.view_all_divisions || me.permissions.manage_organization,
    },
    "/_app/org/settings": {
      group: "org",
      opensFor: (me) => me.permissions.manage_tenant,
    },
    "/_app/org/divisions/$divisionId/": {
      ...recordRoute("division", "divisionId"),
      group: "division",
    },
    "/_app/users": { opensFor: (me) => me.permissions.manage_users },
    "/_app/audit": { opensFor: (me) => me.permissions.view_audit },
    "/_app/platform/ecopa/": { group: "platform-ecopa", opensFor: managesPlatform },
    "/_app/platform/ecopa/sync": { group: "platform-ecopa", opensFor: managesPlatform },
  } satisfies Record<string, RecentRoute>),
);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TASK_KEY = /^[A-Za-z0-9]{1,10}-[1-9][0-9]{0,15}$/;

const redirectRoutes = new Set(["/_app/reviews/$reviewId"]);

export const isRecentRedirectRoute = (route: string) => redirectRoutes.has(route);

export function canOpenRecentPage(page: Pick<RecentPage, "route">, me: Me): boolean {
  return recentRoutes.get(page.route)?.opensFor?.(me) ?? true;
}

export const isRecentFormRoute = (route: string) =>
  route.endsWith("/new") || route.endsWith("/edit");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function recentPageOf(
  route: unknown,
  params: unknown,
  division: unknown,
  at: unknown,
): RecentPage | null {
  const known = typeof route === "string" ? recentRoutes.get(route) : undefined;
  if (typeof route !== "string" || !known) return null;
  if (typeof at !== "number" || !Number.isFinite(at)) return null;
  const given = isRecord(params) ? params : {};
  const kept: Record<string, string> = {};
  for (const name of known.params ?? []) {
    const value = given[name];
    if (typeof value !== "string") return null;
    if (!UUID.test(value) && !(name === "taskId" && TASK_KEY.test(value))) return null;
    kept[name] = value;
  }
  const divisionId =
    divisionReportRoutes.has(route) && typeof division === "string" && UUID.test(division)
      ? division
      : null;
  return { route, params: kept, ...(divisionId ? { division: divisionId } : {}), at };
}

export interface VisitedPage {
  routeId?: string | undefined;
  params?: unknown;
  search?: unknown;
  autoSelected?: boolean | undefined;
}

const MY_KPIS_ROUTE = "/_app/my-kpis";
const KPI_ROUTE = "/_app/kpis/$kpiId";

export function recentPageOfVisit(
  { routeId, params, search, autoSelected }: VisitedPage,
  at: number,
): RecentPage | null {
  const { division, kpi } = isRecord(search) ? search : {};
  if (routeId === MY_KPIS_ROUTE && kpi !== undefined && !autoSelected) {
    const chosen = recentPageOf(KPI_ROUTE, { kpiId: kpi }, undefined, at);
    if (chosen) return chosen;
  }
  return recentPageOf(routeId, params, division, at);
}

export function recentPageIdentity(
  page: Pick<RecentPage, "route" | "params" | "division">,
  activeDivisionId: string | null,
): string {
  const group = recentRoutes.get(page.route)?.group;
  if (group === "division") {
    return `division:${page.params["divisionId"] ?? activeDivisionId ?? ""}`.toLowerCase();
  }
  if (group) return group;
  const ids = Object.keys(page.params)
    .sort()
    .map((name) => page.params[name]);
  return [page.route, ...ids, page.division ?? ""].join("|").toLowerCase();
}

export function recordOfRecentPage(
  page: RecentPage,
  activeDivisionId: string | null,
): RecordRef | null {
  const known = recentRoutes.get(page.route);
  const id = known?.record ? page.params[known.record.param] : undefined;
  if (known?.record && id) return { kind: known.record.kind, id };
  const divisionId = known?.group === "division" ? activeDivisionId : page.division;
  return divisionId ? { kind: "division", id: divisionId } : null;
}

export function parseRecentPages(raw: string | null): RecentPage[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value
    .filter(isRecord)
    .flatMap((item) => {
      const page = recentPageOf(item["route"], item["params"], item["division"], item["at"]);
      return page ? [page] : [];
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, RECENT_PAGES_STORED);
}

export function withRecentPage(
  pages: readonly RecentPage[],
  visited: RecentPage,
  activeDivisionId: string | null,
): RecentPage[] {
  return [
    visited,
    ...withoutRecentPage(pages, recentPageIdentity(visited, activeDivisionId), activeDivisionId),
  ].slice(0, RECENT_PAGES_STORED);
}

export function withoutRecentPage(
  pages: readonly RecentPage[],
  identity: string,
  activeDivisionId: string | null,
): RecentPage[] {
  return pages.filter((page) => recentPageIdentity(page, activeDivisionId) !== identity);
}

export function shownRecentPages(
  pages: readonly RecentPage[],
  currentIdentity: string | null,
  activeDivisionId: string | null,
  canOpen: (page: RecentPage) => boolean,
): RecentPage[] {
  return pages
    .filter(
      (page) => canOpen(page) && recentPageIdentity(page, activeDivisionId) !== currentIdentity,
    )
    .slice(0, RECENT_PAGES_SHOWN);
}

export interface RecentPageName {
  route: string;
  routeTitle: string;
  label: string;
  isRecordName: boolean;
}

export function distinctRecentLabels(names: readonly RecentPageName[]): string[] {
  const routesByLabel = new Map<string, Set<string>>();
  for (const { route, label } of names) {
    routesByLabel.set(label, (routesByLabel.get(label) ?? new Set<string>()).add(route));
  }
  const seen = new Map<string, number>();
  return names.map(({ label, routeTitle, isRecordName }) => {
    if (!isRecordName) return label;
    const sharedAcrossTypes = (routesByLabel.get(label)?.size ?? 0) > 1;
    const typed = sharedAcrossTypes && routeTitle ? `${routeTitle} · ${label}` : label;
    const count = (seen.get(typed) ?? 0) + 1;
    seen.set(typed, count);
    return count > 1 ? `${typed} ${count}` : typed;
  });
}

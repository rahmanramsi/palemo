import type { SearchMiddleware } from "@tanstack/react-router";

import { optionalEnum } from "@/shared/lib/search";

export const areaOfOrigin = {
  tasks: "/tasks",
  "my-kpis": "/my-kpis",
  division: "/division",
  reviews: "/reviews",
  workload: "/workload",
  overview: "/overview",
  "overdue-tasks": "/overview",
  projects: "/projects",
  "project-durations": "/project-durations",
  org: "/org",
  users: "/users",
  audit: "/audit",
  knowledge: "/knowledge",
} as const;

export type NavigationOrigin = keyof typeof areaOfOrigin;

export const navigationOrigins = Object.keys(areaOfOrigin) as [
  NavigationOrigin,
  ...NavigationOrigin[],
];

export const originSearchParam = optionalEnum(navigationOrigins);

const overdueTasksListPath = "/overview/overdue-tasks";

export const listPathOfOrigin = (origin: NavigationOrigin): string =>
  origin === "overdue-tasks" ? overdueTasksListPath : areaOfOrigin[origin];

const routesOpenedFromAnOrigin = new Set([
  "/_app/tasks/$taskId",
  "/_app/kpis/$kpiId",
  "/_app/objectives/$objectiveId/",
  "/_app/projects/$projectId",
  "/_editor/knowledge/$id/",
  "/_app/reviews/$reviewId",
  "/_app/org/divisions/$divisionId/",
]);

const listsLinkedWithAnOrigin = new Set([
  "/_app/division/",
  "/_app/division/kpis",
  "/_app/division/members",
  "/_app/projects/",
  "/_app/knowledge/",
]);

export function originOfRoute(routeId: string | undefined, search: unknown) {
  if (!routeId || !(routesOpenedFromAnOrigin.has(routeId) || listsLinkedWithAnOrigin.has(routeId)))
    return null;
  const from = (search as { from?: unknown } | undefined)?.from;
  return navigationOrigins.find((origin) => origin === from) ?? null;
}

const within = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

const originWithArea = (matches: (area: string) => boolean) =>
  navigationOrigins.find((origin) => origin !== "overdue-tasks" && matches(areaOfOrigin[origin]));

export const originOfArea = (href: string | null | undefined) =>
  href ? originWithArea((area) => area === href) : undefined;

let readCurrentPage: () => {
  pathname: string;
  routeId?: string | undefined;
  search: unknown;
} = () => ({ pathname: "", search: {} });
let displayedAreaHref: string | null = null;

export function readCurrentPageWith(read: typeof readCurrentPage) {
  readCurrentPage = read;
}

export function setDisplayedAreaHref(href: string | null) {
  displayedAreaHref = href;
}

function originOfCurrentPage(): NavigationOrigin | undefined {
  const { pathname, routeId, search } = readCurrentPage();
  if (routeId && routesOpenedFromAnOrigin.has(routeId)) {
    return originOfRoute(routeId, search) ?? originOfArea(displayedAreaHref);
  }
  const listOrigin = originOfRoute(routeId, search);
  if (listOrigin) return listOrigin;
  if (within(pathname, overdueTasksListPath)) return "overdue-tasks";
  return originWithArea((area) => within(pathname, area));
}

let originInferencePaused = false;

export function withoutInferredOrigin<T>(build: () => T): T {
  originInferencePaused = true;
  try {
    return build();
  } finally {
    originInferencePaused = false;
  }
}

export function keepNavigationOrigin<
  TSearch extends { from?: NavigationOrigin | undefined },
>(): SearchMiddleware<TSearch> {
  return ({ search, next }) => {
    const result = next(search);
    if (result.from !== undefined || originInferencePaused) return result;
    const origin = originOfCurrentPage();
    return origin ? { ...result, from: origin } : result;
  };
}

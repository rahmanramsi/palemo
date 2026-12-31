import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { LinkProps } from "@tanstack/react-router";
import {
  BookOpenIcon,
  Building2Icon,
  ChartColumnIcon,
  ClipboardCheckIcon,
  FolderIcon,
  GoalIcon,
  LayoutDashboardIcon,
  ListTodoIcon,
  PlugZapIcon,
  ScrollTextIcon,
  SettingsIcon,
  SquareCheckIcon,
  TargetIcon,
  UserCogIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

import type { DivisionRole } from "@/api/generated/model/divisionRole";
import type { Me } from "@/api/generated/model/me";
import type { MePermissions } from "@/api/generated/model/mePermissions";
import type { TenantRole } from "@/api/generated/model/tenantRole";
import { activeDivisionRole, type Role } from "@/app/session";

export interface ShellViewer {
  tenantRole: TenantRole | null;
  activeDivisionId: string | null;
  activeDivisionRole: DivisionRole | null;
  platformAdmin: boolean;
  permissions: MePermissions | null;
}

export function shellViewerOf(
  me: Pick<
    Me,
    "tenant_role" | "memberships" | "active_division_id" | "platform_admin" | "permissions"
  >,
): ShellViewer {
  const activeDivisionId = me.active_division_id;
  return {
    tenantRole: me.tenant_role,
    activeDivisionId,
    activeDivisionRole: activeDivisionId
      ? (me.memberships.find((m) => m.division_id === activeDivisionId)?.role ?? null)
      : null,
    platformAdmin: me.platform_admin,
    permissions: me.permissions,
  };
}

export type ShellPersona =
  "staff" | "supervisor" | "manager" | "admin-member" | "admin" | "no-division";

export function personaOf(viewer: ShellViewer): ShellPersona {
  if (viewer.tenantRole === "admin") {
    return viewer.activeDivisionId && viewer.activeDivisionRole ? "admin-member" : "admin";
  }
  if (viewer.tenantRole === "manager") return "manager";
  if (!viewer.activeDivisionId) return "no-division";
  if (viewer.activeDivisionRole === "supervisor") return "supervisor";
  if (viewer.activeDivisionRole === "staff") return "staff";
  return "no-division";
}

export function hasWork(viewer: ShellViewer): boolean {
  return (
    viewer.activeDivisionId !== null &&
    (viewer.tenantRole === "manager" || viewer.activeDivisionRole !== null)
  );
}

export function hasOrgSpace(viewer: ShellViewer): boolean {
  return viewer.tenantRole === "admin" || viewer.tenantRole === "manager";
}

export type ShellItemId =
  | "tasks"
  | "reviews"
  | "projects"
  | "goals"
  | "overview"
  | "workload"
  | "members"
  | "knowledge"
  | "users"
  | "admin-divisions"
  | "audit"
  | "org-settings"
  | "platform-ecopa";

export interface ShellItem {
  id: ShellItemId;
  to: NonNullable<LinkProps["to"]>;
  label: MessageDescriptor;
  icon: LucideIcon;
  permission?: keyof MePermissions;
}

const item = {
  tasks: { id: "tasks", to: "/tasks", label: msg`Tasks`, icon: ListTodoIcon },
  reviews: {
    id: "reviews",
    to: "/reviews",
    label: msg`Review queue`,
    icon: ClipboardCheckIcon,
    permission: "review_tasks",
  },
  projects: { id: "projects", to: "/projects", label: msg`Projects`, icon: FolderIcon },
  goals: { id: "goals", to: "/goals", label: msg`Goals`, icon: GoalIcon },
  overview: {
    id: "overview",
    to: "/overview",
    label: msg`Performance`,
    icon: LayoutDashboardIcon,
    permission: "view_dashboard",
  },
  workload: {
    id: "workload",
    to: "/workload",
    label: msg`Workload`,
    icon: ChartColumnIcon,
    permission: "view_dashboard",
  },
  divisionWorkload: {
    id: "workload",
    to: "/workload",
    label: msg`Workload`,
    icon: ChartColumnIcon,
  },
  members: { id: "members", to: "/division/members", label: msg`Members`, icon: UsersIcon },
  knowledge: { id: "knowledge", to: "/knowledge", label: msg`Knowledge`, icon: BookOpenIcon },
  users: {
    id: "users",
    to: "/admin/users",
    label: msg`Users`,
    icon: UserCogIcon,
    permission: "manage_users",
  },
  adminDivisions: {
    id: "admin-divisions",
    to: "/admin/divisions",
    label: msg`Divisions`,
    icon: Building2Icon,
    permission: "manage_organization",
  },
  audit: {
    id: "audit",
    to: "/admin/audit",
    label: msg`Audit log`,
    icon: ScrollTextIcon,
    permission: "view_audit",
  },
  orgSettings: {
    id: "org-settings",
    to: "/admin/settings",
    label: msg`Settings`,
    icon: SettingsIcon,
    permission: "manage_tenant",
  },
  platform: {
    id: "platform-ecopa",
    to: "/admin/ecopa",
    label: msg`Ecopa`,
    icon: PlugZapIcon,
    permission: "manage_platform",
  },
} satisfies Record<string, ShellItem>;

export const appSpaceIds = ["work", "strategy", "knowledge"] as const;
export type AppSpace = (typeof appSpaceIds)[number];
export type ShellSpace = AppSpace | "console";

export interface SpaceInfo {
  label: MessageDescriptor;
  icon: LucideIcon;
}

export const spaceInfo: Record<AppSpace, SpaceInfo> = {
  work: { label: msg`Work`, icon: SquareCheckIcon },
  strategy: { label: msg`Strategy`, icon: TargetIcon },
  knowledge: { label: msg`Knowledge`, icon: BookOpenIcon },
};

export const roleLabels: Record<Role, MessageDescriptor> = {
  admin: msg`Admin`,
  manager: msg`Manager`,
  supervisor: msg`Supervisor`,
  staff: msg`Staff`,
};

export function homeFor(role: Role | null) {
  switch (role) {
    case "staff":
    case "supervisor":
      return { to: "/tasks" } as const;
    case "manager":
      return { to: "/overview" } as const;
    default:
      return { to: "/" } as const;
  }
}

export function appHomeOf(viewer: ShellViewer) {
  return viewer.tenantRole === "admin"
    ? ({ to: "/overview" } as const)
    : homeFor(viewer.tenantRole ?? viewer.activeDivisionRole);
}

export function homeOf(viewer: ShellViewer) {
  return personaOf(viewer) === "admin" ? ({ to: "/admin/users" } as const) : appHomeOf(viewer);
}

export type Area = Pick<ShellItem, "to" | "label" | "permission">;

const goalsArea: Area = { to: "/division", label: msg`Goals` };
const myKpisArea: Area = { to: "/my-kpis", label: msg`My KPIs` };
const divisionListArea: Area = { to: "/divisions", label: msg`Divisions` };
const consoleAreas: readonly Area[] = [
  item.users,
  item.adminDivisions,
  item.audit,
  item.orgSettings,
];

const areasByRole: Record<Role, readonly Area[]> = {
  staff: [
    item.tasks,
    myKpisArea,
    item.projects,
    item.knowledge,
    goalsArea,
    item.members,
    item.reviews,
  ],
  supervisor: [
    item.tasks,
    item.reviews,
    myKpisArea,
    goalsArea,
    item.members,
    item.projects,
    item.overview,
    item.divisionWorkload,
    item.knowledge,
  ],
  manager: [
    item.overview,
    item.reviews,
    item.projects,
    item.tasks,
    myKpisArea,
    goalsArea,
    divisionListArea,
    item.members,
    item.workload,
    item.knowledge,
  ],
  admin: [
    ...consoleAreas,
    item.reviews,
    item.projects,
    item.overview,
    goalsArea,
    divisionListArea,
    item.members,
    item.workload,
    item.knowledge,
  ],
};

export function areasFor(role: Role | null, me: Me | null): Area[] {
  if (!role) return [];
  const memberWork: readonly Area[] =
    role === "admin" && activeDivisionRole(me) !== null ? [item.tasks, myKpisArea] : [];
  const permissions = me?.permissions;
  const areas: Area[] = [...areasByRole[role], ...memberWork, item.platform];
  return areas.filter(
    ({ permission }) =>
      !permission || (permissions ? permissions[permission] : permission !== "manage_platform"),
  );
}

function itemsBySpace(viewer: ShellViewer, space: ShellSpace): readonly ShellItem[] {
  const org = hasOrgSpace(viewer);
  switch (space) {
    case "work":
      if (hasWork(viewer)) return [item.tasks, item.reviews];
      return org && viewer.activeDivisionId ? [item.reviews, item.projects] : [item.reviews];
    case "strategy":
      if (org) return [item.goals, item.overview, item.workload, item.members];
      if (!hasWork(viewer)) return [];
      return viewer.activeDivisionRole === "supervisor"
        ? [item.goals, item.overview, item.divisionWorkload, item.members]
        : [item.goals, item.members];
    case "knowledge":
      return [item.knowledge];
    case "console":
      return viewer.tenantRole === "admin"
        ? [item.users, item.adminDivisions, item.audit, item.orgSettings, item.platform]
        : viewer.platformAdmin
          ? [item.platform]
          : [];
  }
}

export function itemsIn(viewer: ShellViewer, space: ShellSpace): ShellItem[] {
  const { permissions } = viewer;
  return itemsBySpace(viewer, space).filter(
    ({ permission }) => !permission || (permissions !== null && permissions[permission]),
  );
}

export function hasSpace(viewer: ShellViewer, space: ShellSpace): boolean {
  return itemsIn(viewer, space).length > 0;
}

export function appSpacesOf(viewer: ShellViewer): AppSpace[] {
  return appSpaceIds.filter((space) => hasSpace(viewer, space));
}

export function hasMenuItem(viewer: ShellViewer, id: ShellItemId): boolean {
  return [...appSpaceIds, "console" as const].some((space) =>
    itemsIn(viewer, space).some((entry) => entry.id === id),
  );
}

export function spaceHomeOf(viewer: ShellViewer, space: ShellSpace): ShellItem | null {
  const items = itemsIn(viewer, space);
  const home = space === "console" ? homeOf(viewer).to : appHomeOf(viewer).to;
  return items.find((entry) => entry.to === home) ?? items[0] ?? null;
}

const pathsBySpace: Record<ShellSpace, readonly string[]> = {
  work: ["/tasks", "/projects", "/reviews"],
  strategy: [
    "/goals",
    "/my-kpis",
    "/division",
    "/divisions",
    "/objectives",
    "/kpis",
    "/scores",
    "/overview",
    "/workload",
  ],
  knowledge: ["/knowledge"],
  console: ["/admin"],
};

export function within(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function spaceOf(viewer: ShellViewer, pathname: string): ShellSpace | null {
  const space = [...appSpaceIds, "console" as const].find((id) =>
    pathsBySpace[id].some((path) => within(pathname, path)),
  );
  return space && hasSpace(viewer, space) ? space : null;
}

const strategyItemPaths: readonly [path: string, id: ShellItemId][] = [
  ["/overview", "overview"],
  ["/workload", "workload"],
  ["/division/members", "members"],
];

function itemOfPath(space: ShellSpace, pathname: string): ShellItemId | null {
  switch (space) {
    case "work":
      if (within(pathname, "/tasks")) return "tasks";
      if (within(pathname, "/projects")) return "projects";
      return within(pathname, "/reviews") ? "reviews" : null;
    case "strategy":
      return strategyItemPaths.find(([path]) => within(pathname, path))?.[1] ?? "goals";
    case "knowledge":
      return "knowledge";
    case "console":
      return Object.values(item).find((entry) => within(pathname, entry.to))?.id ?? null;
  }
}

export type WorkItemId = "tasks" | "projects";

export interface ActiveItems {
  space: ShellSpace | null;
  item: ShellItemId | null;
  work: WorkItemId | null;
}

export function workActiveOf(pathname: string): WorkItemId | null {
  if (within(pathname, "/projects")) return "projects";
  return pathname === "/tasks" ? "tasks" : null;
}

const pagesThatFollowTheirOrigin = ["/kpis/", "/scores/"] as const;

const reviewQueuePath = "/reviews";

const listsThatFollowTheirLinkOrigin: ReadonlySet<string> = new Set([
  "/division",
  "/division/map",
  "/division/members",
]);

export function shellPathOf(
  pathname: string,
  originArea: string | null | undefined,
  linkOriginArea?: string | null,
): string {
  if (linkOriginArea && listsThatFollowTheirLinkOrigin.has(pathname)) return linkOriginArea;
  if (linkOriginArea === reviewQueuePath && pathname.startsWith("/tasks/")) return linkOriginArea;
  return originArea && pagesThatFollowTheirOrigin.some((prefix) => pathname.startsWith(prefix))
    ? originArea
    : pathname;
}

export function activeItemsOf(
  viewer: ShellViewer,
  pathname: string,
  originArea?: string | null,
  linkOriginArea?: string | null,
): ActiveItems {
  const space = spaceOf(viewer, pathname);
  if (!space) return { space: null, item: null, work: null };
  const followed = shellPathOf(pathname, originArea, linkOriginArea);
  const id = itemOfPath(space, spaceOf(viewer, followed) === space ? followed : pathname);
  return {
    space,
    item: id && itemsIn(viewer, space).some((entry) => entry.id === id) ? id : null,
    work: space === "work" && hasWork(viewer) ? workActiveOf(pathname) : null,
  };
}

export const goalsTabs = ["map", "division", "mine"] as const;
export type GoalsTab = (typeof goalsTabs)[number];

export const goalsTabPaths = {
  map: "/division/map",
  division: "/division",
  mine: "/my-kpis",
} as const satisfies Record<GoalsTab, string>;

export function goalsTabOf(pathname: string): GoalsTab | null {
  const path = pathname.replace(/\/+$/, "");
  return goalsTabs.find((tab) => goalsTabPaths[tab] === path) ?? null;
}

export function chosenGoalsTab(
  viewer: ShellViewer,
  remembered: GoalsTab | null,
  actualsToFill: number,
): GoalsTab {
  const mine = hasWork(viewer);
  if (remembered && (remembered !== "mine" || mine)) return remembered;
  return mine && actualsToFill > 0 ? "mine" : "division";
}

export type RailCurrent = "page" | "true";

export function hasInbox(viewer: ShellViewer): boolean {
  return viewer.activeDivisionId !== null;
}

export interface BadgeCounts {
  pendingReviews: number;
  inboxUnread: number;
  actualsToFill: number;
}

export function badgeCountOf(id: ShellItemId, counts: BadgeCounts): number {
  if (id === "reviews") return counts.pendingReviews;
  if (id === "goals") return counts.actualsToFill;
  return 0;
}

export function spaceWaits(viewer: ShellViewer, space: AppSpace, counts: BadgeCounts): boolean {
  return itemsIn(viewer, space).some((entry) => badgeCountOf(entry.id, counts) > 0);
}

export function anythingWaiting(counts: BadgeCounts): boolean {
  return counts.pendingReviews > 0 || counts.inboxUnread > 0 || counts.actualsToFill > 0;
}

type DivisionChange = Pick<ShellViewer, "activeDivisionId" | "activeDivisionRole">;

const hasProjects = (viewer: ShellViewer) => hasWork(viewer) || hasMenuItem(viewer, "projects");

export function menuItemStaysAfterSwitch(
  viewer: ShellViewer,
  active: ShellItemId | null,
  next: DivisionChange,
): boolean {
  if (active === null || !hasMenuItem(viewer, active)) return true;
  const switched = { ...viewer, ...next };
  return active === "projects" ? hasProjects(switched) : hasMenuItem(switched, active);
}

const recordLists = [
  { records: /^\/tasks\/[^/]/, list: "/tasks", shown: (v) => hasMenuItem(v, "tasks") },
  { records: /^\/projects\/(?!new\/?$)[^/]/, list: "/projects", shown: hasProjects },
  {
    records: /^\/(?:objectives|kpis)\/[^/]/,
    list: "/division",
    shown: (v) => hasMenuItem(v, "goals"),
  },
] as const satisfies readonly {
  records: RegExp;
  list: string;
  shown: (viewer: ShellViewer) => boolean;
}[];

export function listAfterSwitch(viewer: ShellViewer, pathname: string, next: DivisionChange) {
  const found = recordLists.find(({ records }) => records.test(pathname));
  return found?.shown({ ...viewer, ...next }) ? found.list : null;
}

const TASK_VIEW_ROWS = 3;

export function bootHintOf(viewer: ShellViewer): string {
  const rows = (space: ShellSpace) => itemsIn(viewer, space).length;
  return [
    rows("work") + (hasWork(viewer) ? TASK_VIEW_ROWS : 0),
    rows("strategy"),
    rows("console"),
  ].join(":");
}

const MAX_EXACT_BADGE = 99;

export function badgeText(count: number): string | null {
  if (count < 1) return null;
  return count > MAX_EXACT_BADGE ? `${MAX_EXACT_BADGE}+` : String(count);
}

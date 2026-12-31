import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { LinkProps } from "@tanstack/react-router";
import {
  BookOpenIcon,
  Building2Icon,
  ChartColumnIcon,
  ClipboardCheckIcon,
  GaugeIcon,
  LayoutDashboardIcon,
  ListTodoIcon,
  NetworkIcon,
  PlugZapIcon,
  ScrollTextIcon,
  SettingsIcon,
  UserCogIcon,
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
  | "my-kpis"
  | "knowledge"
  | "division"
  | "reviews"
  | "overview"
  | "workload"
  | "org-space"
  | "platform-ecopa"
  | "org-divisions"
  | "org-settings"
  | "users"
  | "audit";

export interface ShellItem {
  id: ShellItemId;
  to: NonNullable<LinkProps["to"]>;
  label: MessageDescriptor;
  icon: LucideIcon;
  permission?: keyof MePermissions;
}

const item = {
  tasks: { id: "tasks", to: "/tasks", label: msg`Tasks`, icon: ListTodoIcon },
  myKpis: { id: "my-kpis", to: "/my-kpis", label: msg`My KPIs`, icon: GaugeIcon },
  knowledge: { id: "knowledge", to: "/knowledge", label: msg`Knowledge`, icon: BookOpenIcon },
  division: { id: "division", to: "/division", label: msg`My division`, icon: Building2Icon },
  reviews: {
    id: "reviews",
    to: "/reviews",
    label: msg`Review queue`,
    icon: ClipboardCheckIcon,
    permission: "review_tasks",
  },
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
  platform: {
    id: "platform-ecopa",
    to: "/platform/ecopa",
    label: msg`Ecopa integration`,
    icon: PlugZapIcon,
    permission: "manage_platform",
  },
  orgDivisions: {
    id: "org-divisions",
    to: "/org",
    label: msg`Divisions`,
    icon: Building2Icon,
    permission: "manage_organization",
  },
  managerDivisions: {
    id: "org-divisions",
    to: "/org",
    label: msg`Divisions`,
    icon: Building2Icon,
    permission: "view_all_divisions",
  },
  orgSettings: {
    id: "org-settings",
    to: "/org/settings",
    label: msg`Settings`,
    icon: SettingsIcon,
    permission: "manage_tenant",
  },
  users: {
    id: "users",
    to: "/users",
    label: msg`Users`,
    icon: UserCogIcon,
    permission: "manage_users",
  },
  audit: {
    id: "audit",
    to: "/audit",
    label: msg`Audit log`,
    icon: ScrollTextIcon,
    permission: "view_audit",
  },
} satisfies Record<string, ShellItem>;

const orgSpaceLabel = msg`Organization`;

function orgSpaceItem(home: ShellItem["to"]): ShellItem {
  return { id: "org-space", to: home, label: orgSpaceLabel, icon: NetworkIcon };
}

export function homeFor(role: Role | null) {
  switch (role) {
    case "staff":
    case "supervisor":
      return { to: "/tasks" } as const;
    case "manager":
      return { to: "/overview" } as const;
    case "admin":
      return { to: "/org" } as const;
    default:
      return { to: "/" } as const;
  }
}

export const roleLabels: Record<Role, MessageDescriptor> = {
  admin: msg`Admin`,
  manager: msg`Manager`,
  supervisor: msg`Supervisor`,
  staff: msg`Staff`,
};

export type Area = Pick<ShellItem, "to" | "label" | "permission">;

const projectsArea: Area = { to: "/projects", label: msg`Projects` };
const orgArea: Area = { to: "/org", label: orgSpaceLabel, permission: "manage_organization" };
const allDivisionsArea: Area = { to: "/division", label: msg`Divisions` };

const areasByRole: Record<Role, readonly Area[]> = {
  staff: [item.tasks, item.myKpis, projectsArea, item.knowledge, item.division, item.reviews],
  supervisor: [
    item.tasks,
    item.reviews,
    item.myKpis,
    item.division,
    projectsArea,
    item.overview,
    item.divisionWorkload,
    item.knowledge,
  ],
  manager: [
    item.overview,
    item.reviews,
    projectsArea,
    item.tasks,
    item.myKpis,
    allDivisionsArea,
    item.workload,
    item.knowledge,
  ],
  admin: [
    orgArea,
    item.users,
    item.reviews,
    item.audit,
    item.overview,
    item.workload,
    item.knowledge,
  ],
};

export function areasFor(role: Role | null, me: Me | null): Area[] {
  if (!role) return [];
  const memberWork: readonly Area[] =
    role === "admin" && activeDivisionRole(me) !== null ? [item.tasks, item.myKpis] : [];
  const permissions = me?.permissions;
  const areas: Area[] = [...areasByRole[role], ...memberWork, item.platform];
  return areas.filter(
    ({ permission }) =>
      !permission || (permissions ? permissions[permission] : permission !== "manage_platform"),
  );
}

export interface MenuGroups {
  main: ShellItem[];
  more: ShellItem[];
  installation: ShellItem[];
}

function menuGroupsByPersona(persona: ShellPersona): Omit<MenuGroups, "installation"> {
  switch (persona) {
    case "staff":
      return {
        main: [item.tasks, item.myKpis, item.knowledge],
        more: [item.division, item.reviews],
      };
    case "supervisor":
      return {
        main: [item.tasks, item.reviews, item.myKpis, item.division],
        more: [item.overview, item.divisionWorkload, item.knowledge],
      };
    case "manager":
      return {
        main: [orgSpaceItem("/overview"), item.reviews, item.tasks, item.myKpis],
        more: [item.knowledge],
      };
    case "admin-member":
      return {
        main: [orgSpaceItem("/org"), item.reviews, item.tasks, item.myKpis],
        more: [item.knowledge],
      };
    case "admin":
      return { main: [orgSpaceItem("/org"), item.reviews], more: [item.knowledge] };
    case "no-division":
      return { main: [item.knowledge], more: [] };
  }
}

function displayed(permissions: MePermissions | null) {
  return (entry: ShellItem) =>
    !entry.permission || (permissions !== null && permissions[entry.permission]);
}

const workItemIds: ReadonlySet<ShellItemId> = new Set(["tasks", "my-kpis"]);

function availableIn(viewer: ShellViewer) {
  const work = hasWork(viewer);
  return (entry: ShellItem) => work || !workItemIds.has(entry.id);
}

export function menuGroupsOf(viewer: ShellViewer): MenuGroups {
  const persona = personaOf(viewer);
  const groups = menuGroupsByPersona(persona);
  const permitted = displayed(viewer.permissions);
  const available = availableIn(viewer);
  const keep = (entry: ShellItem) => permitted(entry) && available(entry);
  const installation = viewer.platformAdmin && viewer.tenantRole !== "admin" ? [item.platform] : [];
  return {
    main: groups.main.filter(keep),
    more: groups.more.filter(keep),
    installation: installation.filter(keep),
  };
}

export interface OrgMenuGroup {
  key: "admin" | "dashboards" | "installation";
  label?: MessageDescriptor;
  items: ShellItem[];
}

export function orgMenuOf(viewer: ShellViewer): OrgMenuGroup[] {
  const keep = displayed(viewer.permissions);
  const groups: OrgMenuGroup[] =
    viewer.tenantRole === "admin"
      ? [
          {
            key: "admin",
            items: [item.orgDivisions, item.orgSettings, item.users, item.audit],
          },
          { key: "dashboards", items: [item.overview, item.workload] },
          ...(viewer.platformAdmin
            ? [{ key: "installation" as const, label: msg`Installation`, items: [item.platform] }]
            : []),
        ]
      : viewer.tenantRole === "manager"
        ? [
            { key: "admin", items: [item.managerDivisions] },
            { key: "dashboards", items: [item.overview, item.workload] },
          ]
        : [];
  return groups
    .map((group) => ({ ...group, items: group.items.filter(keep) }))
    .filter((group) => group.items.length > 0);
}

export type ShellSpace = "work" | "org" | "other";

const workPaths = ["/tasks", "/projects"] as const;
const orgPaths = ["/org", "/users", "/audit", "/overview", "/workload"] as const;
const adminOrgPaths = ["/platform"] as const;
const divisionAreaPaths = ["/division", "/objectives", "/kpis"] as const;

function within(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function isWorkPath(pathname: string): boolean {
  return workPaths.some((path) => within(pathname, path));
}

export function isDivisionAreaPath(pathname: string): boolean {
  return divisionAreaPaths.some((path) => within(pathname, path));
}

export function isOrgPath(viewer: ShellViewer, pathname: string): boolean {
  if (!hasOrgSpace(viewer)) return false;
  if (orgPaths.some((path) => within(pathname, path))) return true;
  if (viewer.tenantRole === "admin" && adminOrgPaths.some((path) => within(pathname, path))) {
    return true;
  }
  return isDivisionAreaPath(pathname);
}

export function spaceOf(viewer: ShellViewer, pathname: string): ShellSpace {
  if (isOrgPath(viewer, pathname)) return "org";
  if (hasWork(viewer) && isWorkPath(pathname)) return "work";
  return "other";
}

const menuAliases: readonly [prefix: string, id: ShellItemId][] = [
  ["/objectives/", "division"],
  ["/kpis/", "division"],
];

function longestMatch(items: readonly ShellItem[], pathname: string): ShellItem | undefined {
  return items
    .filter((entry) => within(pathname, entry.to))
    .sort((left, right) => right.to.length - left.to.length)[0];
}

export type WorkItemId = "tasks" | "projects";

export interface ActiveItems {
  item: ShellItemId | null;
  org: ShellItemId | null;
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
  "/division/kpis",
  "/division/members",
  "/projects",
  "/knowledge",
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
  realPathname: string,
  originArea?: string | null,
  linkOriginArea?: string | null,
): ActiveItems {
  const pathname = shellPathOf(realPathname, originArea, linkOriginArea);
  const space = spaceOf(viewer, pathname);
  const groups = menuGroupsOf(viewer);
  const menu = [...groups.main, ...groups.more, ...groups.installation];
  const inMenu = (id: ShellItemId) => menu.some((entry) => entry.id === id);
  if (space === "work") {
    return {
      item: within(pathname, "/tasks") && inMenu("tasks") ? "tasks" : null,
      org: null,
      work: workActiveOf(realPathname),
    };
  }
  if (space === "org") {
    const orgItems = orgMenuOf(viewer).flatMap((group) => group.items);
    const divisions = orgItems.some((entry) => entry.id === "org-divisions");
    const org =
      longestMatch(orgItems, pathname)?.id ??
      (divisions && isDivisionAreaPath(pathname) ? "org-divisions" : null);
    return { item: inMenu("org-space") ? "org-space" : null, org, work: null };
  }
  const direct = longestMatch(
    menu.filter((entry) => entry.id !== "org-space"),
    pathname,
  )?.id;
  const alias = menuAliases.find(([prefix]) => pathname.startsWith(prefix))?.[1];
  return {
    item: direct ?? (alias && inMenu(alias) ? alias : null),
    org: null,
    work: null,
  };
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
  if (id === "my-kpis") return counts.actualsToFill;
  return 0;
}

export function anythingWaiting(counts: BadgeCounts): boolean {
  return counts.pendingReviews > 0 || counts.inboxUnread > 0 || counts.actualsToFill > 0;
}

export function menuItemStaysAfterSwitch(
  viewer: ShellViewer,
  active: ShellItemId | null,
  next: Pick<ShellViewer, "activeDivisionId" | "activeDivisionRole">,
): boolean {
  if (active === null || !hasMenuItem(viewer, active)) return true;
  return hasMenuItem({ ...viewer, ...next }, active);
}

export function hasMenuItem(viewer: ShellViewer, id: ShellItemId): boolean {
  const { main, more, installation } = menuGroupsOf(viewer);
  return [...main, ...more, ...installation].some((entry) => entry.id === id);
}

const TASK_VIEW_ROWS = 3;

export function bootHintOf(viewer: ShellViewer): string {
  const { main, more, installation } = menuGroupsOf(viewer);
  const orgRows = orgMenuOf(viewer).reduce((sum, group) => sum + group.items.length, 0);
  const rows = main.length + more.length + installation.length;
  return [rows, orgRows, hasWork(viewer) ? TASK_VIEW_ROWS : 0].join(":");
}

const MAX_EXACT_BADGE = 99;

export function badgeText(count: number): string | null {
  if (count < 1) return null;
  return count > MAX_EXACT_BADGE ? `${MAX_EXACT_BADGE}+` : String(count);
}

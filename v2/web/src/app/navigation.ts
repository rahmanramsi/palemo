// Navigation per role (PLAN §4, UX-GUIDELINES §5). Display only: hiding an entry is not
// authorization — every endpoint checks permissions on the server.
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { LinkProps, NavigateOptions } from "@tanstack/react-router";
import {
  BookOpenIcon,
  Building2Icon,
  ChartColumnIcon,
  ClipboardCheckIcon,
  FolderKanbanIcon,
  HourglassIcon,
  LayoutDashboardIcon,
  ListTodoIcon,
  NetworkIcon,
  PlugZapIcon,
  ScrollTextIcon,
  TargetIcon,
  UserCogIcon,
  type LucideIcon,
} from "lucide-react";

import type { MePermissions } from "@/api/generated/model/mePermissions";
import type { Role } from "@/api/generated/model/role";

export interface NavItem {
  id: string;
  to: NonNullable<LinkProps["to"]>;
  label: MessageDescriptor;
  icon: LucideIcon;
  /** Active only on this exact path (when a child path has its own entry). */
  exact?: boolean;
  /** Hidden when `/me.permissions[permission]` is false (display only; the API decides). */
  permission?: keyof MePermissions;
}

const items = {
  myWork: {
    id: "my-work",
    to: "/my-work",
    label: msg`My work`,
    icon: ListTodoIcon,
  },
  // "My division" and its "Members" sibling page (/division/members) are one area.
  division: { id: "division", to: "/division", label: msg`My division`, icon: Building2Icon },
  // Managers see every division: the same screens, named for what the list shows (W-15).
  divisions: { id: "division", to: "/division", label: msg`Divisions`, icon: TargetIcon },
  reviews: {
    id: "reviews",
    to: "/reviews",
    label: msg`Review queue`,
    icon: ClipboardCheckIcon,
    permission: "review_tasks",
  },
  workload: {
    id: "workload",
    to: "/workload",
    label: msg`Workload`,
    icon: ChartColumnIcon,
    permission: "view_dashboard",
  },
  overview: {
    id: "overview",
    to: "/overview",
    label: msg`Overview`,
    icon: LayoutDashboardIcon,
    permission: "view_dashboard",
  },
  projects: { id: "projects", to: "/projects", label: msg`Projects`, icon: FolderKanbanIcon },
  durations: {
    id: "project-durations",
    to: "/project-durations",
    label: msg`Project durations`,
    icon: HourglassIcon,
    permission: "view_dashboard",
  },
  org: {
    id: "org",
    to: "/org",
    label: msg`Organization`,
    icon: NetworkIcon,
    permission: "manage_organization",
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
  knowledge: { id: "knowledge", to: "/knowledge", label: msg`Knowledge`, icon: BookOpenIcon },
  // Platform admins can have any role: listed for every role, shown only with the flag.
  platform: {
    id: "platform-ecopa",
    to: "/platform/ecopa",
    label: msg`Ecopa integration`,
    icon: PlugZapIcon,
    permission: "manage_platform",
  },
} satisfies Record<string, NavItem>;

export interface RoleNavigation {
  /** First screen after sign-in (UX §5.1). */
  home: NavItem["to"];
  /** Bottom bar on phones (the "More" entry is added after these) and top of the sidebar. */
  primary: NavItem[];
  /** In the "More" sheet on phones; below the primary items in the sidebar. */
  secondary: NavItem[];
  /** Installation settings (not tenant data): own group at the end of the sidebar and "More". */
  installation: NavItem[];
}

// UX §5.2 bottom nav: staff 4, supervisor 5, manager 5, admin 5 (including "More"). PLAN §4 lists
// every screen and the roles that reach it; a route that a role can open by URL but has no entry
// here is intentional only when PLAN §4 says so.
const installation = [items.platform];
export const navigationByRole: Record<Role, RoleNavigation> = {
  staff: {
    home: "/my-work",
    primary: [items.myWork, items.projects, items.knowledge],
    // Read-only division objectives; Reviews only for designated reviewers (`review_tasks`).
    secondary: [items.division, items.reviews],
    installation,
  },
  supervisor: {
    home: "/division",
    primary: [items.division, items.reviews, items.myWork, items.projects],
    secondary: [items.overview, items.workload, items.knowledge],
    installation,
  },
  manager: {
    home: "/overview",
    primary: [items.overview, items.reviews, items.projects, items.myWork],
    secondary: [items.divisions, items.workload, items.durations, items.knowledge],
    installation,
  },
  admin: {
    home: "/org",
    // Reviews: tasks of managers go to admins (PLAN Q4), one tap away on phones (IA-14).
    primary: [items.org, items.users, items.reviews, items.audit],
    // Divisions are one area for admins: Organization › division, which links to the division's
    // objectives and members (Q5: admins may edit objectives). No My work or Projects area: admins
    // are not assigned work (PLAN §4); a project or task opens from its review or audit entry.
    secondary: [items.overview, items.workload, items.durations, items.knowledge],
    installation,
  },
};

/** Without a role (session unavailable) only the screens every member has are listed. */
export const fallbackNavigation: RoleNavigation = {
  home: "/knowledge",
  primary: [items.knowledge],
  secondary: [],
  installation: [],
};

/** Flags that are never assumed in the dev role preview (no `/me`): fail closed. */
const neverWithoutMe = new Set<keyof MePermissions>(["manage_platform"]);

/**
 * Navigation for the signed-in role. With `/me.permissions`, entries whose display flag is not
 * `true` are hidden (cosmetic only: the server enforces every permission).
 */
export function navigationFor(
  role: Role | null,
  permissions?: MePermissions | null,
): RoleNavigation {
  const nav = role ? navigationByRole[role] : fallbackNavigation;
  const allowed = (item: NavItem) =>
    !item.permission ||
    (permissions ? permissions[item.permission] === true : !neverWithoutMe.has(item.permission));
  return {
    ...nav,
    primary: nav.primary.filter(allowed),
    secondary: nav.secondary.filter(allowed),
    installation: nav.installation.filter(allowed),
  };
}

/** Where "/" and a finished sign-in without `redirect` go, per role (UX §5.1). */
export function homeFor(role: Role | null): NavigateOptions {
  switch (role) {
    case "staff":
      return { to: "/my-work", search: { due: "today" } };
    case "supervisor":
      return { to: "/division" };
    case "manager":
      return { to: "/overview" };
    case "admin":
      return { to: "/org" };
    default:
      return { to: fallbackNavigation.home };
  }
}

export const roleLabels: Record<Role, MessageDescriptor> = {
  admin: msg`Admin`,
  manager: msg`Manager`,
  supervisor: msg`Supervisor`,
  staff: msg`Staff`,
};

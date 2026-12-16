import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { LinkProps, NavigateOptions } from "@tanstack/react-router";
import {
  BookOpenIcon,
  Building2Icon,
  ChartColumnIcon,
  ClipboardCheckIcon,
  FolderKanbanIcon,
  GaugeIcon,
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
  exact?: boolean;
  permission?: keyof MePermissions;
}

const items = {
  tasks: { id: "tasks", to: "/tasks", label: msg`Tasks`, icon: ListTodoIcon },
  myKpis: { id: "my-kpis", to: "/my-kpis", label: msg`My KPIs`, icon: GaugeIcon },
  division: { id: "division", to: "/division", label: msg`My division`, icon: Building2Icon },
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
    label: msg`Performance`,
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
  platform: {
    id: "platform-ecopa",
    to: "/platform/ecopa",
    label: msg`Ecopa integration`,
    icon: PlugZapIcon,
    permission: "manage_platform",
  },
} satisfies Record<string, NavItem>;

export interface RoleNavigation {
  home: NavItem["to"];
  primary: NavItem[];
  secondary: NavItem[];
  installation: NavItem[];
  moreOnPhone?: readonly NavItem["id"][];
}

const installation = [items.platform];
export const navigationByRole: Record<Role, RoleNavigation> = {
  staff: {
    home: "/tasks",
    primary: [items.tasks, items.myKpis, items.projects, items.knowledge],
    secondary: [items.division, items.reviews],
    installation,
  },
  supervisor: {
    home: "/division",
    primary: [items.division, items.reviews, items.tasks, items.myKpis, items.projects],
    secondary: [items.overview, items.workload, items.knowledge],
    installation,
    moreOnPhone: [items.myKpis.id],
  },
  manager: {
    home: "/overview",
    primary: [items.overview, items.reviews, items.projects, items.tasks, items.myKpis],
    secondary: [items.divisions, items.workload, items.durations, items.knowledge],
    installation,
    moreOnPhone: [items.myKpis.id],
  },
  admin: {
    home: "/org",
    primary: [items.org, items.users, items.reviews, items.audit],
    secondary: [items.overview, items.workload, items.durations, items.knowledge],
    installation,
  },
};

export const fallbackNavigation: RoleNavigation = {
  home: "/knowledge",
  primary: [items.knowledge],
  secondary: [],
  installation: [],
};

const flagsFailClosedInPreviewWithoutMe = new Set<keyof MePermissions>(["manage_platform"]);

export function navigationFor(
  role: Role | null,
  permissions?: MePermissions | null,
): RoleNavigation {
  const nav = role ? navigationByRole[role] : fallbackNavigation;
  const displayedNotAuthorized = (item: NavItem) =>
    !item.permission ||
    (permissions
      ? permissions[item.permission] === true
      : !flagsFailClosedInPreviewWithoutMe.has(item.permission));
  return {
    ...nav,
    primary: nav.primary.filter(displayedNotAuthorized),
    secondary: nav.secondary.filter(displayedNotAuthorized),
    installation: nav.installation.filter(displayedNotAuthorized),
  };
}

export function phoneNavigation(nav: RoleNavigation): { bar: NavItem[]; more: NavItem[] } {
  const inMore = (item: NavItem) => nav.moreOnPhone?.includes(item.id) === true;
  return {
    bar: nav.primary.filter((item) => !inMore(item)),
    more: [...nav.primary.filter(inMore), ...nav.secondary],
  };
}

export function homeFor(role: Role | null): NavigateOptions {
  switch (role) {
    case "staff":
      return { to: "/tasks" };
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

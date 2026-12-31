import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import {
  BellIcon,
  ClockAlertIcon,
  EyeIcon,
  FolderIcon,
  FolderPlusIcon,
  GaugeIcon,
  RefreshCwIcon,
  SettingsIcon,
  UserCheckIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

import type { ShellLinkTarget } from "@/app/shell/shell-link";
import {
  hasInbox,
  hasMenuItem,
  hasWork,
  menuGroupsOf,
  orgMenuOf,
  type ShellItem,
  type ShellViewer,
} from "@/app/shell/shell-model";

export interface SearchPage {
  key: string;
  label: MessageDescriptor;
  icon: LucideIcon;
  link: ShellLinkTarget;
}

const pageOfItem = (item: ShellItem): SearchPage => ({
  key: item.id,
  label: item.label,
  icon: item.icon,
  link: { to: item.to },
});

const assigned: SearchPage = {
  key: "tasks-assigned",
  label: msg`Assigned to me`,
  icon: UserCheckIcon,
  link: { to: "/tasks", search: { view: "assigned" } },
};
const followed: SearchPage = {
  key: "tasks-followed",
  label: msg`Followed`,
  icon: EyeIcon,
  link: { to: "/tasks", search: { view: "followed" } },
};
const projects: SearchPage = {
  key: "projects",
  label: msg`Projects`,
  icon: FolderIcon,
  link: { to: "/projects" },
};
const createProject: SearchPage = {
  key: "projects-new",
  label: msg`Create project`,
  icon: FolderPlusIcon,
  link: { to: "/projects/new" },
};
const members: SearchPage = {
  key: "division-members",
  label: msg`Members`,
  icon: UsersIcon,
  link: { to: "/division/members" },
};
const kpis: SearchPage = {
  key: "division-kpis",
  label: msg`KPIs`,
  icon: GaugeIcon,
  link: { to: "/division/kpis" },
};
const overdue: SearchPage = {
  key: "overdue-tasks",
  label: msg`Overdue tasks`,
  icon: ClockAlertIcon,
  link: { to: "/overview/overdue-tasks" },
};
const inbox: SearchPage = {
  key: "inbox",
  label: msg`Notifications`,
  icon: BellIcon,
  link: { to: "/inbox" },
};
const accountSync: SearchPage = {
  key: "account-sync",
  label: msg`Account sync`,
  icon: RefreshCwIcon,
  link: { to: "/platform/ecopa/sync" },
};
const settings: SearchPage = {
  key: "settings",
  label: msg`My settings`,
  icon: SettingsIcon,
  link: { to: "/settings" },
};

export function searchPagesOf(viewer: ShellViewer): SearchPage[] {
  const { main, more, installation } = menuGroupsOf(viewer);
  const org = orgMenuOf(viewer).flatMap((group) => group.items);
  const menu = [...main, ...more, ...installation].filter((item) => item.id !== "org-space");
  const permissions = viewer.permissions;
  const pages = [
    ...menu.map(pageOfItem),
    ...(hasWork(viewer) ? [assigned, followed, projects] : []),
    ...(hasWork(viewer) && permissions?.create_projects ? [createProject] : []),
    ...(hasMenuItem(viewer, "division") ? [members, kpis] : []),
    ...org.map(pageOfItem),
    ...(permissions?.view_dashboard ? [overdue] : []),
    ...(permissions?.manage_platform ? [accountSync] : []),
    ...(hasInbox(viewer) ? [inbox] : []),
    settings,
  ];
  return [...new Map(pages.map((page) => [page.key, page])).values()];
}

function folded(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

export function matchesPage(label: string, query: string): boolean {
  const text = folded(label);
  return folded(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}

import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import {
  BellIcon,
  Building2Icon,
  ClockAlertIcon,
  EyeIcon,
  FolderIcon,
  FolderPlusIcon,
  GaugeIcon,
  GoalIcon,
  NetworkIcon,
  RefreshCwIcon,
  SettingsIcon,
  UserCheckIcon,
  type LucideIcon,
} from "lucide-react";

import type { ShellLinkTarget } from "@/app/shell/shell-link";
import {
  appSpaceIds,
  hasInbox,
  hasMenuItem,
  hasOrgSpace,
  hasSpace,
  hasWork,
  itemsIn,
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
const kpis: SearchPage = {
  key: "division-kpis",
  label: msg`KPIs`,
  icon: GaugeIcon,
  link: { to: "/division", search: { group: "kpi" } },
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
  link: { to: "/admin/ecopa/sync" },
};
const settings: SearchPage = {
  key: "settings",
  label: msg`My settings`,
  icon: SettingsIcon,
  link: { to: "/settings" },
};

const myKpis: SearchPage = {
  key: "my-kpis",
  label: msg`My KPIs`,
  icon: GaugeIcon,
  link: { to: "/my-kpis" },
};
const divisionGoals: SearchPage = {
  key: "division-goals",
  label: msg`Division goals`,
  icon: GoalIcon,
  link: { to: "/division" },
};
const goalMap: SearchPage = {
  key: "goal-map",
  label: msg`Map`,
  icon: NetworkIcon,
  link: { to: "/division/map" },
};
const divisionList: SearchPage = {
  key: "division-list",
  label: msg`Division list`,
  icon: Building2Icon,
  link: { to: "/divisions" },
};

export function searchPagesOf(viewer: ShellViewer): SearchPage[] {
  const { permissions } = viewer;
  const work = hasWork(viewer);
  const pages = [
    ...appSpaceIds.flatMap((space) => itemsIn(viewer, space)).map(pageOfItem),
    ...(work ? [assigned, followed, projects] : []),
    ...(work && permissions?.create_projects ? [createProject] : []),
    ...(work ? [myKpis] : []),
    ...(hasSpace(viewer, "strategy") ? [divisionGoals, goalMap, kpis] : []),
    ...(hasOrgSpace(viewer) ? [divisionList] : []),
    ...(hasMenuItem(viewer, "overview") ? [overdue] : []),
    ...itemsIn(viewer, "console").map(pageOfItem),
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

import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { useLocation } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { Suspense, useState } from "react";

import { useBadgeCounts } from "@/app/shell/badge-counts";
import type { NavSubItem } from "@/app/shell/nav-submenu";
import { useActivePinId } from "@/app/shell/pins-section/active-pin";
import { ShellLink } from "@/app/shell/shell-link";
import {
  badgeCountOf,
  badgeText,
  menuGroupsOf,
  orgMenuOf,
  type ShellItem,
  type ShellViewer,
} from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { WaitingDot } from "@/app/shell/waiting-dot";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useWorkViewLabels } from "@/features/tasks/work-views/labels";
import {
  switchedViewSearch,
  workViewIds,
  workViewOf,
  workViewSearch,
} from "@/features/tasks/work-views/model";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

const NavSubmenu = lazyWithRetry(() => import("@/app/shell/nav-submenu"));

export function useMenuItemName(item: ShellItem, badge: number): string {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const name = i18n._(item.label);
  const label = badgeText(badge);
  return label ? `${name}, ${t`${label} waiting`}` : name;
}

function useTaskViews(): NavSubItem[] {
  const { active } = useShellState();
  const labels = useWorkViewLabels();
  const pinIsActive = useActivePinId() !== null;
  const location = useLocation();
  const search = location.search as Record<string, unknown>;
  const view = workViewOf(search["view"]);
  const onTasks = location.pathname === "/tasks";
  return workViewIds.map((id) => ({
    key: id,
    label: labels[id],
    link: { to: "/tasks", search: onTasks ? switchedViewSearch(id, search) : workViewSearch(id) },
    current: active.work === "tasks" && view === id && !pinIsActive,
  }));
}

function useOrgPages(viewer: ShellViewer): NavSubItem[] {
  const { i18n } = useLingui();
  const { active } = useShellState();
  return orgMenuOf(viewer)
    .flatMap((group) => group.items)
    .map((item) => ({
      key: item.id,
      label: i18n._(item.label),
      link: { to: item.to },
      current: active.org === item.id,
    }));
}

function PlainEntry({ item, active, badge }: { item: ShellItem; active: boolean; badge: number }) {
  const { i18n } = useLingui();
  const name = useMenuItemName(item, badge);
  const label = i18n._(item.label);
  const count = badgeText(badge);
  const Icon = item.icon;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        tooltip={label}
        aria-label={name}
        render={<ShellLink link={{ to: item.to }} current={active ? "page" : null} />}
      >
        <Icon aria-hidden="true" />
        <span>{label}</span>
      </SidebarMenuButton>
      {count ? (
        <>
          <SidebarMenuBadge aria-hidden="true" data-nav-badge="">
            {count}
          </SidebarMenuBadge>
          <WaitingDot className="top-0.5 right-0.5 hidden ring-sidebar group-data-[collapsible=icon]:block" />
        </>
      ) : null}
    </SidebarMenuItem>
  );
}

function ParentEntry({
  item,
  active,
  items,
}: {
  item: ShellItem;
  active: boolean;
  items: NavSubItem[];
}) {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const { state, isMobile } = useSidebar();
  const [open, setOpen] = useState(active);
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (active) setOpen(true);
  }
  const name = i18n._(item.label);
  const Icon = item.icon;
  const content = (
    <>
      <Icon aria-hidden="true" />
      <span>{name}</span>
    </>
  );
  if (state === "collapsed" && !isMobile) {
    return (
      <SidebarMenuItem>
        <Suspense
          fallback={
            <SidebarMenuButton
              isActive={active}
              aria-label={name}
              render={<ShellLink link={{ to: item.to }} />}
            >
              {content}
            </SidebarMenuButton>
          }
        >
          <NavSubmenu
            label={name}
            items={items}
            active={active}
            trigger={(onClick) => (
              <SidebarMenuButton
                isActive={active}
                aria-label={name}
                render={
                  <ShellLink
                    role="link"
                    link={{ to: item.to }}
                    current={active ? "page" : null}
                    onClick={onClick}
                  />
                }
              />
            )}
          >
            {content}
          </NavSubmenu>
        </Suspense>
      </SidebarMenuItem>
    );
  }
  const childIsCurrent = items.some((entry) => entry.current);
  return (
    <Collapsible open={open} onOpenChange={setOpen} render={<SidebarMenuItem />}>
      <SidebarMenuButton
        isActive={active && !(open && childIsCurrent)}
        render={
          <ShellLink
            link={{ to: item.to }}
            current={active ? (open && childIsCurrent ? "true" : "page") : null}
            onClick={() => setOpen(true)}
          />
        }
      >
        {content}
      </SidebarMenuButton>
      <CollapsibleTrigger
        render={<SidebarMenuAction aria-label={open ? t`Collapse ${name}` : t`Expand ${name}`} />}
      >
        <ChevronRightIcon
          aria-hidden="true"
          className={cn("rtl:-scale-x-100", open && "rotate-90 rtl:scale-x-100")}
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <SidebarMenuSub className="me-0 pe-0">
          {items.map((entry) => (
            <SidebarMenuSubItem key={entry.key}>
              <SidebarMenuSubButton
                isActive={entry.current}
                render={<ShellLink link={entry.link} current={entry.current ? "page" : null} />}
              >
                <span>{entry.label}</span>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          ))}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
}

function TasksEntry({ item, active }: { item: ShellItem; active: boolean }) {
  return <ParentEntry item={item} active={active} items={useTaskViews()} />;
}

function OrgEntry({
  item,
  active,
  viewer,
}: {
  item: ShellItem;
  active: boolean;
  viewer: ShellViewer;
}) {
  return <ParentEntry item={item} active={active} items={useOrgPages(viewer)} />;
}

export function NavMenu({ viewer }: { viewer: ShellViewer }) {
  const { t } = useLinguiMacro();
  const { active } = useShellState();
  const counts = useBadgeCounts(viewer);
  const groups = menuGroupsOf(viewer);
  const entryOf = (item: ShellItem) => {
    const current = active.item === item.id;
    if (item.id === "tasks") return <TasksEntry key={item.id} item={item} active={current} />;
    if (item.id === "org-space")
      return <OrgEntry key={item.id} item={item} active={current} viewer={viewer} />;
    return (
      <PlainEntry
        key={item.id}
        item={item}
        active={current}
        badge={badgeCountOf(item.id, counts)}
      />
    );
  };
  return (
    <nav aria-label={t`Main`}>
      <SidebarGroup>
        <SidebarMenu>{[...groups.main, ...groups.more].map(entryOf)}</SidebarMenu>
      </SidebarGroup>
      {groups.installation.length > 0 ? (
        <SidebarGroup>
          <SidebarGroupLabel>{t`Installation`}</SidebarGroupLabel>
          <SidebarMenu>{groups.installation.map(entryOf)}</SidebarMenu>
        </SidebarGroup>
      ) : null}
    </nav>
  );
}

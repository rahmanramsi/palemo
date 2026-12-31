import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { useLocation } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { Suspense, type ComponentType, type ReactNode } from "react";

import { useSession } from "@/app/session";
import { useBadgeCounts } from "@/app/shell/badge-counts";
import { useActivePinId } from "@/app/shell/pins-section/active-pin";
import {
  setWorkSectionCollapsed,
  useWorkSectionCollapsed,
  type WorkSectionScope,
} from "@/app/shell/section-storage";
import { ShellLink, type ShellLinkTarget } from "@/app/shell/shell-link";
import {
  badgeCountOf,
  badgeText,
  itemsIn,
  spaceInfo,
  type AppSpace,
  type ShellItem,
  type ShellViewer,
} from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { itemLink } from "@/app/shell/spaces/address";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  SidebarContent,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar";
import { KnowledgeMenu } from "@/features/knowledge/components/knowledge-menu";
import { useWorkViewLabels } from "@/features/tasks/work-views/labels";
import {
  switchedViewSearch,
  workViewIds,
  workViewOf,
  workViewSearch,
} from "@/features/tasks/work-views/model";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

const SpaceGroups = lazyWithRetry(() => import("@/app/shell/work-groups"));

export function useMenuItemName(item: ShellItem, badge: number): string {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const name = i18n._(item.label);
  const label = badgeText(badge);
  return label ? `${name}, ${t`${label} waiting`}` : name;
}

export function MenuEntry({
  item,
  link,
  active,
  badge = 0,
}: {
  item: ShellItem;
  link: ShellLinkTarget;
  active: boolean;
  badge?: number;
}) {
  const { i18n } = useLingui();
  const name = useMenuItemName(item, badge);
  const count = badgeText(badge);
  const pinIsActive = useActivePinId() !== null;
  const Icon = item.icon;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active && !pinIsActive}
        aria-label={count ? name : undefined}
        className={cn(count && "pe-9")}
        render={<ShellLink link={link} current={active ? (pinIsActive ? "true" : "page") : null} />}
      >
        <Icon aria-hidden="true" />
        <span>{i18n._(item.label)}</span>
      </SidebarMenuButton>
      {count ? (
        <SidebarMenuBadge aria-hidden="true" data-nav-badge="">
          {count}
        </SidebarMenuBadge>
      ) : null}
    </SidebarMenuItem>
  );
}

function TasksEntry({
  item,
  active,
  scope,
}: {
  item: ShellItem;
  active: boolean;
  scope: WorkSectionScope;
}) {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const { active: shown } = useShellState();
  const labels = useWorkViewLabels();
  const pinIsActive = useActivePinId() !== null;
  const open = !useWorkSectionCollapsed(scope, "tasks");
  const setOpen = (next: boolean) => setWorkSectionCollapsed(scope, "tasks", !next);
  const { pathname, search } = useLocation({
    select: (location) => ({
      pathname: location.pathname,
      search: location.search as Record<string, unknown>,
    }),
  });
  const view = workViewOf(search["view"]);
  const current = shown.work === "tasks" && !pinIsActive ? view : null;
  const shownBelow = pinIsActive || (open && current !== null);
  const name = i18n._(item.label);
  const Icon = item.icon;
  return (
    <Collapsible open={open} onOpenChange={setOpen} render={<SidebarMenuItem />}>
      <SidebarMenuButton
        isActive={active && !shownBelow}
        render={
          <ShellLink
            link={{ to: item.to }}
            current={active ? (shownBelow ? "true" : "page") : null}
            onClick={() => setOpen(true)}
          />
        }
      >
        <Icon aria-hidden="true" />
        <span>{name}</span>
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
          {workViewIds.map((id) => (
            <SidebarMenuSubItem key={id}>
              <SidebarMenuSubButton
                isActive={current === id}
                render={
                  <ShellLink
                    link={{
                      to: "/tasks",
                      search:
                        pathname === "/tasks" ? switchedViewSearch(id, search) : workViewSearch(id),
                    }}
                    current={current === id ? "page" : null}
                  />
                }
              >
                <span>{labels[id]}</span>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          ))}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
}

const scrollOfMenu = new Map<string, number>();

function MenuScroller({ id, children }: { id: string; children: ReactNode }) {
  return (
    <SidebarContent
      ref={(node) => {
        if (node) node.scrollTop = scrollOfMenu.get(id) ?? 0;
      }}
      onScroll={(event) => scrollOfMenu.set(id, event.currentTarget.scrollTop)}
    >
      {children}
    </SidebarContent>
  );
}

export function useSpaceGroupsScope(space: AppSpace, viewer: ShellViewer): WorkSectionScope | null {
  const { me } = useSession();
  const hasGroups =
    space === "knowledge" ||
    (space === "work" && itemsIn(viewer, space).some((item) => item.id === "tasks"));
  if (!me || !viewer.activeDivisionId || !hasGroups) return null;
  return { userId: me.user.id, divisionId: viewer.activeDivisionId };
}

export function SpaceMenu({
  space,
  viewer,
  Groups = SpaceGroups,
}: {
  space: AppSpace;
  viewer: ShellViewer;
  Groups?: ComponentType<{ scope: WorkSectionScope; space: AppSpace }>;
}) {
  const { i18n } = useLingui();
  const { me } = useSession();
  const { active, memory } = useShellState();
  const counts = useBadgeCounts(viewer);
  const groupsScope = useSpaceGroupsScope(space, viewer);
  if (!me) return null;
  const label = i18n._(spaceInfo[space].label);
  const divisionId = viewer.activeDivisionId;
  const scope = divisionId ? { userId: me.user.id, divisionId } : null;
  return (
    <nav aria-label={label} data-space-menu={space} className="flex min-h-0 flex-1 flex-col">
      <h2 className="shrink-0 px-4 pt-2 pb-0.5 text-xs/5 font-semibold text-muted-foreground">
        {label}
      </h2>
      <MenuScroller key={space} id={`${me.user.id}:${space}`}>
        {space === "knowledge" ? (
          <KnowledgeMenu />
        ) : (
          <SidebarGroup>
            <SidebarMenu>
              {itemsIn(viewer, space).map((item) =>
                item.id === "tasks" && scope ? (
                  <TasksEntry
                    key={item.id}
                    item={item}
                    active={active.item === item.id}
                    scope={scope}
                  />
                ) : (
                  <MenuEntry
                    key={item.id}
                    item={item}
                    link={itemLink(viewer, item, memory, counts.actualsToFill)}
                    active={active.item === item.id}
                    badge={badgeCountOf(item.id, counts)}
                  />
                ),
              )}
            </SidebarMenu>
          </SidebarGroup>
        )}
        {groupsScope ? (
          <Suspense fallback={null}>
            <Groups key={groupsScope.divisionId} scope={groupsScope} space={space} />
          </Suspense>
        ) : null}
      </MenuScroller>
    </nav>
  );
}

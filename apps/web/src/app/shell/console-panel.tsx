import { useLingui } from "@lingui/react/macro";
import { useRouter } from "@tanstack/react-router";
import { ArrowLeftIcon, NetworkIcon } from "lucide-react";

import { useSession } from "@/app/session";
import { Account } from "@/app/shell/account";
import { AdminBadge } from "@/app/shell/admin-badge";
import { BrandMark } from "@/app/shell/brand-mark";
import { FoldButton } from "@/app/shell/fold-button";
import { ShellLink } from "@/app/shell/shell-link";
import { itemsIn, type ShellViewer } from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { MenuEntry } from "@/app/shell/space-menu";
import { lastAppSpaceOf, spaceLink } from "@/app/shell/spaces/address";
import { Separator } from "@/components/ui/separator";
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

export function ConsolePanel({ viewer }: { viewer: ShellViewer }) {
  const { t } = useLingui();
  const router = useRouter();
  const { me } = useSession();
  const { active, memory } = useShellState();
  if (!me) return null;
  const app = spaceLink(router, viewer, lastAppSpaceOf(viewer, memory), memory, 0);
  return (
    <div data-console="" className="flex min-h-0 flex-1 flex-col">
      <SidebarHeader className="gap-3 pb-1">
        <div className="flex min-h-10 items-center gap-2">
          <BrandMark className="size-8" />
          <span className="truncate text-sm font-semibold text-foreground">Palemo</span>
          <AdminBadge />
          <span className="flex-1" />
          <FoldButton />
        </div>
        <p className="flex h-8 min-w-0 items-center gap-2 px-2 text-sm font-medium text-foreground">
          <NetworkIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <span title={me.tenant.name} className="truncate">
            {me.tenant.name}
          </span>
        </p>
      </SidebarHeader>
      <nav aria-label={t`Admin console`} className="flex min-h-0 flex-1 flex-col">
        <SidebarContent>
          <SidebarGroup>
            <SidebarMenu>
              {itemsIn(viewer, "console").map((item) => (
                <MenuEntry
                  key={item.id}
                  item={item}
                  link={{ to: item.to }}
                  active={active.item === item.id}
                />
              ))}
            </SidebarMenu>
          </SidebarGroup>
          <Separator className="mx-4 bg-sidebar-border data-horizontal:w-auto" />
          <SidebarGroup>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton render={<ShellLink link={app} />}>
                  <ArrowLeftIcon aria-hidden="true" className="rtl:-scale-x-100" />
                  <span>{t`Open Palemo`}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
      </nav>
      <SidebarFooter className="pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]">
        <Account />
      </SidebarFooter>
    </div>
  );
}

import { useLingui } from "@lingui/react/macro";
import {
  LogOutIcon,
  MonitorSmartphoneIcon,
  PlugZapIcon,
  SettingsIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { useRouter } from "@tanstack/react-router";
import { Suspense, useState } from "react";

import { AccountLabel, accountButtonClass } from "@/app/shell/account-label";
import { RecentPagesMenuGroup } from "@/app/shell/recent-pages/recent-pages-menu";
import { railButtonClass } from "@/app/shell/rail-button";
import { ShellLink } from "@/app/shell/shell-link";
import { hasSpace } from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { spaceLink } from "@/app/shell/spaces/address";
import { useUserSummary } from "@/app/shell/user-summary";
import { useSignOut } from "@/app/sign-out";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar";
import { lazyWithRetry } from "@/shared/lib/lazy";

const SignOutAllDialog = lazyWithRetry(() => import("@/app/shell/sign-out-all-dialog"));

function ConsoleItem() {
  const { t } = useLingui();
  const router = useRouter();
  const { viewer, space, memory } = useShellState();
  if (!viewer || space === "console" || !hasSpace(viewer, "console")) return null;
  const admin = viewer.tenantRole === "admin";
  const Icon = admin ? ShieldCheckIcon : PlugZapIcon;
  return (
    <>
      <DropdownMenuItem
        render={<ShellLink link={spaceLink(router, viewer, "console", memory, 0)} />}
      >
        <Icon aria-hidden="true" />
        {admin ? t`Admin console` : t`Ecopa integration`}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </>
  );
}

export default function AccountMenu({ compact = false }: { compact?: boolean }) {
  const { t } = useLingui();
  const user = useUserSummary();
  const signOut = useSignOut();
  const { isMobile } = useSidebar();
  const [confirmAll, setConfirmAll] = useState(false);
  const { name, initials, roleText } = user;
  const label = t`${initials}, account menu for ${name}`;
  const beside = compact && !isMobile;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            compact ? (
              <button
                type="button"
                aria-label={label}
                data-sidebar-tooltip={name}
                className={railButtonClass}
              />
            ) : (
              <SidebarMenuButton
                size="lg"
                title={name}
                aria-label={label}
                className={accountButtonClass}
              />
            )
          }
        >
          <AccountLabel user={user} compact={compact} />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={beside ? "right" : "top"}
          align={beside ? "end" : "start"}
          className="w-64 max-w-[calc(100vw-2rem)]"
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel className="grid gap-0.5 py-2">
              <span className="text-sm font-semibold [overflow-wrap:anywhere] text-popover-foreground">
                {name}
              </span>
              {user.email ? (
                <span className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
                  {user.email}
                </span>
              ) : null}
              {roleText ? (
                <span className="text-xs text-muted-foreground">
                  {import.meta.env.DEV && user.isRolePreview ? `${roleText} (preview)` : roleText}
                </span>
              ) : null}
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <ConsoleItem />
          <RecentPagesMenuGroup />
          <DropdownMenuItem render={<ShellLink link={{ to: "/settings" }} />}>
            <SettingsIcon aria-hidden="true" />
            {t`My settings`}
          </DropdownMenuItem>
          {user.signedIn ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem
                  disabled={signOut.isPending}
                  onClick={() => signOut.mutate("this_device")}
                >
                  <LogOutIcon aria-hidden="true" />
                  {t`Sign out`}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={signOut.isPending} onClick={() => setConfirmAll(true)}>
                  <MonitorSmartphoneIcon aria-hidden="true" />
                  {t`Sign out of all devices`}
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {confirmAll ? (
        <Suspense fallback={null}>
          <SignOutAllDialog open={confirmAll} onOpenChange={setConfirmAll} />
        </Suspense>
      ) : null}
    </>
  );
}

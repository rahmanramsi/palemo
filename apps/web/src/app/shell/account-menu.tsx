import { useLingui } from "@lingui/react/macro";
import { LogOutIcon, MonitorSmartphoneIcon, SettingsIcon } from "lucide-react";
import { Suspense, useState } from "react";

import { AccountLabel, accountButtonClass } from "@/app/shell/account-label";
import { RecentPagesMenuGroup } from "@/app/shell/recent-pages/recent-pages-menu";
import { ShellLink } from "@/app/shell/shell-link";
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
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { lazyWithRetry } from "@/shared/lib/lazy";

const SignOutAllDialog = lazyWithRetry(() => import("@/app/shell/sign-out-all-dialog"));

export default function AccountMenu() {
  const { t } = useLingui();
  const user = useUserSummary();
  const signOut = useSignOut();
  const [confirmAll, setConfirmAll] = useState(false);
  const { name, initials, roleText } = user;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <SidebarMenuButton
              size="lg"
              title={name}
              aria-label={t`${initials}, account menu for ${name}`}
              className={accountButtonClass}
            />
          }
        >
          <AccountLabel user={user} />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-64 max-w-[calc(100vw-2rem)]">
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

import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { LogOutIcon, MonitorSmartphoneIcon, SettingsIcon } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Suspense, useState, type ReactElement } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { useSignOut } from "@/app/sign-out";
import { RecentPagesMenuGroup } from "@/app/shell/recent-pages/recent-pages-menu";
import { railAccountClass } from "@/app/shell/row-class";
import { UserAvatar, useUserSummary } from "@/app/shell/user-summary";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const SignOutAllDialog = lazyWithRetry(() => import("@/app/shell/sign-out-all-dialog"));

type Placement = Pick<
  React.ComponentProps<typeof DropdownMenuContent>,
  "side" | "align" | "sideOffset"
>;

function AccountMenu({ trigger, placement }: { trigger: ReactElement; placement: Placement }) {
  const { t } = useLinguiMacro();
  const user = useUserSummary();
  const signOut = useSignOut();
  const [confirmAll, setConfirmAll] = useState(false);
  const roleText = user.roleText;
  return (
    <>
      <DropdownMenu>
        {trigger}
        <DropdownMenuContent {...placement} className="w-64 max-w-[calc(100vw-2rem)]">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="grid gap-0.5 py-2">
              <span className="text-sm font-semibold [overflow-wrap:anywhere] text-popover-foreground">
                {user.name}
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
          <DropdownMenuItem render={<Link to="/settings" />}>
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

export function RailAccountMenu() {
  const { t } = useLinguiMacro();
  const user = useUserSummary();
  const name = user.name;
  const initials = user.initials;
  return (
    <AccountMenu
      placement={{ side: "right", align: "end", sideOffset: 12 }}
      trigger={
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger
              render={
                <DropdownMenuTrigger
                  render={<button type="button" className={railAccountClass} />}
                  aria-label={t`${initials}, account menu for ${name}`}
                />
              }
            >
              <UserAvatar text={initials} />
            </TooltipTrigger>
            <TooltipContent side="right" data-sidebar-tip="" className="grid gap-0.5 text-start">
              <span className="font-medium">{user.name}</span>
              {user.roleText ? <span className="text-background/80">{user.roleText}</span> : null}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      }
    />
  );
}

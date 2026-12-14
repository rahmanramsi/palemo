// Account menu (lazy chunk: loaded through lazy-menus.tsx, never part of the initial bundle). Two
// triggers for the same menu: the avatar button in the phone top bar, and the account row at the
// bottom of the sidebar (md and up; avatar only on the icon rail and the collapsed sidebar, with a
// tooltip). The shell mounts exactly one of them.
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { LogOutIcon, MonitorSmartphoneIcon, SettingsIcon } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { Suspense, useEffect, useRef, useState, type ReactElement } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { installSessionSync } from "@/app/session-sync";
import { useSignOut } from "@/app/sign-out";
import { SidebarAccountContent, sidebarAccountClass } from "@/app/shell/sidebar-account";
import { UserAvatar, useUserSummary } from "@/app/shell/user-summary";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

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
  const queryClient = useQueryClient();
  const router = useRouter();
  // Cross-tab sign-out and focus re-check of /me (this chunk loads in every signed-in shell).
  useEffect(() => installSessionSync(queryClient, router), [queryClient, router]);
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
          {/* Personal settings: profile link, language, theme (IA-34). */}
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

/** Phone top bar: avatar button. */
export function UserMenu() {
  const { t } = useLinguiMacro();
  const user = useUserSummary();
  const name = user.name;
  const initials = user.initials;
  return (
    <AccountMenu
      placement={{ align: "end" }}
      trigger={
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon" />}
          aria-label={t`${initials}, account menu for ${name}`}
        >
          <UserAvatar text={user.initials} />
        </DropdownMenuTrigger>
      }
    />
  );
}

/**
 * Bottom of the sidebar (md and up): avatar, name and role; the name and role show in a tooltip
 * on the icon rail and the collapsed sidebar (base.css hides the tip on the expanded sidebar).
 */
export function SidebarAccountMenu() {
  const user = useUserSummary();
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <AccountMenu
      placement={{
        side: "right",
        align: "end",
        // Same 8 px gap past the sidebar's edge on the expanded sidebar, the collapsed one and the
        // icon rail: the trigger sits inside the sidebar's padding, which differs per state (BR-2).
        sideOffset: () => {
          const trigger = triggerRef.current;
          const edge = trigger?.closest("[data-sidebar-surface]")?.getBoundingClientRect().right;
          if (!trigger || edge === undefined) return 16;
          return Math.max(0, edge - trigger.getBoundingClientRect().right) + 8;
        },
      }}
      trigger={
        <Tooltip>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={<button ref={triggerRef} type="button" className={sidebarAccountClass} />}
                data-sidebar-account=""
              />
            }
          >
            <SidebarAccountContent user={user} />
          </TooltipTrigger>
          <TooltipContent side="right" data-sidebar-tip="" className="grid gap-0.5 text-start">
            <span className="font-medium">{user.name}</span>
            {user.roleText ? <span className="text-background/80">{user.roleText}</span> : null}
          </TooltipContent>
        </Tooltip>
      }
    />
  );
}

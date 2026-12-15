import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { LogOutIcon, MonitorSmartphoneIcon, SettingsIcon } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { Suspense, useEffect, useRef, useState, type ReactElement } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { usePreferences } from "@/app/preferences";
import { isThemeMode, themeModes } from "@/app/preferences-storage";
import { installSessionSync } from "@/app/session-sync";
import { themeIcons, themeLabels } from "@/app/shell/preference-labels";
import { useSignOut } from "@/app/sign-out";
import { SidebarAccountContent, sidebarAccountClass } from "@/app/shell/sidebar-account";
import { UserAvatar, useUserSummary } from "@/app/shell/user-summary";
import { RecentPagesMenuGroup } from "@/app/workspace-tabs";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MD_QUERY, useMediaQuery } from "@/shared/overlays/use-media-query";

const SignOutAllDialog = lazyWithRetry(() => import("@/app/shell/sign-out-all-dialog"));

function ThemeChoices() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const { themeMode, setThemeMode } = usePreferences();
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{t`Theme`}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={themeMode}
        onValueChange={(value) => {
          if (isThemeMode(value)) setThemeMode(value);
        }}
      >
        {themeModes.map((mode) => {
          const Icon = themeIcons[mode];
          return (
            <DropdownMenuRadioItem key={mode} value={mode} closeOnClick={false}>
              <Icon aria-hidden="true" />
              {i18n._(themeLabels[mode])}
            </DropdownMenuRadioItem>
          );
        })}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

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
  useEffect(() => installSessionSync(queryClient, router), [queryClient, router]);
  const roleText = user.roleText;
  const { workspaceTabs } = usePreferences();
  const isMedium = useMediaQuery(MD_QUERY);
  const showRecent = !workspaceTabs || !isMedium;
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
          {showRecent ? (
            <Suspense fallback={null}>
              <RecentPagesMenuGroup />
            </Suspense>
          ) : null}
          <ThemeChoices />
          <DropdownMenuSeparator />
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

export function SidebarAccountMenu() {
  const user = useUserSummary();
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <AccountMenu
      placement={{
        side: "right",
        align: "end",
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

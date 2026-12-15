import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { UserAvatar, type UserSummary } from "@/app/shell/user-summary";

export const sidebarAccountClass =
  "press flex min-h-12 w-full items-center justify-center gap-3 rounded-lg p-1.5 text-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-popup-open:bg-sidebar-accent lg:justify-start";

export function SidebarAccountContent({ user }: { user: UserSummary }) {
  const { t } = useLinguiMacro();
  return (
    <>
      <UserAvatar text={user.initials} />
      <span
        data-sidebar-account-text=""
        className="grid min-w-0 flex-1 leading-tight md:max-lg:sr-only"
      >
        <span className="truncate text-sm font-medium text-sidebar-active-foreground">
          {user.name}
          <span className="text-[0px]">,</span>
        </span>
        {user.roleText ? (
          <span className="truncate text-xs">
            {user.roleText}
            <span className="text-[0px]">,</span>
          </span>
        ) : null}
        <span className="sr-only">{t`Account menu`}</span>
      </span>
    </>
  );
}

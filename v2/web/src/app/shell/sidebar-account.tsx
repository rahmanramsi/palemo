// The sidebar account row (md and up), shared by the lazy menu trigger (user-menu.tsx) and its
// same-size placeholder (lazy-menus.tsx), so the row never shifts when the menu chunk loads.
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { UserAvatar, type UserSummary } from "@/app/shell/user-summary";

// min-h-12: the 36 px avatar + padding, on the icon rail (48 px wide inside) and the full sidebar.
// The text is visually hidden on the md rail; base.css hides it on the collapsed lg sidebar too.
export const sidebarAccountClass =
  "press flex min-h-12 w-full items-center justify-center gap-3 rounded-lg p-1.5 text-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-popup-open:bg-sidebar-accent lg:justify-start";

/**
 * Avatar, name and role. The accessible name is the content (no aria-label, so it always contains
 * the visible text, SC 2.5.3): "‹name›, ‹role›, Account menu"; the separators and the last part
 * are for screen readers only. The commas are inline zero-size text, not sr-only: sr-only is
 * absolutely positioned, which the name computation treats as a block ("Name , Role", JR5-07).
 */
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

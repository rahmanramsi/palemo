// The account menu is code-split (bundle budget, PLAN W2): the shell renders a same-size
// placeholder until the menu chunk (Base UI Menu + Tooltip + content) has loaded, so nothing
// shifts. Phones: avatar button in the top bar; md and up: account row at the bottom of the
// sidebar. Language and theme menus for pages outside the shell live in lazy-preference-menus.tsx.
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { Suspense } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { SidebarAccountContent, sidebarAccountClass } from "@/app/shell/sidebar-account";
import { UserAvatar, useUserSummary } from "@/app/shell/user-summary";
import { Button } from "@/components/ui/button";

const load = () => import("@/app/shell/user-menu");
const UserMenuImpl = lazyWithRetry(() => load().then((m) => ({ default: m.UserMenu })));
const SidebarAccountMenuImpl = lazyWithRetry(() =>
  load().then((m) => ({ default: m.SidebarAccountMenu })),
);

export function UserMenu() {
  const { t } = useLinguiMacro();
  const user = useUserSummary();
  const name = user.name;
  const initials = user.initials;
  const placeholder = (
    <Button variant="ghost" size="icon" aria-label={t`${initials}, account menu for ${name}`}>
      <UserAvatar text={user.initials} />
    </Button>
  );
  return (
    <Suspense fallback={placeholder}>
      <UserMenuImpl />
    </Suspense>
  );
}

export function SidebarAccountMenu() {
  const user = useUserSummary();
  const placeholder = (
    <button type="button" data-sidebar-account="" className={sidebarAccountClass}>
      <SidebarAccountContent user={user} />
    </button>
  );
  return (
    <Suspense fallback={placeholder}>
      <SidebarAccountMenuImpl />
    </Suspense>
  );
}

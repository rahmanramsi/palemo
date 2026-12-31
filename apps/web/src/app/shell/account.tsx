import { Suspense } from "react";

import { AccountLabel, accountButtonClass } from "@/app/shell/account-label";
import { useUserSummary } from "@/app/shell/user-summary";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { lazyWithRetry } from "@/shared/lib/lazy";

const AccountMenu = lazyWithRetry(() => import("@/app/shell/account-menu"));

function AccountPlaceholder() {
  const user = useUserSummary();
  return (
    <SidebarMenuButton size="lg" className={accountButtonClass}>
      <AccountLabel user={user} />
    </SidebarMenuButton>
  );
}

export function Account() {
  return (
    <Suspense fallback={<AccountPlaceholder />}>
      <AccountMenu />
    </Suspense>
  );
}

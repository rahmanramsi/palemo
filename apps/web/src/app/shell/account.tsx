import { Suspense } from "react";

import { AccountLabel, accountButtonClass } from "@/app/shell/account-label";
import { railButtonClass } from "@/app/shell/rail-button";
import { useUserSummary } from "@/app/shell/user-summary";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { lazyWithRetry } from "@/shared/lib/lazy";

const AccountMenu = lazyWithRetry(() => import("@/app/shell/account-menu"));

function AccountPlaceholder({ compact }: { compact: boolean }) {
  const user = useUserSummary();
  if (compact) {
    return (
      <span className={railButtonClass}>
        <AccountLabel user={user} compact />
      </span>
    );
  }
  return (
    <SidebarMenuButton size="lg" className={accountButtonClass}>
      <AccountLabel user={user} />
    </SidebarMenuButton>
  );
}

export function Account({ compact = false }: { compact?: boolean }) {
  return (
    <Suspense fallback={<AccountPlaceholder compact={compact} />}>
      <AccountMenu compact={compact} />
    </Suspense>
  );
}

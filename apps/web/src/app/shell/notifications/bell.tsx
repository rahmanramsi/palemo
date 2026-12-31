import { useLingui } from "@lingui/react/macro";
import { BellIcon } from "lucide-react";
import { Suspense } from "react";

import { useInboxUnread } from "@/app/shell/inbox-unread";
import { WaitingDot } from "@/app/shell/waiting-dot";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { lazyWithRetry } from "@/shared/lib/lazy";

const BellPopup = lazyWithRetry(() => import("@/app/shell/notifications/bell-popup"));

const preloadPanel = () =>
  void BellPopup.preload().then((module) => module?.preloadNotifications());

const bellClass =
  "relative size-9 text-muted-foreground hover:bg-sidebar-accent aria-expanded:bg-sidebar-accent pointer-coarse:size-11";

export function NotificationsBell() {
  const { t } = useLingui();
  const { isMobile } = useSidebar();
  const unread = useInboxUnread().text;
  const label = unread ? t`Notifications, ${unread} unread` : t`Notifications`;
  const icon = (
    <>
      <BellIcon aria-hidden="true" />
      {unread ? (
        <WaitingDot className="end-1.5 top-1.5 ring-sidebar pointer-coarse:end-2.5 pointer-coarse:top-2.5" />
      ) : null}
    </>
  );
  const trigger = (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      data-sidebar-tooltip={t`Notifications`}
      onPointerEnter={preloadPanel}
      onFocus={preloadPanel}
      className={bellClass}
    />
  );
  return (
    <Suspense
      fallback={
        <Button variant="ghost" size="icon" aria-label={label} className={bellClass}>
          {icon}
        </Button>
      }
    >
      <BellPopup drawer={isMobile} trigger={trigger}>
        {icon}
      </BellPopup>
    </Suspense>
  );
}

import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { BellIcon } from "lucide-react";
import { Suspense } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";

const load = () => import("@/app/shell/notification-bell-count");
const BellCount = lazyWithRetry(() => load().then((m) => ({ default: m.BellCount })));
const BellAnnouncer = lazyWithRetry(() => load().then((m) => ({ default: m.BellAnnouncer })));

export function NotificationBell() {
  const { t } = useLingui();
  return (
    <Link
      to="/inbox"
      data-slot="notification-bell"
      className="press relative grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-accent-foreground data-[status=active]:text-foreground pointer-coarse:size-11"
    >
      <BellIcon aria-hidden="true" className="size-[1.125rem]" />
      <span className="sr-only">{t`Inbox`}</span>
      <Suspense fallback={null}>
        <BellCount placement="bar" />
      </Suspense>
    </Link>
  );
}

export function SidebarInboxLink() {
  const { t } = useLingui();
  return (
    <Link
      to="/inbox"
      data-slot="sidebar-inbox"
      className="press relative flex min-h-11 items-center justify-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-[status=active]:bg-sidebar-active data-[status=active]:font-semibold data-[status=active]:text-sidebar-active-foreground lg:justify-start"
    >
      <BellIcon aria-hidden="true" className="size-[1.125rem] shrink-0" />
      <span className="min-w-0 md:max-lg:sr-only">{t`Inbox`}</span>
      <Suspense fallback={null}>
        <BellCount placement="sidebar" />
      </Suspense>
    </Link>
  );
}

export function InboxAnnouncer() {
  return (
    <Suspense fallback={null}>
      <BellAnnouncer />
    </Suspense>
  );
}

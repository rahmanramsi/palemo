import { Suspense, useState, type ReactElement, type ReactNode } from "react";

import { leaveLayersByLink, useBackCloses } from "@/app/shell/back-layers";
import { Drawer, DrawerContent, DrawerTrigger } from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LoadingStatus } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";

const NotificationsPanel = lazyWithRetry(
  () => import("@/app/shell/notifications/notifications-panel"),
);

function isInToast(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-slot^="toast"]') !== null;
}

export function preloadNotifications(): void {
  void NotificationsPanel.preload();
}

export default function BellPopup({
  drawer,
  trigger,
  children,
}: {
  drawer: boolean;
  trigger: ReactElement;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useBackCloses(drawer && open, () => setOpen(false));
  const closeByLink = () => {
    leaveLayersByLink();
    setOpen(false);
  };
  const panel = (
    <Suspense fallback={<LoadingStatus />}>
      <NotificationsPanel drawer={drawer} onClose={closeByLink} />
    </Suspense>
  );
  if (drawer) {
    return (
      <Drawer open={open} onOpenChange={setOpen} showSwipeHandle>
        <DrawerTrigger render={trigger}>{children}</DrawerTrigger>
        <DrawerContent className="h-[85dvh]">{panel}</DrawerContent>
      </Drawer>
    );
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        if (!next && details.reason === "outside-press" && isInToast(details.event.target)) {
          details.cancel();
          return;
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverContent
        side="right"
        align="end"
        sideOffset={8}
        className="h-[min(32rem,calc(100dvh-1rem))] w-96 gap-0 overflow-hidden p-0"
      >
        {panel}
      </PopoverContent>
    </Popover>
  );
}

import { timeTrackingShown } from "@/features/time-tracking/visibility";
import { lazyWithRetry } from "@/shared/lib/lazy";

const load = () => import("@/features/time-tracking/components/shell-timers");

export const SidebarTimer = timeTrackingShown
  ? lazyWithRetry(() => load().then((m) => ({ default: m.SidebarTimer })))
  : null;

import { lazyWithRetry } from "@/shared/lib/lazy";

const load = () => import("@/features/time-tracking/components/shell-timers");

export const SidebarTimer = lazyWithRetry(() => load().then((m) => ({ default: m.SidebarTimer })));
export const TimerBar = lazyWithRetry(() => load().then((m) => ({ default: m.TimerBar })));

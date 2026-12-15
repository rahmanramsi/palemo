import { lazyWithRetry } from "@/shared/lib/lazy";

const load = () => import("@/features/time-tracking/components/shell-timers");

export const ShellTimer = lazyWithRetry(() => load().then((m) => ({ default: m.ShellTimer })));
export const TimerBar = lazyWithRetry(() => load().then((m) => ({ default: m.TimerBar })));

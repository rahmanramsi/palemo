// Shell timer slots (J-S3) loaded through lazyWithRetry (src/shared/lib/lazy.ts): the app shell owns the reserved containers
// (top bar `data-slot="timer"`, fixed w-44, md+; phone `data-slot="timer-bar"`, fixed strip of
// --shell-timer-bar-h above the bottom nav, counted in --shell-bottom-h while a timer runs) and wraps these in
// <Suspense fallback={null}>, so the initial bundle only carries the import() stubs. Both load the
// same chunk (shell-timers.tsx).
import { lazyWithRetry } from "@/shared/lib/lazy";

const load = () => import("@/features/time-tracking/components/shell-timers");

export const ShellTimer = /* @__PURE__ */ lazyWithRetry(() =>
  load().then((m) => ({ default: m.ShellTimer })),
);
export const TimerBar = /* @__PURE__ */ lazyWithRetry(() =>
  load().then((m) => ({ default: m.TimerBar })),
);

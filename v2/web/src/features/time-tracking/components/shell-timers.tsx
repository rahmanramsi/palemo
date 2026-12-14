// Shell timer displays (J-S3), one lazy chunk loaded by shell-timer-slots.tsx (both slots are
// always mounted, so one request instead of two). Running: task title (link) + server-relative
// elapsed clock + Stop. Idle: nothing; the shell keeps the slots' size, so nothing shifts.
// Also installs cross-tab sync and the auto-stop notice while mounted (sync.ts, ref-counted).
// Stop removes the display: focus moves to <main> first (never to <body>), and a live region that
// stays mounted announces "Timer stopped." (the group itself is gone by then).
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SquareIcon, TimerIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ElapsedClock } from "@/features/time-tracking/components/elapsed-text";
import { useElapsedSeconds } from "@/features/time-tracking/lib/elapsed";
import { useStopActiveTimer } from "@/features/time-tracking/mutations";
import { useActiveTimer } from "@/features/time-tracking/queries";
import { ensureTimerSync } from "@/features/time-tracking/sync";

function useShellTimer() {
  const queryClient = useQueryClient();
  useEffect(() => ensureTimerSync(queryClient), [queryClient]);
  const { entry, offsetMs } = useActiveTimer();
  const seconds = useElapsedSeconds(entry, offsetMs);
  const { stop, isPending } = useStopActiveTimer();
  const { t } = useLingui();
  const container = useRef<HTMLDivElement>(null);
  const [announcement, setAnnouncement] = useState({ text: "", n: 0 });
  const stopAndAnnounce = () => {
    if (isPending) return;
    // The display unmounts as soon as the optimistic stop applies; keep focus in the page.
    if (container.current?.contains(document.activeElement)) {
      document.getElementById("main")?.focus({ preventScroll: true });
    }
    stop();
    setAnnouncement((prev) => ({ text: t`Timer stopped`, n: prev.n + 1 }));
  };
  // Persistent polite live region (rendered while idle too). The alternating no-break space makes
  // a repeated message speak again.
  const liveRegion = (
    <p role="status" className="sr-only">
      {announcement.text ? announcement.text + (announcement.n % 2 ? "\u00a0" : "") : ""}
    </p>
  );
  return { entry, seconds, stop: stopAndAnnounce, isPending, container, liveRegion };
}

/** Desktop top bar, inside the reserved w-44 slot. */
export function ShellTimer() {
  const { t } = useLingui();
  const { entry, seconds, stop, isPending, container, liveRegion } = useShellTimer();
  if (!entry) return liveRegion;
  return (
    <>
      {liveRegion}
      <div
        ref={container}
        role="group"
        aria-label={t`Running timer`}
        className="flex h-10 w-44 items-center gap-1 rounded-lg border bg-card ps-2.5 pe-0.5"
      >
        <div className="grid min-w-0 flex-1 leading-tight">
          <Link
            to="/tasks/$taskId"
            params={{ taskId: entry.task_id }}
            title={entry.task_title}
            className="truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            {entry.task_title}
          </Link>
          <ElapsedClock seconds={seconds} className="text-sm font-semibold" />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t`Stop timer`}
          aria-disabled={isPending || undefined}
          onClick={stop}
        >
          <SquareIcon aria-hidden="true" className="fill-current" />
        </Button>
      </div>
    </>
  );
}

/** Phone strip above the bottom nav (the strip is pointer-events-none; content re-enables). */
export function TimerBar() {
  const { t } = useLingui();
  const { entry, seconds, stop, isPending, container, liveRegion } = useShellTimer();
  if (!entry) return liveRegion;
  return (
    <>
      {liveRegion}
      {/* A region landmark (rendered only while running): the strip sits outside <main>/<nav>. */}
      <div
        ref={container}
        role="region"
        aria-label={t`Running timer`}
        data-timer-running=""
        className="pointer-events-auto flex h-full items-center gap-3 border-t bg-card ps-4 pe-2"
      >
        <TimerIcon aria-hidden="true" className="size-4 shrink-0 text-tone-text" />
        <Link
          to="/tasks/$taskId"
          params={{ taskId: entry.task_id }}
          className="min-w-0 flex-1 truncate text-sm font-medium"
        >
          {entry.task_title}
        </Link>
        <ElapsedClock seconds={seconds} className="text-end text-sm font-semibold" />
        <Button
          type="button"
          variant="outline"
          aria-disabled={isPending || undefined}
          onClick={stop}
        >
          <SquareIcon aria-hidden="true" data-icon="inline-start" className="fill-current" />
          {t`Stop timer`}
        </Button>
      </div>
    </>
  );
}

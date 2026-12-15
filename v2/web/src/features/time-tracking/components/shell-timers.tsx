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

const INAUDIBLE_SUFFIX_TO_REPEAT_IDENTICAL_ANNOUNCEMENT = "\u00a0";

function moveFocusToMainBeforeOptimisticStopUnmountsDisplay(display: HTMLDivElement | null) {
  if (display?.contains(document.activeElement)) {
    document.getElementById("main")?.focus({ preventScroll: true });
  }
}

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
    moveFocusToMainBeforeOptimisticStopUnmountsDisplay(container.current);
    stop();
    setAnnouncement((prev) => ({ text: t`Timer stopped`, n: prev.n + 1 }));
  };
  const liveRegion = (
    <p role="status" className="sr-only">
      {announcement.text
        ? announcement.text +
          (announcement.n % 2 ? INAUDIBLE_SUFFIX_TO_REPEAT_IDENTICAL_ANNOUNCEMENT : "")
        : ""}
    </p>
  );
  return { entry, seconds, stop: stopAndAnnounce, isPending, container, liveRegion };
}

export function SidebarTimer() {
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
        data-sidebar-timer=""
        className="mb-3 flex items-center gap-1 rounded-lg border border-sidebar-border p-1 text-sidebar-foreground md:max-lg:flex-col md:max-lg:gap-0.5"
      >
        <Link
          to="/tasks/$taskId"
          params={{ taskId: entry.task_id }}
          title={entry.task_title}
          className="press flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground md:max-lg:min-h-8 md:max-lg:flex-none md:max-lg:justify-center"
        >
          <TimerIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-sidebar-active-foreground"
          />
          <span
            data-sidebar-wide-only=""
            className="grid min-w-0 flex-1 leading-tight md:max-lg:sr-only"
          >
            <span className="truncate text-xs">{entry.task_title}</span>
            <ElapsedClock
              seconds={seconds}
              className="text-sm font-semibold text-sidebar-active-foreground"
            />
          </span>
        </Link>
        <span data-sidebar-rail-only="" className="hidden md:max-lg:block" aria-hidden="true">
          <ElapsedClock
            seconds={seconds}
            className="w-auto text-[0.625rem] font-semibold text-sidebar-active-foreground"
          />
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t`Stop timer`}
          aria-disabled={isPending || undefined}
          onClick={stop}
          className="shrink-0 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        >
          <SquareIcon aria-hidden="true" className="fill-current" />
        </Button>
      </div>
    </>
  );
}

export function TimerBar() {
  const { t } = useLingui();
  const { entry, seconds, stop, isPending, container, liveRegion } = useShellTimer();
  if (!entry) return liveRegion;
  return (
    <>
      {liveRegion}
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

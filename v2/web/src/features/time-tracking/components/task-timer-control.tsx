// Timer control in the task's status card (J-S3), lazy chunk loaded by task-timer-slot.tsx.
// Start follows `permissions.can_track_time` and the project status; the API decides (403
// timer_not_assignee, 409 task_closed/project_closed are shown as messages). When the caller's
// timer runs on another task, "Switch" stops it and starts this one (two actions, two keys).
// Start, Stop and Switch are ONE stable button whose label and handler change, so keyboard focus
// stays on it after the action (it never falls to <body>); the change is announced politely.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { PlayIcon, SquareIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { isProblem } from "@/api/client";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { problemMessage } from "@/api/problem-messages";
import { useSession } from "@/app/session";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ElapsedClock } from "@/features/time-tracking/components/elapsed-text";
import { TaskTimeLog } from "@/features/time-tracking/components/task-time-log";
import { useElapsedSeconds } from "@/features/time-tracking/lib/elapsed";
import { canStartTimer, timerBlockReason } from "@/features/time-tracking/lib/trackable";
import { useStartTaskTimer, useStopActiveTimer } from "@/features/time-tracking/mutations";
import { useActiveTimer } from "@/features/time-tracking/queries";

/**
 * Polite announcement tied to the timer state it describes (running here or not): when the state
 * changes elsewhere (shell Stop, another tab), the stale text is dropped instead of lingering.
 */
function useAnnouncement(running: boolean) {
  const [state, setState] = useState({ text: "", n: 0, running });
  const announce = (text: string, nowRunning: boolean) =>
    setState((prev) => ({ text, n: prev.n + 1, running: nowRunning }));
  // A trailing no-break space on every other message changes the text node without changing it
  // audibly, so screen readers announce an identical message again.
  const text =
    state.text && state.running === running ? state.text + (state.n % 2 ? "\u00a0" : "") : "";
  return [text, announce] as const;
}

/**
 * `all`: the button row and the time log (the Time card from lg). Below lg the task page splits
 * them (F-r7-015): `control` (button row, state, announcement) under the key facts, `log` in the
 * Time card lower down. Only one `control` renders at a time, so there is one Start/Stop.
 */
export type TaskTimerPart = "all" | "control" | "log";

export default function TaskTimerControl({
  task,
  onStarted,
  part = "all",
}: {
  task: TaskDetail;
  part?: TaskTimerPart | undefined;
  /**
   * Called after a timer started on this task (Start or Switch). Resolves to an extra sentence for
   * the announcement (e.g. the task moved to In progress), or null.
   */
  onStarted?: (() => Promise<string | null>) | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { me } = useSession();
  const { entry, offsetMs } = useActiveTimer();
  const seconds = useElapsedSeconds(entry, offsetMs);
  const stopper = useStopActiveTimer();
  const starter = useStartTaskTimer(task.id);
  const [error, setError] = useState<unknown>(null);
  const isAssignee = me !== null && task.assignee_id === me.user.id;
  const runningHere = entry?.task_id === task.id ? entry : null;
  const [announcement, announce] = useAnnouncement(runningHere !== null);
  const runningElsewhere = entry && !runningHere ? entry : null;
  const canStart = canStartTimer(task);
  const blocked = timerBlockReason(task);
  const busy = stopper.isPending || starter.isPending;

  // A promise chain, not try/catch: the React Compiler skips conditionals inside try/catch.
  const run = (action: () => Promise<unknown>, done: string, started: boolean) => {
    if (busy) return;
    setError(null);
    const after = started ? onStarted : undefined;
    void action()
      .then(() => (after ? after() : null))
      // `onStarted` returns its own whole message (e.g. with the new status) instead of `done`.
      .then((replacement) => announce(replacement ?? done, started))
      .catch((e: unknown) => {
        // 409 timer_already_running: the active query was refetched (onSettled), so the
        // "running on another task" state with the Switch label replaces Start.
        if (!isProblem(e, "timer_already_running")) setError(e);
      });
  };
  const start = () => run(starter.startAsync, t`Timer started`, true);
  const switchHere = () =>
    run(
      async () => {
        await stopper.stopAsync();
        await starter.startAsync();
      },
      t`Timer switched to this task`,
      true,
    );
  const stop = () => run(stopper.stopAsync, t`Timer stopped`, false);

  if (!runningHere && !isAssignee && !canStart) return null;

  let info: ReactNode = null;
  let action: { label: string; icon: ReactNode; onClick: () => void } | null = null;
  if (runningHere) {
    info = (
      <p className="grid text-sm">
        <span className="text-muted-foreground">
          <Trans>Timer running</Trans>
        </span>
        <ElapsedClock seconds={seconds} className="text-lg font-semibold" />
      </p>
    );
    action = {
      label: t`Stop timer`,
      icon: <SquareIcon aria-hidden="true" data-icon="inline-start" className="fill-current" />,
      onClick: stop,
    };
  } else if (canStart && runningElsewhere) {
    info = (
      <p className="basis-full text-sm text-muted-foreground">
        <Trans>
          Your timer is running on{" "}
          <Link
            to="/tasks/$taskId"
            params={{ taskId: runningElsewhere.task_id }}
            dir="auto"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            {runningElsewhere.task_title}
          </Link>
          .
        </Trans>
      </p>
    );
    action = {
      label: t`Stop the other timer and start this one`,
      icon: <PlayIcon aria-hidden="true" data-icon="inline-start" />,
      onClick: switchHere,
    };
  } else if (canStart) {
    action = {
      label: t`Start timer`,
      icon: <PlayIcon aria-hidden="true" data-icon="inline-start" />,
      onClick: start,
    };
  }

  const showsLog = isAssignee || canStart || runningHere !== null;
  if (part === "log") return showsLog ? <TaskTimeLog taskId={task.id} /> : null;

  return (
    <div className={part === "all" ? "grid gap-3 border-t pt-4" : "grid gap-2"}>
      {action ? (
        // min-h-12 = the running row (label + clock): starting/stopping does not shift the card.
        // The button keeps its position in the tree in every state, so React keeps the same DOM
        // element (and focus) when its label changes.
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-2">
          {info}
          <Button
            type="button"
            variant="outline"
            className="w-fit max-w-full"
            aria-disabled={busy || undefined}
            onClick={action.onClick}
          >
            {action.icon}
            <span className="truncate">{action.label}</span>
          </Button>
        </div>
      ) : isAssignee && blocked === "project_closed" ? (
        <p className="text-sm text-muted-foreground">{t`Project closed · Time can’t be tracked`}</p>
      ) : isAssignee && blocked === "task_closed" ? (
        <p className="text-sm text-muted-foreground">{t`Task closed · Time can’t be tracked`}</p>
      ) : null}
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{i18n._(problemMessage(error))}</AlertDescription>
        </Alert>
      ) : null}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {part === "all" && showsLog ? <TaskTimeLog taskId={task.id} /> : null}
    </div>
  );
}

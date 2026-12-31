import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { PlayIcon, SquareIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { isProblem } from "@/api/client";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { problemMessage, reloadProblemTitle } from "@/api/problem-messages";
import { useSession } from "@/app/session";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ElapsedClock } from "@/features/time-tracking/components/elapsed-text";
import { TaskTimeLog } from "@/features/time-tracking/components/task-time-log";
import { useElapsedSeconds } from "@/features/time-tracking/lib/elapsed";
import { canStartTimer, timerBlockReason } from "@/features/time-tracking/lib/trackable";
import { useStartTaskTimer, useStopActiveTimer } from "@/features/time-tracking/mutations";
import { useActiveTimer } from "@/features/time-tracking/queries";
import { ReloadButton } from "@/shared/async/reload-button";

const INAUDIBLE_SUFFIX_TO_REPEAT_IDENTICAL_ANNOUNCEMENT = "\u00a0";

function useAnnouncementDroppedWhenTimerStateChanges(running: boolean) {
  const [state, setState] = useState({ text: "", n: 0, running });
  const announce = (text: string, nowRunning: boolean) =>
    setState((prev) => ({ text, n: prev.n + 1, running: nowRunning }));
  const text =
    state.text && state.running === running
      ? state.text + (state.n % 2 ? INAUDIBLE_SUFFIX_TO_REPEAT_IDENTICAL_ANNOUNCEMENT : "")
      : "";
  return [text, announce] as const;
}

export type TaskTimerPart = "all" | "control" | "log";

export default function TaskTimerControl({
  task,
  onStarted,
  part = "all",
}: {
  task: TaskDetail;
  part?: TaskTimerPart | undefined;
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
  const isAssignee = me !== null && task.assignees.some((a) => a.id === me.user.id);
  const runningHere = entry?.task_id === task.id ? entry : null;
  const [announcement, announce] = useAnnouncementDroppedWhenTimerStateChanges(
    runningHere !== null,
  );
  const runningElsewhere = entry && !runningHere ? entry : null;
  const canStart = canStartTimer(task);
  const blocked = timerBlockReason(task);
  const busy = stopper.isPending || starter.isPending;

  const runAsPromiseChainForReactCompiler = (
    action: () => Promise<unknown>,
    done: string,
    started: boolean,
  ) => {
    if (busy) return;
    setError(null);
    const after = started ? onStarted : undefined;
    void action()
      .then(() => (after ? after() : null))
      .then((replacement) => announce(replacement ?? done, started))
      .catch((e: unknown) => {
        if (!isProblem(e, "timer_already_running")) setError(e);
      });
  };
  const start = () => runAsPromiseChainForReactCompiler(starter.startAsync, t`Timer started`, true);
  const switchHere = () =>
    runAsPromiseChainForReactCompiler(
      async () => {
        await stopper.stopAsync();
        await starter.startAsync();
      },
      t`Timer switched to this task`,
      true,
    );
  const stop = () => runAsPromiseChainForReactCompiler(stopper.stopAsync, t`Timer stopped`, false);

  if (!runningHere && !isAssignee && !canStart) return null;
  const reloadTitle = error ? reloadProblemTitle(error) : undefined;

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
    const title = runningElsewhere.task_title || t`Task unavailable`;
    info = (
      <p className="basis-full text-sm text-muted-foreground">
        <Trans>
          Timer running on{" "}
          <Link
            to="/tasks/$taskId"
            params={{ taskId: runningElsewhere.task_id }}
            dir="auto"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            {title}
          </Link>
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
          <AlertDescription className="grid gap-2">
            {i18n._(reloadTitle ?? problemMessage(error))}
            {reloadTitle ? <ReloadButton /> : null}
          </AlertDescription>
        </Alert>
      ) : null}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {part === "all" && showsLog ? <TaskTimeLog taskId={task.id} /> : null}
    </div>
  );
}

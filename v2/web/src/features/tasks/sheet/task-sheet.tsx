import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ExternalLinkIcon } from "lucide-react";
import { useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { TaskDetailBody } from "@/features/tasks/components/task-detail-body";
import { useTask } from "@/features/tasks/queries";
import { useTaskSheet } from "@/features/tasks/sheet/use-task-sheet";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { SideSheet } from "@/shared/overlays/side-sheet";

function TaskSheetContent({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  const query = useTask(taskId);
  return (
    <div
      data-slot="task-sheet-body"
      className="grid min-h-0 flex-1 grid-cols-1 content-start gap-4 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]"
    >
      <Link
        to="/tasks/$taskId"
        params={{ taskId }}
        className={buttonVariants({
          variant: "link",
          size: "sm",
          className: "-ms-2.5 w-fit pointer-coarse:h-11",
        })}
      >
        <ExternalLinkIcon aria-hidden="true" data-icon="inline-start" />
        {t`Open full page`}
      </Link>
      {query.data ? (
        <TaskDetailBody key={query.data.id} task={query.data} />
      ) : query.isError ? (
        <ErrorState
          error={query.error}
          title={t`Task couldn’t be loaded`}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <LoadingStatus />
      )}
    </div>
  );
}

function TaskSheetTitle({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  const query = useTask(taskId);
  const title = query.data?.title;
  return (
    <span title={title} className="line-clamp-3 [overflow-wrap:anywhere]">
      {title ?? t`Task`}
    </span>
  );
}

export function TaskSheet() {
  const { taskId, close } = useTaskSheet();
  const [shownId, setShownId] = useState(taskId);
  if (taskId && taskId !== shownId) setShownId(taskId);
  if (!shownId) return null;
  return (
    <SideSheet
      open={taskId !== undefined}
      onClose={close}
      title={<TaskSheetTitle taskId={shownId} />}
      className="data-[side=right]:sm:max-w-2xl"
    >
      <TaskSheetContent taskId={shownId} />
    </SideSheet>
  );
}

export default TaskSheet;

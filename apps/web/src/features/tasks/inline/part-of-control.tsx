import { useLingui } from "@lingui/react/macro";
import { Suspense, useRef } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { partOfAccess, partOfChanges, taskParentOf } from "@/features/tasks/edit-model";
import { InlineTrigger, LockedValue, useLockText } from "@/features/tasks/inline/inline-trigger";
import { preloadTaskParentPopup, TaskParentPopup } from "@/features/tasks/inline/lazy-popups";
import { useDirectSave, useFieldSaving } from "@/features/tasks/inline/use-direct-save";
import { useOpenedTask } from "@/features/tasks/inline/use-opened-task";
import { TaskParent } from "@/shared/display/task-parent";

export function showsPartOf(task: TaskDetail): boolean {
  return taskParentOf(task).kind !== "standalone" || partOfAccess(task).open;
}

export function PartOfControl({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const access = partOfAccess(task);
  const onlyPartOfLocked = access.lock === "subtask" || access.lock === "year_closed";
  const lockText = useLockText(onlyPartOfLocked ? access.lock : null);
  const saving = useFieldSaving(task.id, ["project_id", "kpi_id"]);
  const save = useDirectSave(task.id);
  const popup = useOpenedTask(task, saving !== "idle");
  const ref = useRef<HTMLButtonElement>(null);
  const label = t`KPI or project`;
  const parent = taskParentOf(task);
  const linked = parent.kind !== "standalone";
  const value = linked ? (
    <TaskParent context={task.context} compact wrapName className="flex-1" />
  ) : null;
  if (!access.open && !popup.open) {
    return (
      <>
        <LockedValue reason={access.lock}>{value}</LockedValue>
        {lockText ? (
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{lockText}</p>
        ) : null}
      </>
    );
  }
  return (
    <div className="flex w-full max-w-full min-w-0 items-start">
      {value}
      <InlineTrigger
        ref={ref}
        prefix={label}
        saving={saving}
        inFacts
        className={linked ? "shrink-0 pointer-coarse:min-w-11" : "-ms-1"}
        aria-haspopup="dialog"
        aria-expanded={popup.open}
        onPointerEnter={preloadTaskParentPopup}
        onFocus={preloadTaskParentPopup}
        onClick={popup.toggle}
        data-task-part-of-control={linked ? "linked" : ""}
      >
        {linked ? (
          <span className="sr-only">{parent.name}</span>
        ) : (
          <span className="text-muted-foreground">{t`None`}</span>
        )}
      </InlineTrigger>
      {popup.mounted ? (
        <Suspense fallback={null}>
          <TaskParentPopup
            key={popup.opening}
            open={popup.open}
            onOpenChange={popup.setOpen}
            title={label}
            divisionId={popup.opened.division_id}
            value={taskParentOf(popup.opened)}
            onPick={(next) => {
              const changes = partOfChanges(popup.opened, next);
              if (changes) void save(popup.opened, changes);
            }}
            triggerRef={ref}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

import { Suspense, useRef, type ReactNode } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { taskFieldAccess } from "@/features/tasks/edit-model";
import { InlineTrigger, LockedValue } from "@/features/tasks/inline/inline-trigger";
import { DatePopup, preloadDatePopup } from "@/features/tasks/inline/lazy-popups";
import { useDirectSave, useFieldSaving } from "@/features/tasks/inline/use-direct-save";
import { useOpenedTask } from "@/features/tasks/inline/use-opened-task";

export function DateControl({
  task,
  field,
  label,
  children,
}: {
  task: TaskDetail;
  field: "start_date" | "due_date";
  label: string;
  children: ReactNode;
}) {
  const access = taskFieldAccess(task);
  const saving = useFieldSaving(task.id, [field]);
  const save = useDirectSave(task.id);
  const popup = useOpenedTask(task, saving !== "idle");
  const ref = useRef<HTMLButtonElement>(null);
  if (!access.fields && !popup.open) {
    return <LockedValue reason={access.fieldsLock}>{children}</LockedValue>;
  }
  const choose = (next: string | null) => {
    popup.setOpen(false);
    if (next !== popup.opened[field]) void save(popup.opened, { [field]: next });
  };
  return (
    <>
      <InlineTrigger
        ref={ref}
        prefix={label}
        saving={saving}
        inFacts
        className="-ms-1"
        aria-haspopup="dialog"
        aria-expanded={popup.open}
        onPointerEnter={preloadDatePopup}
        onFocus={preloadDatePopup}
        onClick={popup.toggle}
        data-task-date-control={field}
      >
        {children}
      </InlineTrigger>
      {popup.mounted ? (
        <Suspense fallback={null}>
          <DatePopup
            key={popup.opening}
            open={popup.open}
            onOpenChange={popup.setOpen}
            title={label}
            value={popup.opened[field] ?? ""}
            onSelect={choose}
            onClear={() => choose(null)}
            anchorRef={ref}
            triggerRef={ref}
          />
        </Suspense>
      ) : null}
    </>
  );
}

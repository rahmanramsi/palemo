import { useLingui } from "@lingui/react/macro";
import { Suspense, useRef } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { taskFieldAccess } from "@/features/tasks/edit-model";
import { InlineTrigger, LockedValue } from "@/features/tasks/inline/inline-trigger";
import { preloadPeopleList } from "@/features/tasks/inline/lazy-popups";
import { PicList } from "@/features/tasks/inline/pic-list";
import { useDirectSave, useFieldSaving } from "@/features/tasks/inline/use-direct-save";
import { useOpenedTask } from "@/features/tasks/inline/use-opened-task";
import { orderedPics, PicAvatars } from "@/shared/display/pic-avatars";
import { cn } from "@/shared/lib/utils";

export function PicControl({ task, bare = false }: { task: TaskDetail; bare?: boolean }) {
  const { t } = useLingui();
  const access = taskFieldAccess(task);
  const saving = useFieldSaving(task.id, ["assignee_id", "assignee_ids"]);
  const save = useDirectSave(task.id);
  const popup = useOpenedTask(task, saving !== "idle");
  const ref = useRef<HTMLButtonElement>(null);
  const people = orderedPics(task.assignees);
  const names = people.map((p) => p.name).join(", ");
  const value =
    people.length > 0 ? (
      <PicAvatars people={people} className="text-foreground" withName />
    ) : (
      t`No PIC`
    );

  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1.5",
        access.fields && (bare || people.length === 0) && "-ms-1",
      )}
    >
      {people.length > 0 && !bare ? <span className="shrink-0">{t`PIC`}</span> : null}
      {access.fields ? (
        <InlineTrigger
          ref={ref}
          label={people.length > 0 ? t`PIC: ${names}` : t`No PIC`}
          saving={saving}
          inFacts={bare}
          aria-haspopup="dialog"
          aria-expanded={popup.open}
          onPointerEnter={preloadPeopleList}
          onFocus={preloadPeopleList}
          onClick={popup.toggle}
          data-task-pic-control=""
        >
          {value}
        </InlineTrigger>
      ) : (
        <LockedValue
          reason={access.fieldsLock}
          details={people.map((p) => (
            <bdi key={p.id}>{p.name}</bdi>
          ))}
        >
          {access.fieldsLock ? (
            <span className="inline-flex max-w-full min-w-0 *:pointer-events-none">{value}</span>
          ) : (
            value
          )}
        </LockedValue>
      )}
      {popup.mounted ? (
        <Suspense fallback={null}>
          <PicList
            key={popup.opening}
            task={popup.opened}
            title={t`PIC`}
            open={popup.open}
            onOpenChange={popup.setOpen}
            onSave={(changes) => void save(popup.opened, changes)}
            triggerRef={ref}
          />
        </Suspense>
      ) : null}
    </span>
  );
}

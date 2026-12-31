import { useLingui } from "@lingui/react/macro";
import type { RefObject } from "react";

import type { Task } from "@/api/generated/model/task";
import { picsWithSupporting } from "@/features/tasks/edit-model";
import { PeopleListPopup } from "@/features/tasks/inline/lazy-popups";
import type { TaskChanges } from "@/features/tasks/mutations";
import { orderedPics } from "@/shared/display/pic-avatars";
import { PIC_MAX } from "@/shared/tasks/schema";

export function PicList({
  task,
  title,
  open,
  onOpenChange,
  onSave,
  triggerRef,
}: {
  task: Pick<Task, "assignees" | "division_id">;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (changes: TaskChanges) => void;
  triggerRef: RefObject<HTMLElement | null>;
}) {
  const { t } = useLingui();
  const [primary, ...supporting] = orderedPics(task.assignees);
  const label = t`Supporting PICs`;
  return (
    <PeopleListPopup
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      divisionId={task.division_id}
      topOption={t`No PIC`}
      showOpenTasks
      value={primary ?? null}
      onPick={(person) => {
        if (person?.id !== primary?.id) onSave({ assignee_id: person?.id ?? null });
      }}
      several={
        primary
          ? {
              label,
              title: label,
              value: supporting,
              hidden: [primary.id],
              counted: 1,
              max: PIC_MAX,
              onSave: (people) => onSave({ assignee_ids: picsWithSupporting(task, people) }),
            }
          : undefined
      }
      triggerRef={triggerRef}
    />
  );
}

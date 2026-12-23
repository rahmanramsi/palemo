import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type RefObject } from "react";

import type { Task } from "@/api/generated/model/task";
import { invalidateTaskLists } from "@/features/projects/queries";
import { PicList } from "@/features/tasks/inline/pic-list";
import { useDirectSave } from "@/features/tasks/inline/use-direct-save";

export default function ProjectTaskAssigneeEditor({
  task,
  anchor,
  onDone,
}: {
  task: Task;
  anchor: RefObject<HTMLElement | null>;
  onDone: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const [opened] = useState(task);
  const save = useDirectSave(task.id, () => invalidateTaskLists(queryClient));
  const title = task.title;
  return (
    <PicList
      task={opened}
      title={t`Primary PIC of ${title}`}
      open
      onOpenChange={(open) => {
        if (!open) onDone();
      }}
      onSave={(changes) => void save(opened, changes)}
      triggerRef={anchor}
    />
  );
}

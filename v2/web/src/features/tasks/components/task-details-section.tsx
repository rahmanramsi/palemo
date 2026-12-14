// Description (plain text, never HTML) of the task page. Title, description and priority are edited
// in one dialog opened from the header's "More" menu (F-after-053: one edit entry point).
import { useLingui } from "@lingui/react/macro";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { DetailSection } from "@/shared/detail/detail-page";

export function TaskDetailsSection({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  return (
    <DetailSection id="task-details-heading" title={t`Description`}>
      {task.description ? (
        <p className="max-w-[65ch] text-sm [overflow-wrap:anywhere] whitespace-pre-line">
          {task.description}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{t`No description`}</p>
      )}
    </DetailSection>
  );
}

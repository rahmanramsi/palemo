import { useLingui } from "@lingui/react/macro";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { DetailSection } from "@/shared/detail/detail-page";
import { LazySafeMarkdown } from "@/shared/lib/lazy-safe-markdown";

function estimatedLines(text: string): number {
  return Math.min(6, Math.max(1, text.split("\n").length, Math.ceil(text.length / 80)));
}

export function TaskDetailsSection({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  return (
    <DetailSection id="task-details-heading" title={t`Description`}>
      {task.description ? (
        <LazySafeMarkdown
          className="max-w-[65ch] [overflow-wrap:anywhere]"
          fallbackLines={estimatedLines(task.description)}
        >
          {task.description}
        </LazySafeMarkdown>
      ) : (
        <p className="text-sm text-muted-foreground">{t`No description`}</p>
      )}
    </DetailSection>
  );
}

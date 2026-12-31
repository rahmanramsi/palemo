import { useLingui } from "@lingui/react/macro";
import { RotateCcwIcon } from "lucide-react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ReviewNote } from "@/features/reviews/components/review-note";
import { PersonTime } from "@/shared/display/person-time";

export function TaskRevisionNotice({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  if (!task.revision_requested) return null;
  const latest = task.reviews.find((r) => r.status === "revision_requested");
  return (
    <Alert role="note">
      <RotateCcwIcon aria-hidden="true" />
      <AlertTitle>{t`Revision requested`}</AlertTitle>
      <AlertDescription className="grid gap-1">
        <PersonTime name={latest?.decided_by?.name} at={latest?.decided_at} />
        <ReviewNote text={latest?.decision_notes ?? t`No note`} className="text-foreground" />
      </AlertDescription>
    </Alert>
  );
}

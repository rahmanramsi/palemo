import { useLingui } from "@lingui/react/macro";

import type { WorkViewId } from "@/features/tasks/work-views/model";

export function useWorkViewLabels(): Record<WorkViewId, string> {
  const { t } = useLingui();
  return { all: t`All tasks`, assigned: t`Assigned to me`, followed: t`Followed` };
}

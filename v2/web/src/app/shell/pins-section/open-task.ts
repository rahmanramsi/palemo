import { useLocation } from "@tanstack/react-router";

import { openTaskRefOf } from "@/app/shell/pins-section/model";
import { isTaskId, useTaskIdFromKey } from "@/features/tasks/queries";

export function useOpenTaskId(divisionId: string): string | null {
  const ref = useLocation({
    select: (location) =>
      openTaskRefOf(location.pathname, location.search as Record<string, unknown>),
  });
  const byKey = useTaskIdFromKey(ref ?? "", ref && !isTaskId(ref) ? divisionId : null);
  if (!ref) return null;
  return isTaskId(ref) ? ref.toLowerCase() : (byKey.data?.toLowerCase() ?? null);
}

import { useIsFetching } from "@tanstack/react-query";
import { useState } from "react";

import { unreadCountQueryKey } from "@/api/me-unread-count";
import { usePins } from "@/app/shell/pins-section/queries";
import { useWorkSectionCollapsed, type WorkSectionScope } from "@/app/shell/section-storage";
import { useInboxPreview } from "@/features/collaboration/queries";

export interface FirstLoad {
  status: "pending" | "error" | "success";
  fetchStatus: "fetching" | "paused" | "idle";
  failureCount: number;
}

export function firstLoadSettled(load: FirstLoad): boolean {
  return load.status !== "pending" || load.failureCount > 0 || load.fetchStatus === "paused";
}

export function useWorkPanelReady(scope: WorkSectionScope): boolean {
  const pins = usePins(scope.divisionId);
  const inbox = useInboxPreview(true);
  const inboxCollapsed = useWorkSectionCollapsed(scope, "inbox");
  const unreadLoading = useIsFetching({
    queryKey: unreadCountQueryKey({ division_id: scope.divisionId }),
    predicate: ({ state }) => state.status === "pending" && state.fetchFailureCount === 0,
  });
  const settled =
    firstLoadSettled(pins) && (inboxCollapsed || firstLoadSettled(inbox)) && unreadLoading === 0;
  const [ready, setReady] = useState(settled);
  if (settled && !ready) setReady(true);
  return ready;
}

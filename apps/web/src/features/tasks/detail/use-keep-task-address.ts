import { useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef } from "react";

import { useActiveDivisionId } from "@/app/active-division";
import { useSession } from "@/app/session";
import { recentPageIdentity } from "@/app/shell/recent-pages/model";
import { forgetRecentPages } from "@/app/shell/recent-pages/store";
import { isTaskId } from "@/features/tasks/queries";

export function useKeepTaskAddress(param: string, taskId: string) {
  const navigate = useNavigate({ from: "/tasks/$taskId" });
  const { me } = useSession();
  const divisionId = useActiveDivisionId();
  const replaced = useRef<string | null>(null);
  const forgetNumber = useEffectEvent((number: string) => {
    if (!me) return;
    const page = { route: "/_app/tasks/$taskId", params: { taskId: number } };
    forgetRecentPages({ tenantId: me.tenant.id, userId: me.user.id, divisionId }, [
      recentPageIdentity(page),
    ]);
  });
  useEffect(() => {
    if (isTaskId(param)) {
      if (replaced.current) forgetNumber(replaced.current);
      replaced.current = null;
      return;
    }
    if (!isTaskId(taskId)) return;
    replaced.current = param;
    void navigate({
      to: "/tasks/$taskId",
      params: { taskId },
      search: true,
      hash: true,
      state: true,
      replace: true,
      resetScroll: false,
      ignoreBlocker: true,
    });
  }, [navigate, param, taskId]);
}

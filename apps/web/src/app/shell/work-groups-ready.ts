import { useState } from "react";

import { usePins } from "@/app/shell/pins-section/queries";

export interface FirstLoad {
  status: "pending" | "error" | "success";
  fetchStatus: "fetching" | "paused" | "idle";
  failureCount: number;
}

export function firstLoadSettled(load: FirstLoad): boolean {
  return load.status !== "pending" || load.failureCount > 0 || load.fetchStatus === "paused";
}

export function useWorkGroupsReady(divisionId: string): boolean {
  const settled = firstLoadSettled(usePins(divisionId));
  const [ready, setReady] = useState(settled);
  if (settled && !ready) setReady(true);
  return ready;
}

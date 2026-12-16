import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";

import { useSession } from "@/app/session";
import {
  connectRealtime,
  getRealtimeStatus,
  subscribeRealtimeStatus,
  type RealtimeStatus,
} from "@/app/realtime/stream";

export function useRealtimeConnection(): void {
  const queryClient = useQueryClient();
  const signedIn = useSession().status === "ready";
  useEffect(() => (signedIn ? connectRealtime(queryClient) : undefined), [queryClient, signedIn]);
}

export function useRealtimeStatus(): RealtimeStatus {
  return useSyncExternalStore(subscribeRealtimeStatus, getRealtimeStatus, () => "off");
}

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { useSession } from "@/app/session";
import { connectRealtime } from "@/app/realtime/stream";

export function useRealtimeConnection(): void {
  const queryClient = useQueryClient();
  const signedIn = useSession().status === "ready";
  useEffect(() => (signedIn ? connectRealtime(queryClient) : undefined), [queryClient, signedIn]);
}

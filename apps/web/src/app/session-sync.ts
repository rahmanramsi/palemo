import type { QueryClient } from "@tanstack/react-query";

import { meQueryOptions } from "@/app/session";
import { resetSessionCache } from "@/app/session-cache";
import type { router as appRouter } from "@/app/router";

const CHANNEL = "palemo-session";
type SignedOutScope = "this_device" | "all_devices";
type SessionMessage = { type: "signed-out"; scope: SignedOutScope; idp?: "ecopa" };

const RECHECK_MIN_INTERVAL_MS = 5_000;

let channel: BroadcastChannel | null = null;
let installed = false;

export function broadcastSignedOut(scope: SignedOutScope, viaEcopa: boolean): void {
  if (typeof BroadcastChannel === "undefined") return;
  const senderNotEchoedToOwnListener = channel ?? new BroadcastChannel(CHANNEL);
  try {
    senderNotEchoedToOwnListener.postMessage({
      type: "signed-out",
      scope,
      ...(viaEcopa ? { idp: "ecopa" as const } : {}),
    } satisfies SessionMessage);
  } catch {
  } finally {
    if (senderNotEchoedToOwnListener !== channel) senderNotEchoedToOwnListener.close();
  }
}

function onSignedOutPage(router: typeof appRouter): boolean {
  const path = router.state.location.pathname;
  return path === "/login" || path.startsWith("/onboarding/");
}

export function installSessionSync(queryClient: QueryClient, router: typeof appRouter): void {
  if (installed) return;
  installed = true;
  const signedIn = () =>
    !onSignedOutPage(router) && queryClient.getQueryData(meQueryOptions.queryKey) !== undefined;

  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data as Partial<SessionMessage> | null;
      if (data?.type !== "signed-out" || !signedIn()) return;
      const redirect = router.state.location.href;
      const scope: SignedOutScope = data.scope === "all_devices" ? "all_devices" : "this_device";
      const idp = data.idp === "ecopa" ? { idp: "ecopa" as const } : {};
      void router
        .navigate({ to: "/login", search: { signed_out: scope, ...idp, redirect }, replace: true })
        .then(() => resetSessionCache(queryClient));
    };
  }

  let lastCheck = 0;
  const recheck = () => {
    if (document.visibilityState !== "visible" || !signedIn()) return;
    const now = Date.now();
    if (now - lastCheck < RECHECK_MIN_INTERVAL_MS) return;
    lastCheck = now;
    void queryClient.refetchQueries({ queryKey: meQueryOptions.queryKey, exact: true });
  };
  window.addEventListener("focus", recheck);
  document.addEventListener("visibilitychange", recheck);
}

// Keeps open tabs in step with the server session (W9, ECOPA.md §8). Lazy: installed once by the
// account menu chunk (user-menu.tsx), which every signed-in shell mounts; never in the entry.
// - BroadcastChannel "palemo-session": after a sign-out in one tab, the other tabs leave at once.
//   The message is only an event type plus the sign-out scope and an "ecopa" hint (no ids, no user
//   data), so the other tabs show the same notice ("all devices", "Also sign out of Ecopa").
// - A session revoked elsewhere (back-channel logout from Ecopa, "sign out everywhere" on another
//   device, expiry) is noticed on the next focus/visibility change: /me is re-checked, and its 401
//   goes through the global handler (query-client.ts → router.ts) to /login?error=session_expired.
import type { QueryClient } from "@tanstack/react-query";

import { meQueryOptions } from "@/app/session";
import { resetSessionCache } from "@/app/session-cache";
import type { router as appRouter } from "@/app/router";

const CHANNEL = "palemo-session";
type SignedOutScope = "this_device" | "all_devices";
type SessionMessage = { type: "signed-out"; scope: SignedOutScope; idp?: "ecopa" };

/** At most one /me re-check per this interval (focus and visibility often fire together). */
const RECHECK_MIN_INTERVAL_MS = 5_000;

let channel: BroadcastChannel | null = null;
let installed = false;

/** Tell the other tabs that this browser signed out (call after POST /auth/logout[-all]). */
export function broadcastSignedOut(scope: SignedOutScope, viaEcopa: boolean): void {
  if (typeof BroadcastChannel === "undefined") return;
  // A separate instance would also reach this tab's own listener, so reuse the listener's channel.
  const target = channel ?? new BroadcastChannel(CHANNEL);
  try {
    target.postMessage({
      type: "signed-out",
      scope,
      ...(viaEcopa ? { idp: "ecopa" as const } : {}),
    } satisfies SessionMessage);
  } catch {
    // Channel closed (page unloading): other tabs still re-check /me on focus.
  } finally {
    if (target !== channel) target.close();
  }
}

function onSignedOutPage(router: typeof appRouter): boolean {
  const path = router.state.location.pathname;
  return path === "/login" || path.startsWith("/onboarding/");
}

/** Install the listeners once (idempotent; they stay for the page's lifetime). */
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
      // Validate the payload: only the two known scopes and the one idp hint are ever used.
      const scope: SignedOutScope = data.scope === "all_devices" ? "all_devices" : "this_device";
      const idp = data.idp === "ecopa" ? { idp: "ecopa" as const } : {};
      void router
        .navigate({ to: "/login", search: { signed_out: scope, ...idp, redirect }, replace: true })
        .then(() => resetSessionCache(queryClient));
    };
  }

  let lastCheck = 0;
  const recheck = () => {
    // Only a signed-in tab has something to lose; the login page expects a 401.
    if (document.visibilityState !== "visible" || !signedIn()) return;
    const now = Date.now();
    if (now - lastCheck < RECHECK_MIN_INTERVAL_MS) return;
    lastCheck = now;
    void queryClient.refetchQueries({ queryKey: meQueryOptions.queryKey, exact: true });
  };
  window.addEventListener("focus", recheck);
  document.addEventListener("visibilitychange", recheck);
}

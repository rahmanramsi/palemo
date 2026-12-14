import { useLingui } from "@lingui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { isUnauthenticatedError } from "@/api/client";
import { logout, logoutAll } from "@/api/generated/endpoints/session/session";
import { problemMessage } from "@/api/problem-messages";
import { meQueryOptions } from "@/app/session";
import { resetSessionCache } from "@/app/session-cache";
import { broadcastSignedOut } from "@/app/session-sync";
import { toast } from "@/components/ui/toast-manager";

export type SignOutScope = "this_device" | "all_devices";

/**
 * Sign out of this device (POST /auth/logout) or of every device (POST /auth/logout-all). Then tell
 * the other tabs (BroadcastChannel, event type only), go to /login with a "signed out" notice and
 * drop every cached response, so nothing of the previous user stays in memory. A 401 means the
 * session is already gone, which is the outcome we want. `idp=ecopa` lets the login page offer
 * "Also sign out of Ecopa" (Palemo never calls Ecopa's logout itself, ECOPA.md §6).
 */
export function useSignOut() {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationKey: ["signOut"],
    mutationFn: (scope: SignOutScope) => (scope === "all_devices" ? logoutAll() : logout()),
    onSettled: async (_data, error, scope) => {
      if (error && !isUnauthenticatedError(error)) {
        toast.add({ type: "error", title: i18n._(problemMessage(error)) });
        return;
      }
      const viaEcopa =
        queryClient.getQueryData(meQueryOptions.queryKey)?.identity_provider === "ecopa";
      broadcastSignedOut(scope, viaEcopa);
      await router.navigate({
        to: "/login",
        search: { signed_out: scope, ...(viaEcopa ? { idp: "ecopa" as const } : {}) },
        replace: true,
      });
      await resetSessionCache(queryClient);
    },
  });
}

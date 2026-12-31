import { useLingui } from "@lingui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { isUnauthenticatedError } from "@/api/client";
import { logout, logoutAll } from "@/api/generated/endpoints/session/session";
import { meQueryOptions } from "@/app/session";
import { resetSessionCache } from "@/app/session-cache";
import { broadcastSignedOut } from "@/app/session-sync";
import { showErrorToast } from "@/shared/async/action-error-toast";

export type SignOutScope = "this_device" | "all_devices";

export function useSignOut() {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationKey: ["signOut"],
    mutationFn: (scope: SignOutScope) => (scope === "all_devices" ? logoutAll() : logout()),
    onSettled: async (_data, error, scope) => {
      if (error && !isUnauthenticatedError(error)) {
        showErrorToast(i18n, error);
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

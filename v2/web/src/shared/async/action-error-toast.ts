import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import { isVersionMismatchError } from "@/api/client";
import { problemMessage } from "@/api/problem-messages";
import { toast } from "@/components/ui/toast-manager";

export function useStaleToast() {
  const { t } = useLingui();
  return (reload: () => unknown) => {
    const id = toast.add({
      type: "error",
      title: t`This changed since you opened it.`,
      timeout: 10000,
      actionProps: {
        children: t`Reload`,
        onClick: () => {
          toast.close(id);
          void reload();
        },
      },
    });
  };
}

export function useActionErrorToast() {
  const { i18n } = useLinguiRuntime();
  const showStale = useStaleToast();
  return (error: unknown, reload: () => unknown) => {
    if (isVersionMismatchError(error)) {
      showStale(reload);
      return;
    }
    toast.add({ type: "error", title: i18n._(problemMessage(error)) });
  };
}

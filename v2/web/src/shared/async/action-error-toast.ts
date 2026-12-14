// Error toast for one-click actions outside a form (D-9, W-26, F-r5-036). A 412 (the record changed
// since it was loaded) gets one short sentence that blames no one and a "Reload" action; any other
// error shows its translated problem message. Forms use FormErrorAlert's "Load latest version".
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import { isVersionMismatchError } from "@/api/client";
import { problemMessage } from "@/api/problem-messages";
import { toast } from "@/components/ui/toast-manager";

/** `(error, reload)` → toast; `reload` refetches the record (it is not called automatically). */
export function useActionErrorToast() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  return (error: unknown, reload: () => unknown) => {
    if (isVersionMismatchError(error)) {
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
      return;
    }
    toast.add({ type: "error", title: i18n._(problemMessage(error)) });
  };
}

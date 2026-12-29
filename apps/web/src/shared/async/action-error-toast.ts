import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";

import { isApiError, isVersionMismatchError } from "@/api/client";
import { problemMessage, reloadProblemTitle } from "@/api/problem-messages";
import { toast } from "@/components/ui/toast-manager";

const RELOAD_TOAST_MS = 10000;

function addReloadToast(i18n: I18n, title: string, reload: () => unknown) {
  toast.add({
    type: "error",
    title,
    timeout: RELOAD_TOAST_MS,
    actionProps: { children: i18n._(msg`Reload`), onClick: () => void reload() },
  });
}

export function showErrorToast(i18n: I18n, error: unknown) {
  const reloadTitle = reloadProblemTitle(error);
  if (reloadTitle) addReloadToast(i18n, i18n._(reloadTitle), () => window.location.reload());
  else toast.add({ type: "error", title: i18n._(problemMessage(error)) });
}

export function useStaleToast() {
  const { i18n } = useLingui();
  return (reload: () => unknown) => addReloadToast(i18n, i18n._(msg`The data has changed`), reload);
}

export function useActionErrorToast() {
  const { i18n } = useLingui();
  const showStale = useStaleToast();
  return (error: unknown, reload: () => unknown) => {
    if (isVersionMismatchError(error) || (isApiError(error) && error.code === "conflict")) {
      showStale(reload);
      return;
    }
    showErrorToast(i18n, error);
  };
}

import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { toast } from "@/components/ui/toast-manager";

const EVICTION_TOAST_MS = 10_000;

let open: string | null = null;

export function showEvictionNotice(i18n: I18n, label: string, reopen: () => void) {
  dismissEvictionNotice();
  const id = toast.add({
    type: "info",
    title: i18n._(msg`${label} closed`),
    timeout: EVICTION_TOAST_MS,
    actionProps: {
      children: i18n._(msg`Reopen`),
      onClick: () => {
        open = null;
        reopen();
      },
    },
  });
  open = id;
}

export function dismissEvictionNotice() {
  if (open) toast.close(open);
  open = null;
}

import { useLingui } from "@lingui/react/macro";
import { CopyIcon } from "lucide-react";

import { toast } from "@/components/ui/toast-manager";
import type { DetailAction } from "@/shared/detail/detail-actions";

export function useCopyRecordIdAction(id: string | undefined): DetailAction | null {
  const { t } = useLingui();
  if (!id) return null;
  return {
    id: "copy-record-id",
    label: t`Copy ID`,
    icon: CopyIcon,
    onSelect: () => {
      const clipboard = navigator.clipboard as Clipboard | undefined;
      if (!clipboard) {
        toast.add({ type: "error", title: t`ID not copied` });
        return;
      }
      void clipboard.writeText(id).then(
        () => toast.add({ type: "success", title: t`ID copied` }),
        () => toast.add({ type: "error", title: t`ID not copied` }),
      );
    },
  };
}

const uuidV7RandomTailLength = 8;

export function shortRecordId(id: string): string {
  const hex = id.replaceAll("-", "");
  return hex.length > uuidV7RandomTailLength ? `…${hex.slice(-uuidV7RandomTailLength)}` : hex;
}

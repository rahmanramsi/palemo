import { useState } from "react";

import { usePickerStart } from "@/features/tasks/detail/picker-start";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";

export function useOpenedTask<T>(task: T, blocked: boolean) {
  const start = usePickerStart();
  const [open, setOpenState] = useState(start !== null);
  const [opened, setOpened] = useState(task);
  const [opening, setOpening] = useState(0);
  const mounted = useMountAfterFirstOpen(open);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (!next) start?.onClosed();
  };
  return {
    open,
    opened,
    opening,
    mounted,
    toggle: () => {
      if (open) return setOpen(false);
      if (blocked) return;
      setOpened(task);
      setOpening((n) => n + 1);
      setOpen(true);
    },
    setOpen,
  };
}

import { useEffect, useEffectEvent, useState } from "react";

import { focusAfterDialog, guardSwitch } from "@/app/shell/switch-guard";
import { useThisYear } from "@/features/dashboard/components/dashboard-controls";
import type { EntrySheet } from "@/features/my-kpis/use-entry-sheet";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";

type WaitingSwitch = { proceed: () => void; picker: HTMLElement | null };

export function EntryDiscardGuard({ sheet, year }: { sheet: EntrySheet; year: number }) {
  const thisYear = useThisYear();
  const [waiting, setWaiting] = useState<WaitingSwitch | null>(null);
  const { dirty } = sheet;
  useEffect(
    () => (dirty ? guardSwitch((proceed, picker) => setWaiting({ proceed, picker })) : undefined),
    [dirty],
  );
  const discard = useEffectEvent(() => sheet.discard());
  useEffect(() => discard(), [year]);
  const yearOf = (search: unknown) => (search as { year?: number }).year ?? thisYear;
  return (
    <DiscardChangesGuard
      dirty={dirty}
      allows={(current, next) =>
        current.pathname === next.pathname && yearOf(current.search) === yearOf(next.search)
      }
      cancel={{
        requested: waiting !== null,
        onKeep: () => {
          setWaiting(null);
          focusAfterDialog(waiting?.picker ?? null);
        },
        onDiscard: () => {
          sheet.discard();
          setWaiting(null);
          skipNextDiscardGuard();
          waiting?.proceed();
        },
      }}
    />
  );
}

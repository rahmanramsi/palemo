import { useLingui } from "@lingui/react/macro";
import { Suspense, type RefObject } from "react";

import type { Division } from "@/api/generated/model/division";
import { LoadingStatus } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { PanelSheet } from "@/shared/overlays/panel-sheet";
import { useMountAfterFirstOpen, type OverlayParam } from "@/shared/overlays/use-overlay-param";

const RecordActivity = lazyWithRetry(() => import("@/features/audit/components/record-activity"));

export type DivisionActivityValue = "open" | "division";

export function DivisionActivitySheet({
  division,
  overlay,
  value,
  finalFocus,
}: {
  division: Division;
  overlay: OverlayParam;
  value: DivisionActivityValue;
  finalFocus: RefObject<HTMLElement | null>;
}) {
  const { t } = useLingui();
  const open = overlay.value === value;
  const mounted = useMountAfterFirstOpen(open);
  if (!mounted) return null;
  return (
    <PanelSheet
      open={open}
      onClose={() => overlay.close()}
      title={t`Activity`}
      description={division.name}
      finalFocus={finalFocus}
    >
      <Suspense fallback={<LoadingStatus />}>
        <RecordActivity
          key={division.id}
          type="division"
          id={division.id}
          version={division.version}
        />
      </Suspense>
    </PanelSheet>
  );
}

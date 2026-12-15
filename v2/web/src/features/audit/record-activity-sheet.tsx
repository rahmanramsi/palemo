import { useLingui } from "@lingui/react/macro";
import { HistoryIcon } from "lucide-react";
import { Suspense, useRef } from "react";

import { Button } from "@/components/ui/button";
import type { ActivityRecordType } from "@/features/audit/components/record-activity";
import { LoadingStatus } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { PanelSheet } from "@/shared/overlays/panel-sheet";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const RecordActivity = lazyWithRetry(() => import("@/features/audit/components/record-activity"));

export function RecordActivityButton({
  type,
  id,
  version,
  recordName,
}: {
  type: ActivityRecordType;
  id: string;
  version: number;
  recordName: string;
}) {
  const { t } = useLingui();
  const overlay = useOverlayParam("activity");
  const open = overlay.value === "open";
  const mounted = useMountAfterFirstOpen(open);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={triggerRef}
        variant="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => overlay.open("open")}
        className="pointer-coarse:h-11"
      >
        <HistoryIcon aria-hidden="true" data-icon="inline-start" />
        {t`Activity`}
      </Button>
      {mounted ? (
        <PanelSheet
          open={open}
          onClose={() => overlay.close()}
          title={t`Activity`}
          description={recordName}
          finalFocus={triggerRef}
        >
          <Suspense fallback={<LoadingStatus />}>
            <RecordActivity key={`${type}:${id}`} type={type} id={id} version={version} />
          </Suspense>
        </PanelSheet>
      ) : null}
    </>
  );
}

import { useLingui } from "@lingui/react/macro";
import { HistoryIcon } from "lucide-react";
import { Suspense, useRef, type RefObject } from "react";

import { Button } from "@/components/ui/button";
import type { ActivityRecordType } from "@/features/audit/components/record-activity";
import { LoadingStatus } from "@/shared/async/skeletons";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { PanelSheet } from "@/shared/overlays/panel-sheet";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const RecordActivity = lazyWithRetry(() => import("@/features/audit/components/record-activity"));

type ActivityRecord = {
  type: ActivityRecordType;
  id: string;
  version: number;
  recordName: string;
};

export function useRecordActivity() {
  const overlay = useOverlayParam("activity");
  return {
    isOpen: overlay.value === "open",
    open: () => overlay.open("open"),
    close: () => overlay.close(),
  };
}

export function RecordActivitySheet({
  type,
  id,
  version,
  recordName,
  finalFocus,
}: ActivityRecord & { finalFocus: RefObject<HTMLElement | null> }) {
  const { t } = useLingui();
  const activity = useRecordActivity();
  const mounted = useMountAfterFirstOpen(activity.isOpen);
  if (!mounted) return null;
  return (
    <PanelSheet
      open={activity.isOpen}
      onClose={activity.close}
      title={t`Activity`}
      description={recordName}
      finalFocus={finalFocus}
    >
      <Suspense fallback={<LoadingStatus />}>
        <RecordActivity key={`${type}:${id}`} type={type} id={id} version={version} />
      </Suspense>
    </PanelSheet>
  );
}

export function RecordActivityButton(record: ActivityRecord) {
  const { t } = useLingui();
  const activity = useRecordActivity();
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={triggerRef}
        variant="outline"
        aria-haspopup="dialog"
        aria-expanded={activity.isOpen}
        onClick={activity.open}
        className={barActionSizeClass}
      >
        <BarActionLabel icon={HistoryIcon} label={t`Activity`} />
      </Button>
      <RecordActivitySheet {...record} finalFocus={triggerRef} />
    </>
  );
}

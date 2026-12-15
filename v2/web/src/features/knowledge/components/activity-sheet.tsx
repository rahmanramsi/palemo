import { useLingui } from "@lingui/react/macro";
import { Suspense, type RefObject } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { LoadingStatus } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { PanelSheet } from "@/shared/overlays/panel-sheet";

const RecordActivity = lazyWithRetry(() => import("@/features/audit/components/record-activity"));

export default function ActivitySheet({
  item,
  open,
  onClose,
  finalFocus,
}: {
  item: KnowledgeDetail;
  open: boolean;
  onClose: () => void;
  finalFocus?: RefObject<HTMLElement | null>;
}) {
  const { t } = useLingui();
  return (
    <PanelSheet
      open={open}
      onClose={onClose}
      title={t`Activity`}
      description={item.title}
      {...(finalFocus ? { finalFocus } : {})}
    >
      <Suspense fallback={<LoadingStatus />}>
        <RecordActivity key={item.id} type="knowledge" id={item.id} version={item.version} />
      </Suspense>
    </PanelSheet>
  );
}

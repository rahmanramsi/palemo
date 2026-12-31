import { Suspense } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { LoadingStatus } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";

const RecordActivity = lazyWithRetry(() => import("@/features/audit/components/record-activity"));

export function ActivityPanel({ item }: { item: KnowledgeDetail }) {
  return (
    <Suspense fallback={<LoadingStatus />}>
      <RecordActivity key={item.id} type="knowledge" id={item.id} version={item.version} />
    </Suspense>
  );
}

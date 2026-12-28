import { Suspense, useState } from "react";

import type { ListRecurringSeriesParams } from "@/api/generated/model/listRecurringSeriesParams";
import { lazyWithRetry } from "@/shared/lib/lazy";

const RecurringSeriesListDialog = lazyWithRetry(
  () => import("@/features/tasks/recurring/recurring-series-list-dialog"),
);
const RecurringSeriesDialog = lazyWithRetry(
  () => import("@/features/tasks/recurring/recurring-series-dialog"),
);

export function preloadRecurringSeries() {
  void RecurringSeriesListDialog.preload();
}

export function RecurringSeriesDialogs({
  open,
  onOpenChange,
  params,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  params: ListRecurringSeriesParams;
}) {
  const [seriesId, setSeriesId] = useState<string | null>(null);
  const [seriesOpen, setSeriesOpen] = useState(false);
  return (
    <Suspense fallback={null}>
      <RecurringSeriesListDialog
        open={open}
        onClose={() => onOpenChange(false)}
        params={params}
        onOpenSeries={(id) => {
          onOpenChange(false);
          setSeriesId(id);
          setSeriesOpen(true);
        }}
      />
      <RecurringSeriesDialog
        seriesId={seriesId}
        open={seriesOpen}
        onClose={() => {
          setSeriesOpen(false);
          onOpenChange(true);
        }}
      />
    </Suspense>
  );
}

import { useLingui } from "@lingui/react/macro";
import { RepeatIcon } from "lucide-react";
import { Suspense, useRef, useState } from "react";

import type { ListRecurringSeriesParams } from "@/api/generated/model/listRecurringSeriesParams";
import { Button } from "@/components/ui/button";
import { lazyWithRetry } from "@/shared/lib/lazy";

const RecurringSeriesListDialog = lazyWithRetry(
  () => import("@/features/tasks/recurring/recurring-series-list-dialog"),
);
const RecurringSeriesDialog = lazyWithRetry(
  () => import("@/features/tasks/recurring/recurring-series-dialog"),
);

export function RecurringSeriesButton({ params }: { params: ListRecurringSeriesParams }) {
  const { t } = useLingui();
  const [listOpen, setListOpen] = useState(false);
  const [seriesId, setSeriesId] = useState<string | null>(null);
  const [seriesOpen, setSeriesOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={buttonRef}
        variant="outline"
        className="pointer-coarse:h-11"
        onPointerEnter={() => void RecurringSeriesListDialog.preload()}
        onClick={() => {
          setMounted(true);
          setListOpen(true);
        }}
      >
        <RepeatIcon aria-hidden="true" data-icon="inline-start" />
        {t`Recurring`}
      </Button>
      {mounted ? (
        <Suspense fallback={null}>
          <RecurringSeriesListDialog
            open={listOpen}
            onClose={() => setListOpen(false)}
            params={params}
            onOpenSeries={(id) => {
              setListOpen(false);
              setSeriesId(id);
              setSeriesOpen(true);
            }}
          />
          <RecurringSeriesDialog
            seriesId={seriesId}
            open={seriesOpen}
            onClose={() => {
              setSeriesOpen(false);
              setListOpen(true);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}

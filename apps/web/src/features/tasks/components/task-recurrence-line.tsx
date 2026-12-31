import { RepeatIcon } from "lucide-react";
import { Suspense, useState } from "react";

import type { RecurrenceSummary } from "@/api/generated/model/recurrenceSummary";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useRecurrenceText } from "@/shared/tasks/recurrence";

const RecurringSeriesDialog = lazyWithRetry(
  () => import("@/features/tasks/recurring/recurring-series-dialog"),
);

export function TaskRecurrenceValue({ recurrence }: { recurrence: RecurrenceSummary }) {
  const ruleText = useRecurrenceText();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  return (
    <>
      <button
        type="button"
        data-task-recurrence=""
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
        onPointerEnter={() => void RecurringSeriesDialog.preload()}
        className="inline-flex min-w-0 items-start gap-1.5 text-start underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        <RepeatIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {ruleText(recurrence, recurrence.active)}
        </span>
      </button>
      {mounted ? (
        <Suspense fallback={null}>
          <RecurringSeriesDialog
            seriesId={recurrence.series_id}
            open={open}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      ) : null}
    </>
  );
}

import { useLingui } from "@lingui/react/macro";
import { ChevronRightIcon } from "lucide-react";

import { useListRecurringSeries } from "@/api/generated/endpoints/tasks/tasks";
import type { ListRecurringSeriesParams } from "@/api/generated/model/listRecurringSeriesParams";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { useFormat } from "@/shared/lib/format";
import { OverlayBody } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { useRecurrenceText } from "@/shared/tasks/recurrence";

export default function RecurringSeriesListDialog({
  open,
  onClose,
  params,
  onOpenSeries,
}: {
  open: boolean;
  onClose: () => void;
  params: ListRecurringSeriesParams;
  onOpenSeries: (seriesId: string) => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const ruleText = useRecurrenceText();
  const query = useListRecurringSeries(params, { query: { enabled: open } });
  const items = query.data?.items ?? [];
  let body;
  if (query.isError) {
    body = (
      <ErrorState
        error={query.error}
        title={t`Recurring series couldn’t be loaded`}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (query.isPending) {
    body = <LoadingStatus />;
  } else if (items.length === 0) {
    body = <EmptyState compact title={t`No active recurring series`} />;
  } else {
    body = (
      <ul className="-mx-2 grid min-w-0 grid-cols-1" aria-label={t`Active recurring series`}>
        {items.map((s) => {
          const next = s.next_occurrence_date;
          return (
            <li key={s.id} className="min-w-0 border-b last:border-b-0">
              <button
                type="button"
                data-recurring-series=""
                onClick={() => onOpenSeries(s.id)}
                className="flex w-full min-w-0 items-center gap-3 rounded-md px-2 py-3 text-start hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="grid min-w-0 flex-1 gap-1">
                  <span className="font-medium [overflow-wrap:anywhere]" dir="auto">
                    {s.title}
                  </span>
                  <span className="text-sm text-muted-foreground">{ruleText(s)}</span>
                  <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    {s.assignees.length > 0 ? (
                      <PicAvatars people={s.assignees} withName />
                    ) : (
                      <span>{t`No PIC`}</span>
                    )}
                    {next ? (
                      <span className="font-numeric tabular-nums">
                        {t`Next`} {format.shortDate(next)}
                      </span>
                    ) : null}
                  </span>
                </span>
                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </button>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      title={t`Recurring series`}
      className="sm:max-w-xl"
    >
      <OverlayBody>{body}</OverlayBody>
    </ResponsiveDialog>
  );
}

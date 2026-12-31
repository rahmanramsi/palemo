import { useLingui } from "@lingui/react/macro";

import { Button } from "@/components/ui/button";
import type { CalendarTasks } from "@/features/tasks/calendar/use-calendar-tasks";

export function CalendarStatus({
  loaded,
  emptyText,
}: {
  loaded: Pick<CalendarTasks, "error" | "fetching" | "loadMore" | "retry"> & {
    cut: readonly unknown[];
  };
  emptyText: string | null;
}) {
  const { t } = useLingui();
  if (loaded.error) {
    return (
      <>
        <p role="alert">{t`Tasks couldn’t be loaded`}</p>
        <Button type="button" variant="outline" size="sm" onClick={loaded.retry}>
          {t`Try again`}
        </Button>
      </>
    );
  }
  if (loaded.cut.length > 0) {
    return (
      <>
        <p role="status">{t`Not all tasks shown`}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-busy={loaded.fetching || undefined}
          onClick={loaded.loadMore}
        >
          {t`Load more`}
        </Button>
      </>
    );
  }
  return emptyText ? <p>{emptyText}</p> : null;
}

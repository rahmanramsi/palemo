import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";

import { dueInfo } from "@/shared/display/due-date";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const relativeWithinDays = 7;

export function BoardDue({ dueDate, closed }: { dueDate: string | null; closed: boolean }) {
  const { t } = useLingui();
  const format = useFormat();
  if (!dueDate) return null;
  const date = format.date(dueDate);
  const { state, days } = dueInfo(dueDate, format.timeZone);
  const lateDays = -days;
  const relative = closed
    ? null
    : state === "overdue"
      ? plural(lateDays, { one: "Overdue by # day", other: "Overdue by # days" })
      : state === "today"
        ? t`Today`
        : days === 1
          ? t`Tomorrow`
          : days <= relativeWithinDays
            ? plural(days, { one: "In # day", other: "In # days" })
            : null;
  const late = !closed && state === "overdue";
  return (
    <time
      dateTime={dueDate}
      title={relative ? date : undefined}
      className={cn(
        "font-numeric text-xs tabular-nums",
        late ? "font-medium text-destructive" : "text-muted-foreground",
      )}
      data-board-due={state}
    >
      {relative ? (
        <>
          {relative}
          <span className="sr-only"> · {t`Due ${date}`}</span>
        </>
      ) : (
        t`Due ${date}`
      )}
    </time>
  );
}

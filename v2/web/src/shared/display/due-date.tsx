import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { CalendarIcon, CalendarX2Icon } from "lucide-react";

import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { daysBetween, todayInZone } from "@/shared/lib/org-date";
import { cn } from "@/shared/lib/utils";

export type DueState = "none" | "overdue" | "today" | "upcoming";

export function dueInfo(
  dueDate: string | null,
  timeZone?: string,
): { state: DueState; days: number } {
  if (!dueDate) return { state: "none", days: 0 };
  const days = daysBetween(todayInZone(timeZone), dueDate);
  return { state: days < 0 ? "overdue" : days === 0 ? "today" : "upcoming", days };
}

export function DueDate({
  dueDate,
  closed = false,
  stacked = false,
  label = true,
  className,
}: {
  dueDate: string | null;
  closed?: boolean;
  stacked?: boolean;
  label?: boolean;
  className?: string;
}) {
  const { t } = useLingui();
  const format = useFormat();
  if (!dueDate) {
    return (
      <span className={cn("text-muted-foreground", className)}>
        {label ? t`No due date` : t`None`}
      </span>
    );
  }
  const { state, days } = dueInfo(dueDate, format.timeZone);
  const late = !closed && state === "overdue";
  const lateDays = -days;
  const context = closed
    ? null
    : state === "overdue"
      ? plural(lateDays, { one: "Overdue by # day", other: "Overdue by # days" })
      : state === "today"
        ? t`Today`
        : days === 1
          ? t`Tomorrow`
          : days <= 7
            ? plural(days, { one: "In # day", other: "In # days" })
            : null;
  const date = format.date(dueDate);
  return (
    <span
      className={cn(
        stacked
          ? "grid justify-items-start gap-1"
          : "inline-flex flex-wrap items-center gap-x-1.5 gap-y-1",
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5">
        <CalendarIcon aria-hidden="true" className="size-3.5 shrink-0" />
        <time dateTime={dueDate} className="font-numeric tabular-nums">
          {label ? t`Due ${date}` : date}
        </time>
      </span>
      {context ? (
        <StatusBadge tone="neutral" icon={late ? CalendarX2Icon : undefined}>
          {context}
        </StatusBadge>
      ) : null}
    </span>
  );
}

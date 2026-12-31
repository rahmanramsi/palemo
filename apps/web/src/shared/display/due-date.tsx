import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";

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

export function OverdueMark({
  dueDate,
  closed = false,
  className,
}: {
  dueDate: string | null;
  closed?: boolean;
  className?: string;
}) {
  const format = useFormat();
  if (!dueDate || closed) return null;
  const { state, days } = dueInfo(dueDate, format.timeZone);
  if (state !== "overdue") return null;
  const text = plural(-days, { one: "Overdue by # day", other: "Overdue by # days" });
  return (
    <span
      className={cn(
        "font-numeric text-sm font-medium whitespace-nowrap text-status-late tabular-nums",
        className,
      )}
    >
      {text}
    </span>
  );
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
      <span className={cn("whitespace-nowrap text-muted-foreground", className)}>
        {label ? t`No due date` : t`None`}
      </span>
    );
  }
  const date = format.date(dueDate);
  return (
    <span
      className={cn(
        stacked
          ? "grid justify-items-start"
          : "inline-flex flex-wrap items-center gap-x-1.5 gap-y-1",
        className,
      )}
    >
      <time dateTime={dueDate} className="font-numeric whitespace-nowrap tabular-nums">
        {label ? t`Due ${date}` : date}
      </time>
      <OverdueMark dueDate={dueDate} closed={closed} />
    </span>
  );
}

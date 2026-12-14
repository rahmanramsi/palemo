// Deadline display (UX §7.1, §10): the date is always absolute ("Dec 11, 2026") plus context
// as a separate neutral chip ("Today", "Overdue by 2 days"; W-12, W-37). Overdue is marked with
// an icon and text, not with the risk colors.
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { CalendarIcon, CalendarX2Icon } from "lucide-react";

import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { daysBetween, todayInZone } from "@/shared/lib/org-date";
import { cn } from "@/shared/lib/utils";

export type DueState = "none" | "overdue" | "today" | "upcoming";

/** Days until `dueDate` in the organization time zone (negative = overdue). */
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
  /** Done/rejected tasks are not "overdue": show the date only. */
  closed?: boolean;
  /** Detail facts: the state chip on its own line. */
  stacked?: boolean;
  /**
   * "Due Dec 11, 2026" (W-1, W-12). `false` under a "Due date" label or a "Due" column header,
   * where the word would repeat.
   */
  label?: boolean;
  className?: string;
}) {
  const { t } = useLingui();
  const format = useFormat();
  if (!dueDate) {
    // Under a "Due date" label or "Due" header the empty value is "None" (glossary, W-22,
    // F-r8-037); standing alone it names what is missing (W-15, F-r3-086).
    return (
      <span className={cn("text-muted-foreground", className)}>
        {label ? t`No due date` : t`None`}
      </span>
    );
  }
  const { state, days } = dueInfo(dueDate, format.timeZone);
  const late = !closed && state === "overdue";
  const lateDays = -days;
  // The date state is its own neutral chip, never the risk badge's icon or color (W-37, F-r5-025);
  // the words carry the state.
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

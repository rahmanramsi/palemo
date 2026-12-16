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

export function OverdueMark({
  dueDate,
  closed = false,
  as = "badge",
  className,
}: {
  dueDate: string | null;
  closed?: boolean;
  as?: "badge" | "text";
  className?: string;
}) {
  const format = useFormat();
  if (!dueDate || closed) return null;
  const { state, days } = dueInfo(dueDate, format.timeZone);
  if (state !== "overdue") return null;
  const text = plural(-days, { one: "Overdue by # day", other: "Overdue by # days" });
  if (as === "text")
    return <span className={cn("text-sm text-muted-foreground", className)}>{text}</span>;
  return (
    <StatusBadge
      tone="neutral"
      icon={CalendarX2Icon}
      className={cn("whitespace-nowrap", className)}
    >
      {text}
    </StatusBadge>
  );
}

export function DueDate({
  dueDate,
  closed = false,
  stacked = false,
  label = true,
  overdueAs = "badge",
  className,
}: {
  dueDate: string | null;
  closed?: boolean;
  stacked?: boolean;
  label?: boolean;
  overdueAs?: "badge" | "text";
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
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <CalendarIcon aria-hidden="true" className="size-3.5 shrink-0" />
        <time dateTime={dueDate} className="font-numeric tabular-nums">
          {label ? t`Due ${date}` : date}
        </time>
      </span>
      <OverdueMark dueDate={dueDate} closed={closed} as={overdueAs} />
    </span>
  );
}

import { useLingui } from "@lingui/react/macro";

import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function ProgressBar({
  value,
  label,
  showValue = true,
  stacked = false,
  emptyAtStart = false,
  expected = null,
  className,
}: {
  value: number | null;
  label: string;
  showValue?: boolean;
  stacked?: boolean;
  emptyAtStart?: boolean;
  expected?: number | null | undefined;
  className?: string;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const valueFirst = emptyAtStart && value === null;
  const barPercentClamped = value === null ? 0 : Math.min(100, Math.max(0, value));
  const text = value === null ? "–" : format.percent(value);
  const marker = value === null || expected === null ? null : Math.min(100, Math.max(0, expected));
  const expectedText = marker === null ? "" : format.percent(marker);
  const spoken = marker === null ? text : t`${text}, expected ${expectedText}`;
  return (
    <div
      className={cn(
        stacked ? "flex min-w-0 flex-col-reverse gap-1" : "flex min-w-0 items-center gap-2",
        valueFirst && "flex-row-reverse",
        className,
      )}
    >
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        {...(value === null
          ? {}
          : { "aria-valuenow": Math.round(barPercentClamped * 10) / 10, "aria-valuetext": spoken })}
        className={cn("relative h-2", stacked ? "w-full" : "min-w-6 flex-1")}
      >
        <div
          className={cn(
            "h-full overflow-hidden rounded-full",
            value === null ? "bg-transparent" : "bg-muted",
          )}
        >
          <div
            className="h-full origin-left rounded-full bg-primary transition-transform duration-200 ease-out motion-reduce:transition-none"
            style={{ transform: `scaleX(${barPercentClamped / 100})` }}
          />
        </div>
        {marker === null ? null : (
          <span
            data-expected-marker=""
            className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-1 ring-card"
            style={{ insetInlineStart: `${marker}%` }}
          />
        )}
      </div>
      {showValue ? (
        <span
          aria-hidden="true"
          className={cn(
            "font-numeric shrink-0 text-sm whitespace-nowrap tabular-nums",
            !stacked && !valueFirst && "min-w-[6ch] text-right",
          )}
        >
          {text}
        </span>
      ) : null}
    </div>
  );
}

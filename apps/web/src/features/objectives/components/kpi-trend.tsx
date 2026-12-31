import { useLingui } from "@lingui/react/macro";
import { ArrowDownRightIcon, ArrowRightIcon, ArrowUpRightIcon } from "lucide-react";

import type { Kpi } from "@/api/generated/model/kpi";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const INLINE_UNIT_MAX = 8;
const DECIMALS = 2;

const toneClass = {
  good: "text-status-success",
  bad: "text-status-late",
  neutral: "text-muted-foreground",
} as const;

export function KpiTrendIndicator({ kpi, className }: { kpi: Kpi; className?: string }) {
  const { t } = useLingui();
  const format = useFormat();
  const periodText = usePeriodText();
  const trend = kpi.trend;
  if (!trend || trend.delta === null || trend.previous_period === null) return null;
  const factor = 10 ** DECIMALS;
  const delta = Math.round(trend.delta * factor) / factor;
  const unit = kpi.unit?.trim() ?? "";
  const percent = unit === "%";
  const withUnit = (text: string, full: boolean) =>
    !unit
      ? text
      : percent
        ? `${text}%`
        : full || unit.length <= INLINE_UNIT_MAX
          ? `${text} ${unit}`
          : text;
  const deltaNumber = format.number(delta, {
    signDisplay: "exceptZero",
    maximumFractionDigits: DECIMALS,
  });
  const deltaShown = percent ? t`${deltaNumber} pp` : withUnit(deltaNumber, false);
  const deltaFull = percent ? t`${deltaNumber} pp` : withUnit(deltaNumber, true);
  const previousPeriod = periodText(trend.previous_period.label, true);
  const previousValue = withUnit(format.number(trend.previous_value ?? 0), true);
  const lastPeriod = periodText(trend.last_period.label, true);
  const lastValue = withUnit(format.number(trend.last_value), true);

  const tone =
    delta === 0 || kpi.monitoring || trend.improving === null
      ? "neutral"
      : trend.improving
        ? "good"
        : "bad";
  const Icon = delta > 0 ? ArrowUpRightIcon : delta < 0 ? ArrowDownRightIcon : ArrowRightIcon;
  const description =
    delta === 0
      ? t`Unchanged: ${deltaFull} from ${previousPeriod} (${previousValue}) to ${lastPeriod} (${lastValue})`
      : tone === "good"
        ? t`Better: ${deltaFull} from ${previousPeriod} (${previousValue}) to ${lastPeriod} (${lastValue})`
        : tone === "bad"
          ? t`Worse: ${deltaFull} from ${previousPeriod} (${previousValue}) to ${lastPeriod} (${lastValue})`
          : t`Change: ${deltaFull} from ${previousPeriod} (${previousValue}) to ${lastPeriod} (${lastValue})`;

  return (
    <Popover>
      <PopoverTrigger
        aria-label={description}
        className={cn(
          "font-numeric relative inline-flex min-h-5 w-fit max-w-full items-center gap-0.5 rounded-sm text-xs text-start font-medium tabular-nums underline decoration-dotted underline-offset-2 hover:decoration-solid",
          "after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] pointer-fine:after:-inset-1",
          toneClass[tone],
          className,
        )}
      >
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
        <span aria-hidden="true" className="min-w-0 break-words">
          {deltaShown}
        </span>
      </PopoverTrigger>
      <PopoverContent side="top" className="w-auto max-w-72">
        <PopoverTitle className="text-sm font-normal text-pretty">{description}</PopoverTitle>
      </PopoverContent>
    </Popover>
  );
}

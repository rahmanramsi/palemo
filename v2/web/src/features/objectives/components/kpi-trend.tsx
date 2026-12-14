// The ONE KPI trend indicator (web-gaps-5 item 1): Objective detail (KPI table + cards), KPI
// detail, Division › KPIs and My work › "My KPIs". Everything comes from `Kpi.trend` (API):
// - arrow = sign of `delta` (up / down / flat), never recomputed from the values;
// - tone = `improving` (true good, false bad, null neutral); a monitoring KPI is always neutral;
// - visible text = the delta in the KPI unit ("pp" for a "%" KPI: the difference of two
//   percentages, not a relative change, JR5-06).
// It compares the last two CHECK-INS, so it always sits next to the "Last check-in" period, never
// under the (cumulative/aggregated) Actual (BR5-01, JR5-01).
// The comparison (previous period + value → last period + value, with "Better"/"Worse") is the
// button's accessible name AND a popover opened by tap or keyboard (UX §6.5, W-5; BR5-02, JR5-05),
// so it is never colour, icon or hover alone. A delta that rounds to 0 at the display precision
// is "Unchanged" (flat arrow, neutral), never a red "0" (BR5-04).
// No trend (`trend` null) or no previous check-in (`delta` null) renders nothing; the data arrives
// with the KPI itself, so nothing appears late (no layout shift).
import { useLingui } from "@lingui/react/macro";
import { ArrowDownRightIcon, ArrowRightIcon, ArrowUpRightIcon } from "lucide-react";

import type { Kpi } from "@/api/generated/model/kpi";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

/** Units up to this length follow the delta ("+2 pcs"); longer ones only in the popover. */
const INLINE_UNIT_MAX = 8;
/** Same precision as the KPI's values (`KpiValue`: up to 2 decimals). */
const DECIMALS = 2;

const toneClass = {
  good: "text-status-on-track",
  bad: "text-status-late",
  neutral: "text-muted-foreground",
} as const;

export function KpiTrendIndicator({ kpi, className }: { kpi: Kpi; className?: string }) {
  const { t } = useLingui();
  const format = useFormat();
  const periodText = usePeriodText();
  const trend = kpi.trend;
  if (!trend || trend.delta === null || trend.previous_period === null) return null;
  // Display rounding only (the value is the API's): what the user reads decides arrow and tone.
  const factor = 10 ** DECIMALS;
  const delta = Math.round(trend.delta * factor) / factor;
  const unit = kpi.unit?.trim() ?? "";
  const percent = unit === "%";
  // Values with the KPI unit, same number format as the KPI's values.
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
      ? t`Unchanged from ${previousPeriod} (${previousValue}) to ${lastPeriod} (${lastValue})`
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
          "font-numeric relative inline-flex h-5 w-fit items-center gap-0.5 rounded-sm text-xs font-medium whitespace-nowrap tabular-nums underline decoration-dotted underline-offset-2 hover:decoration-solid",
          // ≥ 44 px touch target without growing the visible text (no layout shift).
          "after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] pointer-fine:after:-inset-1",
          toneClass[tone],
          className,
        )}
      >
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
        <span aria-hidden="true">{deltaShown}</span>
      </PopoverTrigger>
      <PopoverContent side="top" className="w-auto max-w-72">
        {/* The comparison is the popup's title, so the dialog is named by it (axe aria-dialog-name). */}
        <PopoverTitle className="text-sm font-normal text-pretty">{description}</PopoverTitle>
      </PopoverContent>
    </Popover>
  );
}

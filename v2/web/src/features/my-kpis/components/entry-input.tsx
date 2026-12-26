import { useLingui } from "@lingui/react/macro";

import type { KpiPeriod } from "@/api/generated/model/kpiPeriod";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { toggleSign } from "@/shared/forms/number-input";

export function EntryInput({
  entryKey,
  kpiName,
  period,
  unit,
  value,
  allowNegative,
  readOnly,
  invalid,
  describedBy,
  onValueChange,
  onBlur,
}: {
  entryKey: string;
  kpiName: string;
  period: KpiPeriod;
  unit: string;
  value: string;
  allowNegative: boolean;
  readOnly: boolean;
  invalid: boolean;
  describedBy: string | undefined;
  onValueChange: (text: string) => void;
  onBlur: () => void;
}) {
  const { t } = useLingui();
  const periodText = usePeriodText();
  const fullPeriod = periodText(period.label, true);
  return (
    <InputGroup>
      <InputGroupAddon align="inline-start" className="shrink-0 font-normal">
        <span aria-hidden="true">{periodText(period.label)}</span>
        {allowNegative ? (
          <InputGroupButton
            size="icon-xs"
            aria-label={t`Change sign`}
            disabled={readOnly}
            className="font-numeric pointer-fine:hidden"
            onClick={() => onValueChange(toggleSign(value))}
          >
            ±
          </InputGroupButton>
        ) : null}
      </InputGroupAddon>
      <InputGroupInput
        type="text"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="next"
        data-entry-input={entryKey}
        aria-label={t`Actual for ${fullPeriod}, ${kpiName}`}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        readOnly={readOnly}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onBlur={onBlur}
        className="font-numeric min-w-0 scroll-mt-36 text-right tabular-nums lg:scroll-mt-24"
      />
      {unit ? (
        <InputGroupAddon
          align="inline-end"
          aria-hidden="true"
          title={unit}
          className="max-w-24 min-w-0 shrink-0 font-normal"
        >
          <span className="truncate">{unit}</span>
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}

import { useLingui } from "@lingui/react/macro";
import { useId, type FocusEvent } from "react";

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
  readOnly: boolean;
  invalid: boolean;
  describedBy: string | undefined;
  onValueChange: (text: string) => void;
  onBlur: (event: FocusEvent<HTMLInputElement>) => void;
}) {
  const { t } = useLingui();
  const unitId = useId();
  const periodText = usePeriodText();
  const fullPeriod = periodText(period.label, true);
  return (
    <InputGroup className="bg-raised dark:bg-raised">
      <InputGroupAddon align="inline-start" className="shrink-0 font-normal">
        <span aria-hidden="true">{periodText(period.label)}</span>
        <InputGroupButton
          size="icon-xs"
          aria-label={t`Change sign`}
          disabled={readOnly}
          className="relative after:absolute after:-inset-[5px] pointer-fine:hidden"
          onClick={() => onValueChange(toggleSign(value))}
        >
          ±
        </InputGroupButton>
      </InputGroupAddon>
      <InputGroupInput
        type="text"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="next"
        data-entry-input={entryKey}
        aria-label={t`Actual for ${fullPeriod}, ${kpiName}`}
        aria-invalid={invalid || undefined}
        aria-describedby={
          [unit ? unitId : null, describedBy].filter(Boolean).join(" ") || undefined
        }
        readOnly={readOnly}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onBlur={onBlur}
        className="min-w-24 text-right tabular-nums"
      />
      {unit ? (
        <InputGroupAddon
          align="inline-end"
          title={unit}
          className="max-w-24 min-w-0 shrink font-normal"
        >
          <span id={unitId} className="truncate">
            {unit}
          </span>
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}

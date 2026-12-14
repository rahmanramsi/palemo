// Length limit of a long text field (F-r7-048, UX §17 W-6): no permanent "Up to N characters"
// helper. The visible counter appears only near the limit; below it the limit is read by screen
// readers only. The line is always reserved, so the counter appearing never moves the form.
// Single-line fields need neither: `maxLength` stops the input at the limit.
import { useLingui } from "@lingui/react/macro";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";

import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

/** Share of the limit from which the counter is visible. */
export const LENGTH_COUNTER_FROM = 0.8;

/**
 * Pass as a FormField `description` of a textarea (it renders inline content for the description
 * slot, which the control's aria-describedby already points to).
 */
export function LengthCounter({ field, max }: { field: AnyFieldApi; max: number }) {
  const { t } = useLingui();
  const format = useFormat();
  const length = useStore(field.store, (s) => (typeof s.value === "string" ? s.value.length : 0));
  const near = length >= Math.floor(max * LENGTH_COUNTER_FROM);
  const used = format.number(length);
  const limit = format.number(max);
  return (
    <span className="block min-h-[1lh] text-end font-numeric text-xs tabular-nums">
      {near ? (
        <span className={cn(length > max && "font-medium text-destructive")}>
          {t`${used} of ${limit} characters`}
        </span>
      ) : (
        <span className="sr-only">{t`Up to ${limit} characters`}</span>
      )}
    </span>
  );
}

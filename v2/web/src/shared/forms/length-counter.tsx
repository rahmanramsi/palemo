import { useLingui } from "@lingui/react/macro";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";

import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export const LENGTH_COUNTER_FROM = 0.8;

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

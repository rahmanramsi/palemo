import { useLingui } from "@lingui/react/macro";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";

import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export const LENGTH_COUNTER_FROM = 0.8;

export function isNearLimit(length: number, max: number): boolean {
  return length >= Math.floor(max * LENGTH_COUNTER_FROM);
}

export function UsedLength({ length, max }: { length: number; max: number }) {
  const { t } = useLingui();
  const format = useFormat();
  const used = format.number(length);
  const limit = format.number(max);
  return (
    <span className={cn(length > max && "font-medium text-destructive")}>
      {t`${used} of ${limit} characters`}
    </span>
  );
}

export function LengthCounter({ field, max }: { field: AnyFieldApi; max: number }) {
  const { t } = useLingui();
  const format = useFormat();
  const length = useStore(field.store, (s) => (typeof s.value === "string" ? s.value.length : 0));
  const limit = format.number(max);
  return (
    <span className="block min-h-[1lh] text-end font-numeric text-xs tabular-nums">
      {isNearLimit(length, max) ? (
        <UsedLength length={length} max={max} />
      ) : (
        <span className="sr-only">{t`Up to ${limit} characters`}</span>
      )}
    </span>
  );
}

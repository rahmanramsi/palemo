import type { useFormat } from "@/shared/lib/format";

const DIGITS = 2;
const DIGITS_BELOW_ONE = 4;

export function percentValueText(
  format: Pick<ReturnType<typeof useFormat>, "number">,
  value: number,
): string {
  const digits = Math.abs(value) < 1 ? DIGITS_BELOW_ONE : DIGITS;
  return `${format.number(value, { maximumFractionDigits: digits })}%`;
}

// Decimal input (KPI baseline/target/actual, weights, percentages) in Manrope tabular numbers, with
// an optional unit suffix ("%", "pcs"). Keeps the typed text as the form value so partial input
// ("12,") is not lost; convert on submit with `parseDecimal(locale, text)` (locale-aware: "1.234,5"
// in `id`, "1,234.5" in `en`). Use inside `FormField`.
import { useLingui } from "@lingui/react/macro";
import type { ComponentProps } from "react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { cn } from "@/shared/lib/utils";

const separatorCache = new Map<string, { group: string; decimal: string }>();

function separators(locale: string) {
  let s = separatorCache.get(locale);
  if (!s) {
    const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
    s = {
      group: parts.find((p) => p.type === "group")?.value ?? ",",
      decimal: parts.find((p) => p.type === "decimal")?.value ?? ".",
    };
    separatorCache.set(locale, s);
  }
  return s;
}

/** Locale-aware text → number; null for empty or unreadable input (let the schema report it). */
export function parseDecimal(locale: string, text: string): number | null {
  const { group, decimal } = separators(locale);
  // Group separators may be typed as a regular or no-break space.
  const normalized = text
    .trim()
    .replace(/[\s  ]/gu, "")
    .split(group === " " || group === " " ? " " : group)
    .join("")
    .replace(decimal, ".")
    .replace(/^−/u, "-");
  if (!/^-?\d+(\.\d+)?$/u.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/** Flips a leading minus sign ("-" or "−") of the typed text. */
function toggleSign(text: string): string {
  const trimmed = text.trimStart();
  return /^[-−]/u.test(trimmed) ? trimmed.slice(1) : `-${trimmed}`;
}

/** Number → editable text in the locale (no grouping, so re-parsing is unambiguous). */
export function decimalToText(locale: string, value: number | null | undefined): string {
  if (value === null || value === undefined) return "";
  return new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 6 }).format(
    value,
  );
}

export function NumberInput({
  value,
  onValueChange,
  suffix,
  allowNegative = false,
  integer = false,
  className,
  ...props
}: Omit<ComponentProps<"input">, "type" | "value" | "onChange" | "inputMode"> & {
  value: string;
  onValueChange: (text: string) => void;
  /** Unit shown after the value (not part of the value), e.g. "%". */
  suffix?: string | undefined;
  /**
   * Negative values allowed. The keyboard stays "decimal" (IA-32); iOS decimal keypads have no
   * minus key, so touch devices also get a "±" button that flips the sign.
   */
  allowNegative?: boolean;
  /** Whole numbers only: a digits-only keyboard (validate the text; never cut it with maxLength). */
  integer?: boolean;
}) {
  const { t } = useLingui();
  return (
    <InputGroup className={cn("w-full sm:w-48", className)}>
      {allowNegative ? (
        <InputGroupAddon align="inline-start" className="pointer-fine:hidden">
          <InputGroupButton
            size="icon-xs"
            aria-label={t`Change sign`}
            disabled={props.disabled ?? false}
            className="font-numeric"
            onClick={() => onValueChange(toggleSign(value))}
          >
            ±
          </InputGroupButton>
        </InputGroupAddon>
      ) : null}
      <InputGroupInput
        {...props}
        type="text"
        inputMode={integer ? "numeric" : "decimal"}
        autoComplete="off"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        // The "±" addon is hidden on fine pointers but still in the DOM, where InputGroup would
        // trim the start padding for it: keep the primitive padding there (F-1).
        className="font-numeric text-right tabular-nums pointer-fine:pl-2.5!"
      />
      {suffix ? (
        // Dark mode: muted text on the tinted input surface is 4.37:1; foreground keeps it ≥ 4.5:1.
        <InputGroupAddon align="inline-end" aria-hidden="true" className="dark:text-foreground">
          {suffix}
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}

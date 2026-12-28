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

export function parseDecimal(locale: string, text: string): number | null {
  const { group, decimal } = separators(locale);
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

export function toggleSign(text: string): string {
  const trimmed = text.trimStart();
  return /^[-−]/u.test(trimmed) ? trimmed.slice(1) : `-${trimmed}`;
}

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
  suffix?: string | undefined;
  allowNegative?: boolean;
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
        className="font-numeric text-right tabular-nums pointer-fine:pl-2.5!"
      />
      {suffix ? (
        <InputGroupAddon align="inline-end" aria-hidden="true" className="dark:text-foreground">
          {suffix}
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}

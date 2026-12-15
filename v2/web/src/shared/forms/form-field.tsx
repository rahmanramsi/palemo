import { useLingui } from "@lingui/react";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";
import { createContext, useContext, useId, useState, type ReactNode } from "react";

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import type { I18n, MessageDescriptor } from "@lingui/core";

import { fieldErrorMessage, labelledFieldError } from "@/api/field-messages";
import { apiFieldLabel } from "@/shared/forms/api-field-labels";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import {
  fieldErrorBounds,
  fieldErrorCode,
  fieldErrorDescriptor,
  shouldShowFieldError,
} from "@/shared/forms/field-errors";
import { RequiredMark } from "@/shared/forms/required";

export type FieldControlProps = {
  id: string;
  name: string;
  required: boolean | undefined;
  "aria-invalid": boolean | undefined;
  "aria-describedby": string | undefined;
};

const ControlErrorContext = createContext<((message: string | null) => void) | null>(null);

export function useReportControlError() {
  return useContext(ControlErrorContext);
}

export const ControlErrorScope = ControlErrorContext;

export function FormField({
  field,
  label,
  description,
  required,
  disabled,
  choice = false,
  className,
  children,
}: {
  field: AnyFieldApi;
  label: ReactNode;
  choice?: boolean;
  description?: ReactNode;
  required?: boolean;
  disabled?: boolean | undefined;
  className?: string | undefined;
  children: (control: FieldControlProps) => ReactNode;
}) {
  const { i18n } = useLingui();
  const id = useId();
  const meta = useStore(field.store, (s) => s.meta);
  const submissionAttempts = useStore(field.form.store, (s) => s.submissionAttempts);
  const empty = useStore(field.store, (s) => isEmptyValue(s.value));

  const [controlError, setControlError] = useState<string | null>(null);

  const showError = shouldShowFieldError(meta, submissionAttempts);
  const fallbackLabel = apiFieldLabel(field.name);
  const labelSource =
    typeof label === "string" ? label : fallbackLabel ? i18n._(fallbackLabel.label) : undefined;
  const describe = (error: unknown) => {
    const raw = labelSource ? fieldErrorCode(error) : undefined;
    const code =
      empty && (raw === "invalid_format" || raw === "invalid_type" || raw === "too_short")
        ? "required"
        : raw;
    const labelled =
      code && labelSource
        ? labelledFieldErrorDescriptor(
            code,
            labelSource,
            i18n.locale,
            choice,
            fieldErrorBounds(error),
          )
        : undefined;
    const m = labelled ?? fieldErrorDescriptor(error);
    return m === undefined ? "" : typeof m === "string" ? m : i18n._(m);
  };
  const messages = [controlError ?? "", ...(showError ? meta.errors.map(describe) : [])]
    .filter(Boolean)
    .slice(0, 1);
  const invalid = messages.length > 0;
  const descriptionId = description ? `${id}-description` : undefined;
  const errorId = invalid ? `${id}-error` : undefined;
  const describedBy = [descriptionId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <Field
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
      className={className}
    >
      <FieldLabel htmlFor={id} className="gap-1">
        {label}
        {required ? <RequiredMark /> : null}
      </FieldLabel>
      <ControlErrorContext value={setControlError}>
        {children({
          id,
          name: field.name,
          required: required || undefined,
          "aria-invalid": invalid || undefined,
          "aria-describedby": describedBy,
        })}
      </ControlErrorContext>
      {description ? <FieldDescription id={descriptionId}>{description}</FieldDescription> : null}
      {invalid ? <FieldErrorMessage id={errorId} messages={messages} /> : null}
    </Field>
  );
}

function isEmptyValue(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === "string") return value.trim() === "";
  return Array.isArray(value) && value.length === 0;
}

const MASS_NOUNS = new Set([
  "people",
  "progress",
  "text",
  "content",
  "feedback",
  "information",
  "evidence",
]);
const VOWEL_SOUND_LETTERS = new Set([..."AEFHILMNORSX"]);
const CONSONANT_SOUND_U = /^u(?:n[iu]|s|r|t|k)|^eu|^one\b/u;

function looksPlural(word: string): boolean {
  return /[^su]s$/u.test(word);
}

function withArticle(label: string, locale: string): string {
  if (!locale.startsWith("en")) return label;
  const word = label.split(/\s+/u)[0] ?? "";
  const last = label.split(/\s+/u).at(-1)?.toLowerCase() ?? "";
  if (MASS_NOUNS.has(last)) return label;
  if (looksPlural(last)) return label;
  const acronym = word.length > 1 && word === word.toUpperCase() && /^\p{Lu}/u.test(word);
  const vowel = acronym
    ? VOWEL_SOUND_LETTERS.has(word.charAt(0))
    : /^[aeiou]/iu.test(word) && !CONSONANT_SOUND_U.test(word.toLowerCase());
  return `${vowel ? "an" : "a"} ${label}`;
}

function lowercaseUnlessAcronym(label: string): string {
  const first = label.charAt(0);
  const second = label.charAt(1);
  if (second && second === second.toUpperCase() && second !== second.toLowerCase()) return label;
  return first.toLowerCase() + label.slice(1);
}

function labelledFieldErrorDescriptor(
  code: string,
  label: string,
  locale: string,
  choice: boolean,
  bounds?: { min?: number; max?: number },
): MessageDescriptor | undefined {
  const text = lowercaseUnlessAcronym(label);
  return labelledFieldError(
    code,
    code === "required" || code === "out_of_range" ? withArticle(text, locale) : text,
    choice,
    bounds,
  );
}

export function namedFieldErrorText(
  i18n: I18n,
  error: { code: string; field?: string | undefined },
  label?: string,
  choice?: boolean,
): string {
  const known = label === undefined && error.field ? apiFieldLabel(error.field) : undefined;
  const text = label ?? (known ? i18n._(known.label) : undefined);
  const labelled =
    text !== undefined
      ? labelledFieldErrorDescriptor(
          error.code,
          text,
          i18n.locale,
          choice ?? known?.choice ?? false,
        )
      : undefined;
  if (labelled) return i18n._(labelled);
  const generic = i18n._(fieldErrorMessage(error.code));
  return text !== undefined ? `${text}: ${generic}` : generic;
}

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

/** Props to spread on the field's control (Input, Textarea, Select trigger, Checkbox, ...). */
export type FieldControlProps = {
  id: string;
  name: string;
  required: boolean | undefined;
  "aria-invalid": boolean | undefined;
  "aria-describedby": string | undefined;
};

const ControlErrorContext = createContext<((message: string | null) => void) | null>(null);

/**
 * Inside a FormField: reports an error the control finds itself (DateField text that is not a
 * date) so the field shows it like a validation error (`data-invalid`, error slot, `aria-invalid`).
 * `null` clears it. Returns null outside a FormField (the control shows its own error).
 */
export function useReportControlError() {
  return useContext(ControlErrorContext);
}

/**
 * For a one-off `Field` that is not a FormField (list filters): receives the control's own error
 * (DateField text that is not a date) so the wrapper sets `data-invalid` and shows it in its
 * FieldErrorMessage slot like any other error (F-8, F-17, F-r8-045).
 */
export const ControlErrorScope = ControlErrorContext;

/**
 * One form field (UX §8.1–8.3): label above the control, optional description under the control
 * (one place for every field type, so a row's controls stay aligned and a date field's format hint
 * sits with it), then error text with an icon, `aria-invalid` + `aria-describedby` on the control and `data-invalid` on the wrapper.
 * `required` adds the K-UX13 mark and passes the HTML `required` attribute to the control (forms
 * use `noValidate`, see ApiForm, so the browser does not show its own bubbles).
 *
 *   <form.Field name="name">
 *     {(field) => (
 *       <FormField field={field} label={t`Name`} required description={t`Up to 200 characters`}>
 *         {(control) => (
 *           <Input {...control} value={field.state.value} maxLength={200}
 *             onChange={(e) => field.handleChange(e.target.value)} onBlur={field.handleBlur} />
 *         )}
 *       </FormField>
 *     )}
 *   </form.Field>
 */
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
  /** Select or picker: errors read "Choose <label>" instead of "Enter <label>" (W-16). */
  choice?: boolean;
  description?: ReactNode;
  required?: boolean;
  /** The control is disabled: marks the Field (`data-disabled`) so its label dims with it. */
  disabled?: boolean | undefined;
  className?: string | undefined;
  children: (control: FieldControlProps) => ReactNode;
}) {
  const { i18n } = useLingui();
  const id = useId();
  // Subscribe through the stores (not field.state) so React Compiler memoization never sees a
  // stale mutable object.
  const meta = useStore(field.store, (s) => s.meta);
  const submissionAttempts = useStore(field.form.store, (s) => s.submissionAttempts);
  // An empty value is "missing", not "invalid" (W-25): "Enter work email", not "Enter a valid …".
  const empty = useStore(field.store, (s) => isEmptyValue(s.value));

  const [controlError, setControlError] = useState<string | null>(null);

  const showError = shouldShowFieldError(meta, submissionAttempts);
  // Errors name the field by its label and say how to fix it (W-16, W-25). A label that is not
  // plain text falls back to the API field's label (F-r7-003).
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
  // One error per field (W-25): the control's own error, else the first validation error.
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

/** "Full name" → "full name" for "Enter full name"; acronyms ("KPI", "PIC") stay as they are. */
// English errors read "Enter a title", "Choose an assignee" (F-r4-053, W-16 example "Enter a
// target"); other locales have no article. Plurals ("members") and mass nouns stay bare.
const MASS_NOUNS = new Set([
  "people",
  "progress",
  "text",
  "content",
  "feedback",
  "information",
  "evidence",
]);
// Letters whose spoken name starts with a vowel sound (acronyms: "an ID", "a KPI").
const VOWEL_SOUND_LETTERS = new Set([..."AEFHILMNORSX"]);
const CONSONANT_SOUND_U = /^u(?:n[iu]|s|r|t|k)|^eu|^one\b/u;

function withArticle(label: string, locale: string): string {
  if (!locale.startsWith("en")) return label;
  const word = label.split(/\s+/u)[0] ?? "";
  const last = label.split(/\s+/u).at(-1)?.toLowerCase() ?? "";
  if (MASS_NOUNS.has(last)) return label;
  if (/[^su]s$/u.test(last)) return label; // plural: "members", "notes"
  const acronym = word.length > 1 && word === word.toUpperCase() && /^\p{Lu}/u.test(word);
  const vowel = acronym
    ? VOWEL_SOUND_LETTERS.has(word.charAt(0))
    : /^[aeiou]/iu.test(word) && !CONSONANT_SOUND_U.test(word.toLowerCase());
  return `${vowel ? "an" : "a"} ${label}`;
}

function errorLabel(label: string): string {
  const first = label.charAt(0);
  const second = label.charAt(1);
  if (second && second === second.toUpperCase() && second !== second.toLowerCase()) return label;
  return first.toLowerCase() + label.slice(1);
}

/**
 * The labelled message for one field error code: "Enter a title", "Shorten title", "Choose a
 * division" (W-16, W-25). `label` is the visible label as shown ("Title"); undefined for codes with
 * no labelled form.
 */
function labelledFieldErrorDescriptor(
  code: string,
  label: string,
  locale: string,
  choice: boolean,
  bounds?: { min?: number; max?: number },
): MessageDescriptor | undefined {
  const text = errorLabel(label);
  return labelledFieldError(
    code,
    // "Enter a title" but "Shorten title" / "Enter a valid title" (no double article).
    code === "required" || code === "out_of_range" ? withArticle(text, locale) : text,
    choice,
    bounds,
  );
}

/**
 * Translated text of a server field error that names its field (F-r7-003): for one-off controls
 * outside FormField and for 422 errors that match no form field. `label` is the visible label; when
 * omitted, the label of the API `field` path is used; the generic message only for unknown fields.
 */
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
  // Codes with no labelled form ("This field can’t be changed here") still name the field.
  return text !== undefined ? `${text}: ${generic}` : generic;
}

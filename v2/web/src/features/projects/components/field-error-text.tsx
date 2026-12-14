// Error text for a form field that has no control of its own (an array: "Too many items").
import { useLingui } from "@lingui/react";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";
import { CircleAlertIcon } from "lucide-react";

import { fieldErrorDescriptor, shouldShowFieldError } from "@/shared/forms/field-errors";

export function FieldErrorText({ field }: { field: AnyFieldApi }) {
  const { i18n } = useLingui();
  const meta = useStore(field.store, (s) => s.meta);
  const attempts = useStore(field.form.store, (s) => s.submissionAttempts);
  if (!shouldShowFieldError(meta, attempts)) return null;
  const messages = [
    ...new Set(
      meta.errors
        .map(fieldErrorDescriptor)
        .map((m) => (m === undefined ? "" : typeof m === "string" ? m : i18n._(m))),
    ),
  ].filter(Boolean);
  if (messages.length === 0) return null;
  return (
    <p role="alert" className="flex gap-1.5 text-sm text-destructive">
      <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {messages.join(" ")}
    </p>
  );
}

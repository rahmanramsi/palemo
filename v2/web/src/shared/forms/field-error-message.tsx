// The one field error slot (UX §8.1, F-8, IA-28): icon + red text, rendered AFTER the control and
// its FieldDescription/hint in every form, so the error never jumps above the hint. FormField uses
// it; one-off fields (checklist add/rename, settings sections, DateField's own error) use it too.
import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

export function FieldErrorMessage({
  id,
  messages,
  alert = false,
}: {
  id?: string | undefined;
  messages: readonly ReactNode[];
  /** Announce at once (errors that appear without a submit, e.g. a server reply to an inline add). */
  alert?: boolean;
}) {
  if (messages.length === 0) return null;
  return (
    <div
      id={id}
      data-slot="field-error"
      role={alert ? "alert" : undefined}
      className="flex gap-1.5 text-sm text-destructive"
    >
      <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {messages.length === 1 ? (
        <p className="min-w-0 [overflow-wrap:anywhere]">{messages[0]}</p>
      ) : (
        <ul className="grid min-w-0 gap-0.5 [overflow-wrap:anywhere]">
          {messages.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

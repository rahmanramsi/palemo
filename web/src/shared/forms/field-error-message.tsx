import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

export function FieldErrorMessage({
  id,
  messages,
  alert = false,
}: {
  id?: string | undefined;
  messages: readonly ReactNode[];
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

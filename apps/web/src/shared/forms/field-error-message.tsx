import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

const reservedClass = "-mb-2 min-h-5";

export function FieldErrorMessage({
  id,
  messages,
  alert = false,
  reserve = false,
}: {
  id?: string | undefined;
  messages: readonly ReactNode[];
  alert?: boolean;
  reserve?: boolean;
}) {
  if (messages.length === 0)
    return reserve ? <div aria-hidden="true" className={reservedClass} /> : null;
  return (
    <div
      id={id}
      data-slot="field-error"
      role={alert ? "alert" : undefined}
      className={cn("flex gap-1.5 text-sm text-destructive", reserve && reservedClass)}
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

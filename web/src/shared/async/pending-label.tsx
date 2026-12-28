import { Loader2Icon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

const cell = "col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5";

export function PendingLabel({
  pending,
  children,
  pendingLabel,
}: {
  pending: boolean;
  children: ReactNode;
  pendingLabel: ReactNode;
}) {
  return (
    <span className="inline-grid">
      <span className={cn(cell, pending && "invisible")}>{children}</span>
      <span className={cn(cell, !pending && "invisible")}>
        {pending ? (
          <Loader2Icon
            aria-hidden="true"
            className="animate-spin transition-opacity delay-300 duration-150 starting:opacity-0 motion-reduce:animate-none"
          />
        ) : (
          <svg aria-hidden="true" />
        )}
        {pendingLabel}
      </span>
    </span>
  );
}

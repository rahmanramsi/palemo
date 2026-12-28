import type { ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

export function DetailSection({
  id,
  title,
  action,
  children,
  card = false,
  small = false,
  className,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
  card?: boolean;
  small?: boolean;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "grid min-w-0 grid-cols-1 content-start gap-3",
        card && "rounded-xl border bg-card p-4",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={id}
          tabIndex={-1}
          className={cn(
            "font-heading font-semibold outline-none",
            small ? "text-sm" : card ? "text-base" : "text-lg",
          )}
        >
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

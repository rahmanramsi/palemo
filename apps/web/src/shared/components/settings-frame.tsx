import type { ReactNode, Ref } from "react";

import { cn } from "@/shared/lib/utils";

export function SettingsSections({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 max-w-[40rem] grid-cols-1 gap-4">{children}</div>;
}

export function SettingsCard({
  id,
  heading,
  headingRef,
  value,
  action,
  className,
  children,
}: {
  id: string;
  heading: string;
  headingRef?: Ref<HTMLHeadingElement>;
  value?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn("grid min-w-0 grid-cols-1 gap-1.5 rounded-lg border bg-card p-4", className)}
    >
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h2
            ref={headingRef}
            id={id}
            tabIndex={-1}
            className="min-w-0 font-heading text-sm font-semibold [overflow-wrap:anywhere] outline-none"
          >
            {heading}
          </h2>
          {value}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export const settingsRowClass =
  "flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t py-2 first:border-t-0";

export function SettingsRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={settingsRowClass}>
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-end [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

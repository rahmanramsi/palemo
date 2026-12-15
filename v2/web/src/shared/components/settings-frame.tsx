import type { ReactNode, Ref } from "react";

import { cn } from "@/shared/lib/utils";

export const settingsPageClass = "grid min-w-0 grid-cols-1";

export function SettingsPage({ children }: { children: ReactNode }) {
  return <div className={settingsPageClass}>{children}</div>;
}

export function SettingsSections({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 max-w-3xl grid-cols-1 gap-6">{children}</div>;
}

export function SettingsCard({
  id,
  heading,
  headingRef,
  action,
  className,
  children,
}: {
  id: string;
  heading: string;
  headingRef?: Ref<HTMLHeadingElement>;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn("grid min-w-0 gap-4 rounded-xl border bg-card p-4 md:p-6", className)}
    >
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
        <h2
          ref={headingRef}
          id={id}
          tabIndex={-1}
          className="min-w-0 font-heading text-lg font-semibold [overflow-wrap:anywhere] outline-none"
        >
          {heading}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

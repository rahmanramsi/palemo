// The one frame of every settings page (IA-24, IA-26, F-r4-041): personal settings (/settings),
// organization settings (/org/settings) and the Ecopa integration configuration (/platform/ecopa)
// share the section column width and the section card, so they cannot drift apart.
import type { ReactNode, Ref } from "react";

import { cn } from "@/shared/lib/utils";

/**
 * Settings page wrapper. The header and the sibling links stay full width, as on the non-settings
 * sibling pages (/org, /platform/ecopa/sync), so they don't move between siblings (IA-36,
 * F-r6-011); only the section cards are capped (SettingsSections).
 */
export const settingsPageClass = "grid min-w-0 grid-cols-1";

/** Page wrapper: header (and section nav) first, then the section cards. */
export function SettingsPage({ children }: { children: ReactNode }) {
  return <div className={settingsPageClass}>{children}</div>;
}

/** The stack of section cards under the header: the one capped column width of settings. */
export function SettingsSections({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 max-w-3xl grid-cols-1 gap-6">{children}</div>;
}

/** One settings section: a titled card; `action` sits at the end of the heading row ("Edit"). */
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

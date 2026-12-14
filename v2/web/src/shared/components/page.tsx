import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";
import type { ReactNode } from "react";

import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";

export { PAGE_HEADING_ID };

/**
 * Page heading: the <h1> that receives focus after navigation (tabIndex -1). `actions`: the page's
 * primary action (e.g. "Create division"), at the end of the heading row and under it when it wraps on
 * a phone; one slot for every list page (IA-26, IA-28, F-r4-035).
 */
export function PageHeader({
  title,
  eyebrow,
  description,
  actions,
  breadcrumb,
}: {
  title: MessageDescriptor;
  eyebrow?: ReactNode;
  /** Level-2 pages (IA-26, D-19, F-r4-036): the shared `DetailBreadcrumb` above the h1. */
  breadcrumb?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  const { i18n } = useLingui();
  return (
    // min-w-0 + overflow-wrap:anywhere: a long record name in the eyebrow or description wraps
    // instead of widening the page (break-ui: 2 027 px / 1 618 px at 1440).
    <header className="mb-6 flex min-w-0 flex-wrap items-start justify-between gap-3 md:mb-8">
      <div className="grid min-w-0 flex-1 basis-60 gap-2">
        {breadcrumb}
        {eyebrow ? <p className="eyebrow min-w-0 [overflow-wrap:anywhere]">{eyebrow}</p> : null}
        <h1
          id={PAGE_HEADING_ID}
          tabIndex={-1}
          className="w-fit max-w-full text-[clamp(1.75rem,3vw,2.25rem)] font-bold tracking-[-0.02em] scroll-mt-(--shell-header-h)"
        >
          {i18n._(title)}
        </h1>
        {description ? (
          <p className="max-w-[65ch] min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

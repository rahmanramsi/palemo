import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";
import type { ReactNode } from "react";

import { PageTitleRow } from "@/shared/components/page-header-lead";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";

export { PAGE_HEADING_ID };

export function PageHeader({
  title,
  eyebrow,
  description,
  actions,
  breadcrumb,
}: {
  title: MessageDescriptor;
  eyebrow?: ReactNode;
  breadcrumb?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  const { i18n } = useLingui();
  return (
    <header className="mb-6 flex min-w-0 flex-wrap items-start justify-between gap-3 md:mb-8">
      <div className="grid min-w-0 flex-1 basis-60 gap-2">
        {breadcrumb}
        {eyebrow ? <p className="eyebrow min-w-0 [overflow-wrap:anywhere]">{eyebrow}</p> : null}
        <PageTitleRow>
          <h1
            id={PAGE_HEADING_ID}
            tabIndex={-1}
            className="w-fit max-w-full text-[clamp(1.75rem,3vw,2.25rem)] font-bold tracking-[-0.02em]"
          >
            {i18n._(title)}
          </h1>
        </PageTitleRow>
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

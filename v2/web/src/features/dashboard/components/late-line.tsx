import type { LinkOptions } from "@tanstack/react-router";
import { ClockIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ActiveDivisionLink } from "@/app/active-division";

const lateLinkClass =
  "relative z-10 inline-flex min-h-6 items-center gap-1 rounded-sm font-medium text-status-late underline underline-offset-4 hover:decoration-2 pointer-coarse:min-h-11";

export function LateLine({
  children,
  link,
  divisionId,
}: {
  children: ReactNode;
  link: LinkOptions | undefined;
  divisionId: string;
}) {
  const content = (
    <>
      <ClockIcon aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </>
  );
  return link ? (
    <ActiveDivisionLink {...link} divisionId={divisionId} className={lateLinkClass}>
      {content}
    </ActiveDivisionLink>
  ) : (
    <span className="inline-flex min-h-6 items-center gap-1 font-medium text-status-late">
      {content}
    </span>
  );
}

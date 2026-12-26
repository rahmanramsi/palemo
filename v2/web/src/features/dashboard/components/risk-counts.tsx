import type { LinkOptions } from "@tanstack/react-router";
import { AlertTriangleIcon, ClockIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ActiveDivisionLink } from "@/app/active-division";
import { cn } from "@/shared/lib/utils";

const riskLinkClass =
  "relative z-10 inline-flex min-h-6 items-center gap-1 rounded-sm font-medium underline underline-offset-4 hover:decoration-2 pointer-coarse:min-h-11";

export function RiskLine({
  status,
  children,
  link,
  divisionId,
}: {
  status: "late" | "at_risk";
  children: ReactNode;
  link: LinkOptions | undefined;
  divisionId: string;
}) {
  const Icon = status === "late" ? ClockIcon : AlertTriangleIcon;
  const tone = status === "late" ? "text-status-late" : "text-status-at-risk";
  const content = (
    <>
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </>
  );
  return link ? (
    <ActiveDivisionLink {...link} divisionId={divisionId} className={cn(riskLinkClass, tone)}>
      {content}
    </ActiveDivisionLink>
  ) : (
    <span className={cn("inline-flex min-h-6 items-center gap-1 font-medium", tone)}>
      {content}
    </span>
  );
}

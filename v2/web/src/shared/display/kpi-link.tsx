// The KPI name as a link to KPI detail `/kpis/$kpiId` (contract-web.md §B: "a KPI name anywhere is
// a link to KPI detail"). Frozen shared interface (contract author); changes go through D.
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

const linkClass =
  "[overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline";

export function KpiLink({
  kpiId,
  children,
  className,
  title,
}: {
  kpiId: string;
  /** Usually the KPI name. */
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <Link
      to="/kpis/$kpiId"
      params={{ kpiId }}
      className={cn(linkClass, className)}
      {...(title ? { title } : {})}
    >
      {children}
    </Link>
  );
}

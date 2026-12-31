import { Link } from "@tanstack/react-router";
import type { MouseEvent, ReactNode } from "react";

import { openRecord } from "@/app/shell/open-record";
import { isPlainClick } from "@/shared/lib/plain-click";
import { cn } from "@/shared/lib/utils";

const linkClass =
  "[overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline";

export function openKpiInPlace(event: MouseEvent, id: string) {
  if (isPlainClick(event) && openRecord({ kind: "kpi", id })) event.preventDefault();
}

export function KpiLink({
  kpiId,
  children,
  inPlace = false,
  className,
  title,
}: {
  kpiId: string;
  children: ReactNode;
  inPlace?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <Link
      to="/kpis/$kpiId"
      params={{ kpiId }}
      className={cn(linkClass, className)}
      {...(inPlace ? { onClick: (event: MouseEvent) => openKpiInPlace(event, kpiId) } : {})}
      {...(title ? { title } : {})}
    >
      {children}
    </Link>
  );
}

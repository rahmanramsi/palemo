import type { ReactNode } from "react";

import { KpiLink } from "@/shared/display/kpi-link";
import { cn } from "@/shared/lib/utils";

export function RecordKpiLink({
  kpiId,
  className,
  children,
}: {
  kpiId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <KpiLink
      inPlace
      kpiId={kpiId}
      className={cn(
        "relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3",
        className,
      )}
    >
      {children}
    </KpiLink>
  );
}

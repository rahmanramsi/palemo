import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { getListKpisQueryOptions, useListKpis } from "@/api/generated/endpoints/kpis/kpis";
import type { ListKpisParams } from "@/api/generated/model/listKpisParams";
import { ActiveDivisionLink } from "@/app/active-division";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { openKpiInPlace } from "@/shared/display/kpi-link";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import { cn } from "@/shared/lib/utils";

const SHOWN = 10;
const STALE_MS = 60_000;

export type KpiMenuFilter = { risk: "late" } | { needs_checkin: true } | { without_pic: true };

export function KpiMenu({
  divisionId,
  year,
  filter,
  count,
  heading,
  label,
  late = false,
}: {
  divisionId: string;
  year: number;
  filter: KpiMenuFilter;
  count: number;
  heading: string;
  label: string;
  late?: boolean;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const params: ListKpisParams = { division_id: divisionId, year, limit: SHOWN, ...filter };
  const query = useListKpis(params, { query: { enabled: open, staleTime: STALE_MS } });
  const prefetch = () =>
    void queryClient.prefetchQuery({ ...getListKpisQueryOptions(params), staleTime: STALE_MS });
  if (count === 0) return <span>{label}</span>;
  const kpis = query.data?.items;
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        aria-label={`${heading}, ${label}`}
        onPointerEnter={prefetch}
        onFocus={prefetch}
        className={cn(
          "inline-flex min-h-6 min-w-6 items-center justify-end rounded-sm font-numeric font-medium tabular-nums underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11",
          late ? "text-status-late" : "text-foreground",
        )}
      >
        {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{heading}</DropdownMenuLabel>
          {kpis
            ? kpis.map(({ kpi }) => (
                <DropdownMenuItem
                  key={kpi.id}
                  render={
                    <Link
                      to="/kpis/$kpiId"
                      params={{ kpiId: kpi.id }}
                      onClick={(event) => openKpiInPlace(event, kpi.id)}
                    />
                  }
                >
                  <span className="line-clamp-2">{kpi.name}</span>
                </DropdownMenuItem>
              ))
            : null}
        </DropdownMenuGroup>
        {kpis ? null : query.error ? (
          <>
            <p role="alert" className="px-1.5 py-1 text-sm">{t`KPIs couldn’t be loaded`}</p>
            <DropdownMenuItem closeOnClick={false} onClick={() => void query.refetch()}>
              {t`Try again`}
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <LoadingStatus />
            {Array.from({ length: Math.min(count, SHOWN) }, (_, i) => (
              <div key={i} className="px-1.5 py-1 text-sm pointer-coarse:py-2.5">
                <SkeletonText width="70%" />
              </div>
            ))}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          render={
            <ActiveDivisionLink
              divisionId={divisionId}
              to="/division/kpis"
              search={{ from: "overview", year, ...filter }}
            />
          }
        >
          {t`View all`}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

import type { ReactNode } from "react";

import { YearSelect } from "@/features/dashboard/components/dashboard-controls";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { PageHeaderLead } from "@/shared/components/page-header-lead";
import type { DetailCrumb } from "@/shared/detail/detail-page";
import { TopBarCrumbs } from "@/shared/detail/top-bar-crumbs";
import { cn } from "@/shared/lib/utils";

export function OverviewFrame({
  year,
  title,
  heading = title,
  crumbs = [],
  guide,
  actions,
  children,
}: {
  year: number;
  title: string;
  heading?: ReactNode;
  crumbs?: readonly DetailCrumb[];
  guide?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const list = useListSearch();
  const setYear = (next: number | undefined) => list.setFilters({ year: next });
  const controlsBelowOnPhone = crumbs.length > 0;
  return (
    <div
      data-slot="overview-frame"
      className="-mx-4 -mt-6 min-w-0 md:-mx-[clamp(28px,5vw,72px)] md:-mt-9"
    >
      <div
        data-slot="overview-top-bar"
        className={cn(
          "sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4",
          controlsBelowOnPhone && "max-sm:gap-1 max-sm:pe-2",
        )}
      >
        <PageHeaderLead />
        <TopBarCrumbs crumbs={crumbs} current={title} />
        <h1
          id={PAGE_HEADING_ID}
          tabIndex={-1}
          title={title}
          className="line-clamp-2 min-w-0 text-sm/5 font-semibold [overflow-wrap:anywhere] sm:line-clamp-1 sm:text-base"
        >
          {heading}
        </h1>
        <div className={cn("flex items-center", controlsBelowOnPhone && "max-sm:hidden")}>
          {guide}
        </div>
        <div className="ms-auto flex shrink-0 items-center gap-2">
          <YearSelect
            year={year}
            onChange={setYear}
            className={cn("w-24 shrink-0", controlsBelowOnPhone && "max-sm:hidden")}
          />
          {actions}
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4 pt-4">
        {controlsBelowOnPhone ? (
          <div className="flex items-center justify-between gap-2 sm:hidden">
            <YearSelect year={year} onChange={setYear} className="w-24" />
            {guide}
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}

import type { ReactNode } from "react";

import { YearSelect } from "@/features/dashboard/components/dashboard-controls";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { PageFrame } from "@/shared/components/page-frame";
import type { DetailCrumb } from "@/shared/detail/crumb";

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
  return (
    <PageFrame
      title={title}
      crumbs={crumbs}
      help={guide ? <span className="contents max-sm:*:-mx-1">{guide}</span> : undefined}
      controls={<YearSelect year={year} onChange={setYear} className="w-20 shrink-0 sm:w-24" />}
      actions={actions}
    >
      {children}
    </PageFrame>
  );
}

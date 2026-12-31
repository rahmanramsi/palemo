import type { ReactNode } from "react";

import { YearSelect } from "@/features/dashboard/components/dashboard-controls";
import { PanelBody } from "@/features/dashboard/panel/panel-body";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { PageFrame } from "@/shared/components/page-frame";
import type { DetailCrumb } from "@/shared/detail/crumb";

export function OverviewFrame({
  year,
  title,
  pending = false,
  crumbs = [],
  guide,
  lead,
  toolbar,
  scrollName,
  children,
}: {
  year: number;
  title: string;
  pending?: boolean;
  crumbs?: readonly DetailCrumb[];
  guide?: ReactNode;
  lead?: ReactNode;
  toolbar?: ReactNode;
  scrollName: string;
  children: ReactNode;
}) {
  const list = useListSearch();
  const setYear = (next: number) => list.setFilters({ year: next });
  return (
    <PageFrame
      title={title}
      pending={pending}
      crumbs={crumbs}
      body="fill"
      help={guide ? <span className="contents max-sm:*:-me-1">{guide}</span> : undefined}
      controls={
        <>
          {lead}
          <YearSelect year={year} onChange={setYear} className="w-22 shrink-0 sm:w-24" />
        </>
      }
    >
      <PanelBody name={scrollName} toolbar={toolbar}>
        {children}
      </PanelBody>
    </PageFrame>
  );
}

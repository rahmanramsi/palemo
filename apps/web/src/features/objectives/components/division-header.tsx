import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import { useSetOwnedNavArea } from "@/app/shell/use-page-title";
import { ArchivedRow } from "@/features/objectives/components/division-archived-row";
import { useDivisionArea } from "@/features/objectives/division-area";
import { DivisionToolsMenu } from "@/features/objectives/goals/division-tools-menu";
import { currentYear } from "@/features/objectives/year";
import { LoadingStatus } from "@/shared/async/skeletons";
import { PageFrame } from "@/shared/components/page-frame";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { useOriginCrumbs } from "@/shared/detail/origin-crumbs";
import { recallListSearch } from "@/shared/lib/list-memory";

function useDivisionCrumbs(division: Division | undefined): DetailCrumb[] {
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  if (!area.parent) return [];
  const search: Record<string, unknown> = recallListSearch(area.to, {});
  if (division) {
    if (division.archived_at !== null) search.archived = true;
    else delete search.archived;
  }
  return [{ label: i18n._(area.label), link: { to: area.to, search } }];
}

export function DivisionFrame({
  division,
  divisionId,
  year: yearParam,
  children,
}: {
  division: Division | undefined;
  divisionId: string;
  year?: number | undefined;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  const year = yearParam ?? currentYear();
  const crumbs = useOriginCrumbs(
    useDivisionCrumbs(division),
    division ? { id: division.id, name: division.name } : undefined,
  );
  useSetOwnedNavArea(area.to === "/divisions" ? "/divisions" : undefined);
  return (
    <PageFrame
      title={division?.name ?? t`Teams`}
      pending={!division}
      documentTitle={
        division ? `${division.name} – ${t`Teams`} – ${i18n._(area.label)}` : undefined
      }
      crumbs={crumbs}
      actions={<DivisionToolsMenu division={division} divisionId={divisionId} year={year} />}
    >
      {division ? <ArchivedRow key={division.id} division={division} /> : <LoadingStatus />}
      {children}
    </PageFrame>
  );
}

import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useActiveDivisionId, useSwitchActiveDivision } from "@/app/active-division";
import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import {
  DivisionMap,
  DivisionObjectives,
} from "@/features/objectives/components/division-objectives";
import { LateFilter } from "@/features/objectives/components/goal-list";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { useDivisionArea, useDivisionAreaLabel } from "@/features/objectives/division-area";
import { useDivisionDetail } from "@/features/objectives/queries";
import { useDivisionGoals } from "@/features/objectives/use-division-goals";
import { currentYear } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { PageFrame } from "@/shared/components/page-frame";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { DetailUnavailable } from "@/shared/detail/detail-states";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const routeApi = getRouteApi("/_app/division/");

export function DivisionPageProblem({
  divisionId,
  division,
}: {
  divisionId: string | null;
  division: { error: unknown; refetch: () => unknown };
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const divisionArea = useDivisionArea();
  const areaName = i18n._(useDivisionAreaLabel());
  if (divisionId && isUnavailableError(division.error)) {
    return (
      <DetailUnavailable
        title={t`Division not available`}
        list={{
          label: t`Go to ${areaName}`,
          link: divisionArea.to === "/org" ? { to: "/org" } : { to: "/" },
        }}
      />
    );
  }
  return (
    <PageFrame title={areaName}>
      {!divisionId ? (
        <EmptyState kind="no-data" title={t`No division yet`} />
      ) : (
        <ErrorState
          error={division.error}
          title={t`Division couldn’t be loaded`}
          onRetry={() => void division.refetch()}
        />
      )}
    </PageFrame>
  );
}

function useDivisionFromAddress(): string | null {
  const { division: requested, mission } = routeApi.useSearch();
  const activeId = useActiveDivisionId();
  const { switchTo, isPending } = useSwitchActiveDivision();
  const navigate = useNavigate();
  const asked = useRef<string | undefined>(undefined);
  const reached = useRef<string | undefined>(undefined);
  const settle = useEffectEvent((divisionId: string) => {
    const leftSince = reached.current === divisionId && divisionId !== activeId;
    if (divisionId !== activeId && !leftSince) {
      if (asked.current === divisionId) return;
      asked.current = divisionId;
      switchTo(divisionId);
      return;
    }
    reached.current = divisionId;
    if (!leftSince && (isPending || mission)) return;
    void navigate({
      from: "/division/",
      to: ".",
      search: (prev) => ({
        ...prev,
        division: undefined,
        ...(leftSince ? { mission: undefined } : {}),
      }),
      state: true,
      replace: true,
      resetScroll: false,
    });
  });
  useEffect(() => {
    if (requested) {
      settle(requested);
      return;
    }
    asked.current = undefined;
    reached.current = undefined;
  }, [requested, activeId, isPending, mission]);
  return requested ?? activeId;
}

export function DivisionPage() {
  const search = routeApi.useSearch();
  const access = useObjectiveAccess();
  const phone = useIsMobile();
  const [zoomSlot, setZoomSlot] = useState<HTMLElement | null>(null);
  const year = search.year ?? currentYear();
  const divisionId = useDivisionFromAddress();
  const division = useDivisionDetail(divisionId ?? undefined);
  const onMap = search.view === "map";
  const late = search.risk === "late" && !onMap;
  const goals = useDivisionGoals({
    divisionId: divisionId ?? undefined,
    year,
    late,
    selected: undefined,
  });

  if (!divisionId || division.isError)
    return <DivisionPageProblem divisionId={divisionId} division={division} />;

  const content = {
    division: division.data,
    divisionId,
    year,
    goals,
    canCreate: access.canCreate(division.data, year) === true,
    canManage: access.canManage(division.data) === true,
    canEditMissions: access.canEditStatement(division.data),
  };
  return (
    <DivisionFrame
      division={division.data}
      divisionId={divisionId}
      section={onMap ? "map" : "objectives"}
      year={search.year}
      body="fill"
      tools={
        onMap ? (
          <span ref={setZoomSlot} className="flex min-h-9 min-w-30 pointer-coarse:min-h-11" />
        ) : phone ? (
          <LateFilter
            divisionId={divisionId}
            year={year}
            late={late}
            disabled={goals.objectiveCount === 0 && !late}
          />
        ) : null
      }
      help={
        <ReadingGuide topics={year < currentYear() ? ["achievement", "late"] : ["achievement"]} />
      }
    >
      {onMap ? (
        <DivisionMap key={divisionId} {...content} zoomSlot={zoomSlot} />
      ) : (
        <DivisionObjectives key={divisionId} {...content} />
      )}
    </DivisionFrame>
  );
}

import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { DownloadIcon, FileSpreadsheetIcon, HashIcon, HistoryIcon, InfoIcon } from "lucide-react";
import { Suspense, useRef, useState, type ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import { useActiveDivisionId, useSwitchActiveDivision } from "@/app/active-division";
import { useSetOwnedNavArea } from "@/app/shell/use-page-title";
import { RecordActivitySheet, useRecordActivity } from "@/features/audit/record-activity-sheet";
import { useExportObjectivesFile } from "@/features/objective-import/export";
import { useObjectiveAccess } from "@/features/objectives/access";
import { ArchivedRow } from "@/features/objectives/components/division-archived-row";
import { DivisionAbout } from "@/features/objectives/components/division-about";
import { DivisionSectionNav } from "@/features/objectives/components/division-section-nav";
import { DivisionStatementDialog } from "@/features/objectives/components/division-statement-dialog";
import { useDivisionArea } from "@/features/objectives/division-area";
import { yearCounts, type YearCounts } from "@/features/objectives/mission-list";
import { useMissionSummary } from "@/features/objectives/missions";
import { currentYear, yearOptions } from "@/features/objectives/year";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import { PageFrame } from "@/shared/components/page-frame";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { useOriginCrumbs } from "@/shared/detail/origin-crumbs";
import { useSidePanel } from "@/shared/detail/side-panel-state";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { SelectField } from "@/shared/forms/select-field";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { recallListSearch } from "@/shared/lib/list-memory";
import { PanelSheet } from "@/shared/overlays/panel-sheet";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const DivisionPrefixDialog = lazyWithRetry(
  () => import("@/features/org/components/division-prefix-dialog"),
);
const AddMemberDialog = lazyWithRetry(
  () => import("@/features/objectives/components/add-member-dialog"),
);

export type DivisionSection = "objectives" | "kpis" | "members" | "teams";

const sectionLabels: Record<DivisionSection, MessageDescriptor> = {
  objectives: msg`Objectives`,
  kpis: msg`KPIs`,
  members: msg`Members`,
  teams: msg`Teams`,
};

const PANEL_ID = "division-about-panel";
const PANEL_STORAGE_KEY = "palemo-division-about";
const WIDE_TABLE_PANEL_STORAGE_KEY = "palemo-division-about-kpis";

function useDivisionCrumbs(division: Division | undefined): DetailCrumb[] {
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  if (!area.parent) return [];
  const search: Record<string, unknown> = recallListSearch(area.to, {});
  if (area.to === "/org" && division) {
    if (division.archived_at !== null) search.archived = true;
    else delete search.archived;
  }
  return [{ label: i18n._(area.label), link: { to: area.to, search } }];
}

function useYearCounts(
  divisionId: string | undefined,
  division: Division | undefined,
  year: number,
): Partial<YearCounts> {
  const summary = useMissionSummary(divisionId, year);
  if (summary.data) return yearCounts(summary.data.items);
  return division && year === currentYear() ? { objectives: division.objective_count } : {};
}

function YearField({ section, year }: { section: DivisionSection; year: number }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const listFollowsYear = section === "objectives" || section === "kpis";
  return (
    <FilterLabels hidden>
      <SelectField
        label={t`Year`}
        numeric
        className="w-24 shrink-0"
        value={String(year)}
        options={yearOptions(year).map((y) => ({ value: String(y), label: String(y) }))}
        onChange={(value) => {
          const next = value ? Number(value) : currentYear();
          const update = (prev: Record<string, unknown>) => ({
            ...prev,
            year: next === currentYear() ? undefined : next,
            ...(listFollowsYear ? { mission: undefined, cursor: undefined } : {}),
          });
          void navigate({ to: ".", search: update as never, resetScroll: false });
        }}
      />
    </FilterLabels>
  );
}

function useDivisionMenu({
  division,
  year,
  aboutInMenu,
  onPrefix,
  onAbout,
}: {
  division: Division | undefined;
  year: number;
  aboutInMenu: boolean;
  onPrefix: () => void;
  onAbout: () => void;
}): DetailAction[] {
  const { t } = useLingui();
  const navigate = useNavigate();
  const access = useObjectiveAccess();
  const activeId = useActiveDivisionId();
  const switcher = useSwitchActiveDivision();
  const activity = useRecordActivity();
  const exportFile = useExportObjectivesFile(division?.id, year);
  if (!division) return [];
  const openImport = () => {
    if (division.id !== activeId) switcher.switchTo(division.id);
    void navigate({
      to: "/division/import",
      search: { year: year === currentYear() ? undefined : year },
    });
  };
  const canChangePrefix =
    division.archived_at === null && division.permissions.can_change_task_prefix === true;
  return [
    ...(aboutInMenu
      ? [{ id: "about", label: t`About division`, icon: InfoIcon, onSelect: onAbout }]
      : []),
    { id: "activity", label: t`Activity`, icon: HistoryIcon, onSelect: activity.open },
    ...(canChangePrefix
      ? [
          {
            id: "task-prefix",
            label: t`Change task number prefix`,
            icon: HashIcon,
            onSelect: onPrefix,
          },
        ]
      : []),
    ...(access.canManage(division) === true
      ? [
          {
            id: "import",
            label: t`Import from Excel`,
            icon: FileSpreadsheetIcon,
            onSelect: openImport,
          },
        ]
      : []),
    {
      id: "export",
      label: t`Export Excel`,
      icon: DownloadIcon,
      onSelect: () => void exportFile.run(),
    },
  ];
}

export function DivisionFrame({
  division,
  divisionId,
  section,
  year: yearParam,
  children,
}: {
  division: Division | undefined;
  divisionId: string | undefined;
  section: DivisionSection;
  year?: number | undefined;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  const access = useObjectiveAccess();
  const year = yearParam ?? currentYear();
  const counts = useYearCounts(divisionId, division, year);
  const crumbs = useOriginCrumbs(
    useDivisionCrumbs(division),
    division ? { id: division.id, name: division.name } : undefined,
  );
  useSetOwnedNavArea(area.to === "/org" ? "/org" : undefined);
  const [frameRef, sidePanel] = useSidePanel(
    section === "kpis" ? WIDE_TABLE_PANEL_STORAGE_KEY : PANEL_STORAGE_KEY,
    { openAtFirst: section !== "kpis" },
  );
  const about = useOverlayParam("about");
  const aboutOpen = about.value === "division" && !sidePanel.fits && division !== undefined;
  const aboutMounted = useMountAfterFirstOpen(aboutOpen);
  const menuRef = useRef<HTMLButtonElement>(null);
  const [prefixOpen, setPrefixOpen] = useState(false);
  const prefixMounted = useMountAfterFirstOpen(prefixOpen);
  const [choosingSupervisor, setChoosingSupervisor] = useState(false);
  const supervisorMounted = useMountAfterFirstOpen(choosingSupervisor);
  const menu = useDivisionMenu({
    division,
    year,
    aboutInMenu: !sidePanel.fits,
    onPrefix: () => setPrefixOpen(true),
    onAbout: () => about.open("division"),
  });
  const mayChooseSupervisor =
    division?.archived_at === null && division.permissions.can_manage_supervisors === true;
  const aboutContent = division ? (
    <DivisionAbout
      division={division}
      onAddVision={access.canEditStatement(division) ? () => about.open("vision") : undefined}
      onChooseSupervisor={mayChooseSupervisor ? () => setChoosingSupervisor(true) : undefined}
    />
  ) : (
    <div aria-hidden="true" className="grid gap-3">
      <SkeletonText width="4rem" className="h-5" />
      <SkeletonText width="12rem" className="h-5" />
      <SkeletonText width="10rem" className="h-5" />
    </div>
  );
  return (
    <PageFrame
      title={division?.name ?? i18n._(sectionLabels[section])}
      pending={!division}
      documentTitle={
        division
          ? `${division.name} – ${i18n._(sectionLabels[section])} – ${i18n._(area.label)}`
          : undefined
      }
      crumbs={crumbs}
      frameRef={frameRef}
      controls={<YearField section={section} year={year} />}
      actions={
        division ? (
          <DetailOverflowMenu actions={menu} variant="ghost" triggerRef={menuRef} />
        ) : (
          <span aria-hidden="true" className="size-9 shrink-0 pointer-coarse:size-11" />
        )
      }
      tabs={
        <DivisionSectionNav
          divisionId={divisionId}
          year={yearParam}
          division={division}
          counts={counts}
          className="px-4 md:[&_a]:min-h-10 md:pointer-coarse:[&_a]:min-h-11"
        />
      }
      panel={{ id: PANEL_ID, label: t`About division`, state: sidePanel, content: aboutContent }}
      after={
        <>
          {division ? null : <LoadingStatus />}
          {division ? (
            <>
              <DivisionStatementDialog key={division.id} division={division} />
              <RecordActivitySheet
                type="division"
                id={division.id}
                version={division.version}
                recordName={division.name}
                finalFocus={menuRef}
              />
            </>
          ) : null}
          {aboutMounted ? (
            <PanelSheet
              open={aboutOpen}
              onClose={() => about.close()}
              title={t`About division`}
              description={division?.name}
              finalFocus={menuRef}
            >
              {aboutContent}
            </PanelSheet>
          ) : null}
          {division && prefixMounted ? (
            <Suspense fallback={null}>
              <DivisionPrefixDialog
                open={prefixOpen}
                onClose={() => setPrefixOpen(false)}
                division={division}
              />
            </Suspense>
          ) : null}
          {division && supervisorMounted ? (
            <Suspense fallback={null}>
              <AddMemberDialog
                divisionId={division.id}
                canAddSupervisor
                asSupervisor
                open={choosingSupervisor}
                onClose={() => setChoosingSupervisor(false)}
              />
            </Suspense>
          ) : null}
        </>
      }
    >
      {division ? <ArchivedRow key={`archived-${division.id}`} division={division} /> : null}
      {children}
    </PageFrame>
  );
}

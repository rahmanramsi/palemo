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
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { PageHeaderLead } from "@/shared/components/page-header-lead";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import {
  noteSkeletonHeadingFocus,
  useDetailDocumentTitle,
  useTakeOverHeadingFocus,
} from "@/shared/detail/detail-nav";
import type { DetailCrumb } from "@/shared/detail/detail-page";
import { useOriginCrumbs } from "@/shared/detail/origin-crumbs";
import { SidePanel, SidePanelToggle, sidePanelColumnsClass } from "@/shared/detail/side-panel";
import { useSidePanel } from "@/shared/detail/side-panel-state";
import { TopBarCrumbs } from "@/shared/detail/top-bar-crumbs";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { SelectField } from "@/shared/forms/select-field";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { recallListSearch } from "@/shared/lib/list-memory";
import { cn } from "@/shared/lib/utils";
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

function LoadedHeading({ division, section }: { division: Division; section: DivisionSection }) {
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  useDetailDocumentTitle(
    division.name,
    `${i18n._(sectionLabels[section])} – ${i18n._(area.label)}`,
  );
  useTakeOverHeadingFocus(PAGE_HEADING_ID);
  return (
    <h1
      id={PAGE_HEADING_ID}
      tabIndex={-1}
      title={division.name}
      className="line-clamp-2 min-w-0 text-sm/5 font-semibold [overflow-wrap:anywhere] sm:line-clamp-1 sm:text-base"
    >
      {division.name}
    </h1>
  );
}

function PendingHeading({ section }: { section: DivisionSection }) {
  const { i18n } = useLinguiRuntime();
  return (
    <>
      <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="sr-only" onFocus={noteSkeletonHeadingFocus}>
        {i18n._(sectionLabels[section])}
      </h1>
      <SkeletonText width="9rem" className="h-5" />
    </>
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
    <div
      ref={frameRef}
      data-slot="division-frame"
      className="-mx-4 -mt-6 -mb-[calc(var(--shell-bottom-h)+1.5rem)] flex min-h-[calc(100dvh-env(safe-area-inset-top,0px))] min-w-0 flex-col [--division-head-h:5.5rem] md:-mx-[clamp(28px,5vw,72px)] md:-mt-9 md:-mb-16 pointer-coarse:[--division-head-h:5.75rem]"
    >
      <div
        data-slot="division-top-bar"
        className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4 max-sm:gap-1 max-sm:ps-4 max-sm:pe-2"
      >
        <PageHeaderLead />
        <TopBarCrumbs crumbs={crumbs} current={division?.name ?? ""} />
        <div className="min-w-0 flex-1">
          {division ? (
            <LoadedHeading division={division} section={section} />
          ) : (
            <PendingHeading section={section} />
          )}
        </div>
        <YearField section={section} year={year} />
        <SidePanelToggle state={sidePanel} panelId={PANEL_ID} label={t`About division`} />
        {division ? (
          <DetailOverflowMenu actions={menu} variant="ghost" triggerRef={menuRef} />
        ) : (
          <span aria-hidden="true" className="size-9 shrink-0 pointer-coarse:size-11" />
        )}
      </div>
      <DivisionSectionNav
        divisionId={divisionId}
        year={yearParam}
        division={division}
        counts={counts}
        className={cn(
          "bg-background px-4 md:[&_a]:min-h-10 md:pointer-coarse:[&_a]:min-h-11",
          sidePanel.fits && "sticky top-12 z-20",
        )}
      />
      <div className={cn("grid flex-1 grid-cols-1", sidePanel.shown && sidePanelColumnsClass)}>
        <div className="min-w-0 px-4 pt-4 pb-[calc(var(--shell-bottom-h)+1.5rem)] md:pb-16">
          {division ? <ArchivedRow key={`archived-${division.id}`} division={division} /> : null}
          {children}
        </div>
        {sidePanel.shown ? (
          <SidePanel
            id={PANEL_ID}
            label={t`About division`}
            className="top-(--division-head-h) h-[calc(100dvh-var(--division-head-h))]"
          >
            {aboutContent}
          </SidePanel>
        ) : null}
      </div>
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
    </div>
  );
}

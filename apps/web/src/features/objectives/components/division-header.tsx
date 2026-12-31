import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import {
  DownloadIcon,
  FileSpreadsheetIcon,
  HashIcon,
  HistoryIcon,
  InfoIcon,
  LockIcon,
  PencilIcon,
} from "lucide-react";
import { Suspense, useRef, useState, type ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import { useActiveDivisionId, useSwitchActiveDivision } from "@/app/active-division";
import { useSetOwnedNavArea } from "@/app/shell/use-page-title";
import { useExportObjectivesFile } from "@/features/objective-import/export";
import { useObjectiveAccess } from "@/features/objectives/access";
import { ArchivedRow } from "@/features/objectives/components/division-archived-row";
import { DivisionAbout } from "@/features/objectives/components/division-about";
import {
  DivisionActivitySheet,
  type DivisionActivityValue,
} from "@/features/objectives/components/division-activity-sheet";
import {
  DivisionSectionNav,
  type DivisionSection,
} from "@/features/objectives/components/division-section-nav";
import { DivisionStatementDialog } from "@/features/objectives/components/division-statement-dialog";
import { useDivisionArea } from "@/features/objectives/division-area";
import { yearCounts, type YearCounts } from "@/features/objectives/mission-list";
import { useMissionSummary } from "@/features/objectives/missions";
import { currentYear, yearOptions } from "@/features/objectives/year";
import { LoadingStatus } from "@/shared/async/skeletons";
import { PageFrame } from "@/shared/components/page-frame";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { useOriginCrumbs } from "@/shared/detail/origin-crumbs";
import { StatusBadge } from "@/shared/display/status-badge";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { SelectField } from "@/shared/forms/select-field";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { recallListSearch } from "@/shared/lib/list-memory";
import { PanelSheet } from "@/shared/overlays/panel-sheet";
import { useIsMobile, useMediaQuery } from "@/shared/overlays/use-media-query";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const DivisionPrefixDialog = lazyWithRetry(
  () => import("@/features/org/components/division-prefix-dialog"),
);
const AddMemberDialog = lazyWithRetry(
  () => import("@/features/objectives/components/add-member-dialog"),
);

const sectionLabels: Record<DivisionSection, MessageDescriptor> = {
  objectives: msg`Objectives`,
  map: msg`Map`,
  kpis: msg`KPIs`,
  members: msg`Members`,
  teams: msg`Teams`,
};

const TABS_IN_BAR_QUERY = "(min-width: 82rem)";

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

function YearField({ year, yearOpensList }: { year: number; yearOpensList: boolean }) {
  const { t } = useLingui();
  const navigate = useNavigate();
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
          if (yearOpensList) {
            void navigate({ to: "/division", search: { year: next } });
            return;
          }
          const update = (prev: Record<string, unknown>) => ({
            ...prev,
            year: next,
            mission: undefined,
            cursor: undefined,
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
  onPrefix,
  onAbout,
  onEditStatement,
  onActivity,
}: {
  division: Division | undefined;
  year: number;
  onPrefix: () => void;
  onAbout: () => void;
  onEditStatement: () => void;
  onActivity: () => void;
}): DetailAction[] {
  const { t } = useLingui();
  const navigate = useNavigate();
  const access = useObjectiveAccess();
  const activeId = useActiveDivisionId();
  const switcher = useSwitchActiveDivision();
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
    { id: "about", label: t`About division`, icon: InfoIcon, onSelect: onAbout },
    ...(access.canEditStatement(division)
      ? [
          {
            id: "statement",
            label: t`Edit vision and missions`,
            icon: PencilIcon,
            onSelect: onEditStatement,
          },
        ]
      : []),
    { id: "activity", label: t`Open activity`, icon: HistoryIcon, onSelect: onActivity },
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
  divisionName,
  section,
  year: yearParam,
  yearOpensList = false,
  documentTitle,
  activityValue = "open",
  tools,
  help,
  primaryAction,
  body = "page",
  children,
}: {
  division: Division | undefined;
  divisionId: string | undefined;
  divisionName?: string | undefined;
  section: DivisionSection;
  year?: number | undefined;
  yearOpensList?: boolean;
  documentTitle?: string | undefined;
  activityValue?: DivisionActivityValue;
  tools?: ReactNode;
  help?: ReactNode;
  primaryAction?: ReactNode;
  body?: "page" | "fill";
  children: ReactNode;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  const access = useObjectiveAccess();
  const phone = useIsMobile();
  const tabsInBar = useMediaQuery(TABS_IN_BAR_QUERY);
  const year = yearParam ?? currentYear();
  const name = division?.name ?? divisionName;
  const counts = useYearCounts(divisionId, division, year);
  const ownCrumbs = useDivisionCrumbs(division);
  const crumbs = useOriginCrumbs(
    !phone && ownCrumbs.length === 0 && name !== undefined
      ? [{ label: name, link: { to: "/division" } }]
      : ownCrumbs,
    division ? { id: division.id, name: division.name } : undefined,
  );
  useSetOwnedNavArea(area.to === "/org" ? "/org" : undefined);
  const about = useOverlayParam("about");
  const aboutOpen = about.value === "division" && division !== undefined;
  const aboutMounted = useMountAfterFirstOpen(aboutOpen);
  const activity = useOverlayParam("activity");
  const menuRef = useRef<HTMLButtonElement>(null);
  const [prefixOpen, setPrefixOpen] = useState(false);
  const prefixMounted = useMountAfterFirstOpen(prefixOpen);
  const [choosingSupervisor, setChoosingSupervisor] = useState(false);
  const supervisorMounted = useMountAfterFirstOpen(choosingSupervisor);
  const menu = useDivisionMenu({
    division,
    year,
    onPrefix: () => setPrefixOpen(true),
    onAbout: () => about.open("division"),
    onEditStatement: () => about.open("vision"),
    onActivity: () => activity.open(activityValue),
  });
  const mayChooseSupervisor =
    division?.archived_at === null && division.permissions.can_manage_supervisors === true;
  const closedYear =
    (section === "objectives" || section === "map") &&
    year < currentYear() &&
    access.canManage(division) === true;
  const closedBadge = closedYear ? (
    <StatusBadge tone="neutral" icon={LockIcon}>
      {t`Closed year · View only`}
    </StatusBadge>
  ) : null;
  const nav = (
    <DivisionSectionNav
      divisionId={divisionId}
      section={section}
      year={yearParam}
      division={division}
      counts={counts}
    />
  );
  const phoneRow = tools || help || closedBadge;
  const tabs = phone ? (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1 border-b px-4 py-2">
      {nav}
      {phoneRow ? (
        <div className="flex min-h-11 min-w-0 flex-wrap items-center gap-2">
          {tools}
          {closedBadge}
          {help ? <span className="ms-auto flex">{help}</span> : null}
        </div>
      ) : null}
    </div>
  ) : tabsInBar ? undefined : (
    <div className="flex border-b px-4 py-2">{nav}</div>
  );
  return (
    <PageFrame
      title={name ?? i18n._(sectionLabels[section])}
      pending={name === undefined}
      documentTitle={
        documentTitle ??
        (name === undefined
          ? undefined
          : `${name} – ${i18n._(sectionLabels[section])} – ${i18n._(area.label)}`)
      }
      crumbs={crumbs}
      body={body}
      leading={phone ? null : closedBadge}
      controls={
        <>
          {phone ? null : tools}
          <YearField year={year} yearOpensList={yearOpensList} />
          {phone ? null : help}
          {tabsInBar ? nav : null}
        </>
      }
      actions={
        <>
          {primaryAction}
          {division ? (
            <DetailOverflowMenu actions={menu} variant="ghost" triggerRef={menuRef} />
          ) : (
            <span aria-hidden="true" className="size-9 shrink-0 pointer-coarse:size-11" />
          )}
        </>
      }
      tabs={tabs}
      after={
        <>
          {division || divisionName ? null : <LoadingStatus />}
          {division ? (
            <>
              <DivisionStatementDialog key={division.id} division={division} />
              <DivisionActivitySheet
                division={division}
                overlay={activity}
                value={activityValue}
                finalFocus={menuRef}
              />
            </>
          ) : null}
          {division && aboutMounted ? (
            <PanelSheet
              open={aboutOpen}
              onClose={() => about.close()}
              title={t`About division`}
              description={division.name}
              finalFocus={menuRef}
            >
              <DivisionAbout
                division={division}
                onAddVision={
                  access.canEditStatement(division) ? () => about.open("vision") : undefined
                }
                onChooseSupervisor={
                  mayChooseSupervisor ? () => setChoosingSupervisor(true) : undefined
                }
              />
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
      {division ? (
        <ArchivedRow
          key={`archived-${division.id}`}
          division={division}
          {...(body === "fill" ? { className: "px-4 pb-3 max-md:pt-3" } : {})}
        />
      ) : null}
      {children}
    </PageFrame>
  );
}

import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { ArchiveRestoreIcon, PencilIcon, TextIcon, UserCogIcon } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import type { Mission } from "@/api/generated/model/mission";
import { isConflictError, isProblem } from "@/api/client";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { RecordActivityButton } from "@/features/audit/record-activity-sheet";
import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionSectionNav } from "@/features/objectives/components/division-section-nav";
import {
  useExpectedActionFactCount,
  useDivisionActionFacts,
  useDivisionFacts,
} from "@/features/objectives/components/division-facts";
import {
  DivisionAbout,
  StatementsSkeleton,
  type StatementEditing,
} from "@/features/objectives/components/division-statements";
import type { StatementPart } from "@/features/objectives/components/statement-part-dialog";
import { useDivisionArea } from "@/features/objectives/division-area";
import { unarchiveDivisionAction } from "@/features/org/mutations";
import { fetchLatestDivision, invalidateDivisionLists } from "@/features/org/queries";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { ArchivedBadge } from "@/shared/display/archived-badge";
import { LoadingStatus } from "@/shared/async/skeletons";
import type { DetailAction } from "@/shared/detail/detail-actions";
import { DetailBody, DetailPage, type DetailCrumb } from "@/shared/detail/detail-page";
import { DetailHeaderSkeleton } from "@/shared/detail/detail-states";
import { usePermissions } from "@/shared/lib/permissions";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { recallListSearch } from "@/shared/lib/list-memory";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const StatementDialog = lazyWithRetry(
  () => import("@/features/objectives/components/statement-dialog"),
);
const StatementPartDialog = lazyWithRetry(
  () => import("@/features/objectives/components/statement-part-dialog"),
);
const MissionArchiveDialog = lazyWithRetry(
  () => import("@/features/objectives/components/mission-archive-dialog"),
);
const DivisionNameDialog = lazyWithRetry(
  () => import("@/features/org/components/division-name-dialog"),
);
const SupervisorsDialog = lazyWithRetry(
  () => import("@/features/org/components/supervisors-dialog"),
);

export type DivisionSection = "objectives" | "kpis" | "tasks" | "members" | "teams";

const sectionLabels: Record<DivisionSection, MessageDescriptor> = {
  objectives: msg`Objectives`,
  kpis: msg`KPIs`,
  tasks: msg`Tasks`,
  members: msg`Members`,
  teams: msg`Teams`,
};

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

export interface DivisionFrameProps {
  division: Division | undefined;
  divisionId: string | undefined;
  section: DivisionSection;
  year?: number | undefined;
  switcher?: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
}

export function DivisionFrame({
  division,
  divisionId,
  section,
  year,
  switcher,
  children,
  aside,
}: DivisionFrameProps) {
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  const crumbs = useDivisionCrumbs(division);
  const nav = <DivisionSectionNav divisionId={divisionId} year={year} division={division} />;
  const perms = usePermissions();
  const expectedFacts = useExpectedActionFactCount(divisionId);
  const expectsActions = perms?.manage_organization === true || perms?.manage_objectives === true;
  if (!division) {
    return (
      <div className="grid min-w-0 grid-cols-1 gap-6 md:gap-8">
        <DetailHeaderSkeleton
          crumb={area.parent}
          meta={false}
          facts={expectedFacts}
          objectName={i18n._(sectionLabels[section])}
          context={switcher}
          intro={<StatementsSkeleton />}
          actions={expectsActions ? "row" : false}
        />
        {nav}
        <DetailBody main={children} aside={aside} />
        <LoadingStatus />
      </div>
    );
  }
  return (
    <LoadedDivisionFrame
      division={division}
      section={section}
      year={year}
      crumbs={crumbs}
      nav={nav}
      switcher={switcher}
      aside={aside}
    >
      {children}
    </LoadedDivisionFrame>
  );
}

function LoadedDivisionFrame({
  division,
  section,
  year,
  crumbs,
  nav,
  switcher,
  aside,
  children,
}: {
  division: Division;
  section: DivisionSection;
  year: number | undefined;
  crumbs: DetailCrumb[];
  nav: ReactNode;
  switcher?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  const access = useObjectiveAccess();
  const aboutFacts = useDivisionFacts(division, section, year);
  const facts = useDivisionActionFacts(division, year);
  const canEditStatement = access.canEditStatement(division);
  const canManageSupervisors = division.permissions.can_manage_supervisors === true;
  const canRename = division.permissions.can_edit === true && canManageSupervisors;
  const about = useOverlayParam("about");
  const rename = useOverlayParam("rename");
  const supervisors = useOverlayParam("supervisors");
  const editMission = useOverlayParam("editMission");
  const aboutOpen = canEditStatement && about.value === "edit";
  const editedMission = division.missions.find((m) => m.id === editMission.value);
  const part: StatementPart | null = !canEditStatement
    ? null
    : about.value === "vision"
      ? { kind: "vision" }
      : about.value === "mission"
        ? { kind: "add-mission" }
        : editedMission
          ? { kind: "edit-mission", missionId: editedMission.id }
          : null;
  const [lastPart, setLastPart] = useState<StatementPart | null>(part);
  if (part && JSON.stringify(part) !== JSON.stringify(lastPart)) setLastPart(part);
  const partMounted = useMountAfterFirstOpen(part !== null);
  const [archiving, setArchiving] = useState<Mission | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const editing: StatementEditing | undefined = canEditStatement
    ? {
        onEditVision: () => about.open("vision"),
        onAddMission: () => about.open("mission"),
        onEditMission: (mission) => editMission.open(mission.id),
        onArchiveMission: (mission) => {
          setArchiving(mission);
          setArchiveOpen(true);
        },
      }
    : undefined;
  const renameOpen = canRename && rename.value === "division";
  const supervisorsOpen = canManageSupervisors && supervisors.value === "edit";
  const aboutMounted = useMountAfterFirstOpen(aboutOpen);
  const renameMounted = useMountAfterFirstOpen(renameOpen);
  const supervisorsMounted = useMountAfterFirstOpen(supervisorsOpen);
  const changeSupervisors: DetailAction[] = canManageSupervisors
    ? [
        {
          id: "supervisors",
          label: t`Edit supervisors`,
          icon: UserCogIcon,
          onSelect: () => supervisors.open("edit"),
        },
      ]
    : [];
  const statementActions: DetailAction[] = canEditStatement
    ? [
        {
          id: "statement",
          label: t`Edit vision and mission`,
          icon: TextIcon,
          onSelect: () => about.open("edit"),
        },
      ]
    : [];
  const actions: DetailAction[] = [
    ...changeSupervisors,
    ...(canRename
      ? [
          {
            id: "rename",
            label: t`Rename division`,
            icon: PencilIcon,
            onSelect: () => rename.open("division"),
          },
        ]
      : []),
  ];
  const archived = division.archived_at !== null;
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  const [restoring, setRestoring] = useState(false);
  const focusAfterRestore = useRef(false);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const onRestore = () => {
    if (restoring) return;
    setRestoring(true);
    const name = division.name;
    void (async () => {
      focusAfterRestore.current = true;
      try {
        await unarchiveDivisionAction(queryClient, division);
        toast.add({ type: "success", title: t`${name} restored` });
      } catch (e) {
        if (isConflictError(e) || isProblem(e, "division_not_archived", 409)) {
          void invalidateDivisionLists(queryClient);
          const latest = await fetchLatestDivision(queryClient, division.id).catch(() => undefined);
          if (latest && latest.archived_at === null) {
            toast.add({ type: "info", title: t`${name} is already active` });
            return;
          }
        }
        focusAfterRestore.current = false;
        showError(e, () => fetchLatestDivision(queryClient, division.id));
      } finally {
        setRestoring(false);
      }
    })();
  };
  useEffect(() => {
    if (archived || !focusAfterRestore.current) return;
    focusAfterRestore.current = false;
    (primaryRef.current ?? document.getElementById(PAGE_HEADING_ID))?.focus();
  }, [archived]);
  const [primary, ...rest] = archived ? [] : actions;
  const more = archived ? [] : [...rest, ...statementActions];
  const PrimaryIcon = primary?.icon;
  const restoreAction =
    archived && division.permissions.can_archive === true ? (
      <Button
        variant="outline"
        onClick={onRestore}
        disabled={restoring}
        aria-busy={restoring || undefined}
        className="pointer-coarse:h-11"
      >
        <ArchiveRestoreIcon aria-hidden="true" data-icon="inline-start" />
        {t`Restore`}
      </Button>
    ) : null;
  return (
    <DetailPage
      title={division.name}
      module={`${i18n._(sectionLabels[section])} – ${i18n._(area.label)}`}
      crumbs={crumbs}
      originDivision={{ id: division.id, name: division.name }}
      navArea={area.to === "/org" ? "/org" : undefined}
      recordId={division.id}
      status={
        division.archived_at !== null ? (
          <ArchivedBadge archivedAt={division.archived_at} />
        ) : undefined
      }
      primaryAction={
        restoreAction ??
        (primary ? (
          <Button
            variant="outline"
            ref={primaryRef}
            onClick={primary.onSelect}
            className="pointer-coarse:h-11"
          >
            {PrimaryIcon ? <PrimaryIcon aria-hidden="true" data-icon="inline-start" /> : null}
            {primary.label}
          </Button>
        ) : null)
      }
      overflowActions={more}
      context={switcher}
      facts={facts}
      intro={<DivisionAbout division={division} editing={editing} facts={aboutFacts} />}
      activity={
        <RecordActivityButton
          type="division"
          id={division.id}
          version={division.version}
          recordName={division.name}
        />
      }
      sectionNav={nav}
      main={children}
      aside={aside}
    >
      {aboutMounted ? (
        <Suspense fallback={null}>
          <StatementDialog open={aboutOpen} onClose={about.close} division={division} />
        </Suspense>
      ) : null}
      {partMounted && lastPart ? (
        <Suspense fallback={null}>
          <StatementPartDialog
            open={part !== null}
            onClose={lastPart.kind === "edit-mission" ? editMission.close : about.close}
            division={division}
            part={lastPart}
          />
        </Suspense>
      ) : null}
      {archiving ? (
        <Suspense fallback={null}>
          <MissionArchiveDialog
            open={archiveOpen}
            onClose={() => setArchiveOpen(false)}
            division={division}
            mission={archiving}
          />
        </Suspense>
      ) : null}
      {renameMounted ? (
        <Suspense fallback={null}>
          <DivisionNameDialog open={renameOpen} onClose={rename.close} division={division} />
        </Suspense>
      ) : null}
      {supervisorsMounted ? (
        <Suspense fallback={null}>
          <SupervisorsDialog
            division={division}
            open={supervisorsOpen}
            onClose={supervisors.close}
          />
        </Suspense>
      ) : null}
    </DetailPage>
  );
}

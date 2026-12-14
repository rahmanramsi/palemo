// The division object's frame (IA-36, D-29, F-r3-010): its sibling pages Objectives (/division),
// Members (/division/members) and Teams (/org/divisions/$id, admins) render inside the shared
// DetailPage: crumb to the level above (Divisions list or Organization; "My division" has none),
// title with the division switcher as its context selector (F-r5-037), key facts (supervisors,
// teams for admins, updated), one primary action per role and "More", vision and mission in the header
// (F-r4-020), then the sibling links. The three division dialogs live here (`about=edit`,
// `rename=division`, `supervisors=edit`), so each sibling page edits in place and stays where it
// was (D-7, D-8, F-r3-007, F-r3-017, F-r5-007).
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { ArchiveRestoreIcon, PencilIcon, TextIcon, UserCogIcon } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import { isConflictError, isProblem } from "@/api/client";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionSectionNav } from "@/features/objectives/components/division-section-nav";
import { factCount, useDivisionFacts } from "@/features/objectives/components/division-facts";
import {
  DivisionStatements,
  StatementsSkeleton,
} from "@/features/objectives/components/division-statements";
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
const DivisionNameDialog = lazyWithRetry(
  () => import("@/features/org/components/division-name-dialog"),
);
const SupervisorsDialog = lazyWithRetry(
  () => import("@/features/org/components/supervisors-dialog"),
);

export type DivisionSection = "objectives" | "kpis" | "members" | "teams";

const sectionLabels: Record<DivisionSection, MessageDescriptor> = {
  objectives: msg`Objectives`,
  kpis: msg`KPIs`,
  members: msg`Members`,
  teams: msg`Teams`,
};

function useDivisionCrumbs(division: Division | undefined): DetailCrumb[] {
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  if (!area.parent) return [];
  const search: Record<string, unknown> = recallListSearch(area.to, {});
  // Organization › Divisions lists active or archived divisions (`?archived=true`): the crumb goes
  // to the list this division is in now, also after it was archived or restored here (JA3-05).
  if (area.to === "/org" && division) {
    if (division.archived_at !== null) search.archived = true;
    else delete search.archived;
  }
  return [{ label: i18n._(area.label), link: { to: area.to, search } }];
}

export interface DivisionFrameProps {
  /** Undefined while it loads: the same slots render as skeletons, the page's list loads already. */
  division: Division | undefined;
  divisionId: string | undefined;
  section: DivisionSection;
  /** `?year=` of the Objectives page, kept on the sibling links. */
  year?: number | undefined;
  /** Division switcher (users with several own divisions): the title's context selector. */
  switcher?: ReactNode;
  /** The sibling page's own content (under the sibling links). */
  children: ReactNode;
  aside?: ReactNode;
}

/** The division header + sibling links + vision/mission, on DetailPage (see file comment). */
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
  // Header actions while the division loads (D-25, F-r6-007): admins change supervisors,
  // supervisors and managers edit vision and mission (/me hints, display only); staff have none.
  const perms = usePermissions();
  const expectsActions = perms?.manage_organization === true || perms?.manage_objectives === true;
  if (!division) {
    return (
      <div className="grid min-w-0 grid-cols-1 gap-6 md:gap-8">
        <DetailHeaderSkeleton
          crumb={area.parent}
          facts={factCount(perms?.manage_organization === true)}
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
  crumbs,
  nav,
  switcher,
  aside,
  children,
}: {
  division: Division;
  section: DivisionSection;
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
  const facts = useDivisionFacts(division, section);
  // Display only (fail closed): the API decides on save. Renaming is part of the division's setup
  // (admins); vision and mission: supervisors of the division, managers and admins.
  const canEditStatement = access.canEditStatement(division);
  const canManageSupervisors = division.permissions.can_manage_supervisors === true;
  const canRename = division.permissions.can_edit === true && canManageSupervisors;
  const about = useOverlayParam("about");
  const rename = useOverlayParam("rename");
  const supervisors = useOverlayParam("supervisors");
  const aboutOpen = canEditStatement && (about.value === "edit" || about.value === "mission");
  const renameOpen = canRename && rename.value === "division";
  const supervisorsOpen = canManageSupervisors && supervisors.value === "edit";
  const aboutMounted = useMountAfterFirstOpen(aboutOpen);
  const renameMounted = useMountAfterFirstOpen(renameOpen);
  const supervisorsMounted = useMountAfterFirstOpen(supervisorsOpen);
  // One text primary action per role (D-1, D-4, F-r4-019, F-r5-007): whoever sets the division up
  // (admins, `can_manage_supervisors`) changes its supervisors; supervisors and managers edit
  // vision and mission. The others go to "More", on every sibling page.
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
  const actions: DetailAction[] = [
    ...changeSupervisors,
    ...(canEditStatement
      ? [
          {
            id: "statement",
            label: t`Edit vision and mission`,
            icon: TextIcon,
            onSelect: () => about.open("edit"),
          },
        ]
      : []),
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
  // Archived (PLAN §4 "Divisi terarsip"): every flag above is false except `can_view_dashboard`
  // and `can_archive`, so no edit action or dialog is left; whoever may archive gets "Restore" as
  // the one primary action.
  const archived = division.archived_at !== null;
  // Same request, cache refresh and toasts as Restore on Organization › Divisions. A 412 or 409
  // reloads the division first: restored elsewhere → "already active" (the header shows it active
  // already, ARCH-7); still archived → the usual "changed" toast, and the next try sends the
  // current version.
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  const [restoring, setRestoring] = useState(false);
  // The Restore button leaves with the archived state: focus moves to the header's new primary
  // action (or the heading), not to <body> (ARCH-3).
  const focusAfterRestore = useRef(false);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const onRestore = () => {
    if (restoring) return;
    setRestoring(true);
    const name = division.name;
    void (async () => {
      // Set before the request: the stored response re-renders the header before it resolves.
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
  const [primary, ...more] = archived ? [] : actions;
  const PrimaryIcon = primary?.icon;
  const restoreAction =
    archived && division.permissions.can_archive === true ? (
      <Button
        // Outline like every other header primary (IA-36, F-r6-004).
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
      // Tab title "<division> – <page> – <area>" (D-18, IA-1: no two tabs read the same).
      module={`${i18n._(sectionLabels[section])} – ${i18n._(area.label)}`}
      crumbs={crumbs}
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
            // Outline on every sibling page (IA-36, F-r6-004): the shared header looks the same
            // whether or not the page below has its own primary ("Create objective", W-31).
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
      // Which division: chosen with the title, facts directly under it (F-r5-037).
      context={switcher}
      facts={facts}
      // Vision and mission describe the division on every sibling page: in the header, above the
      // sibling links (IA-36, F-r4-020).
      intro={<DivisionStatements division={division} />}
      sectionNav={nav}
      main={children}
      aside={aside}
    >
      {aboutMounted ? (
        <Suspense fallback={null}>
          <StatementDialog
            open={aboutOpen}
            onClose={about.close}
            division={division}
            addMission={about.value === "mission"}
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

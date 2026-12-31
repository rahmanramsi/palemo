import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArchiveIcon,
  CalendarCheckIcon,
  ClipboardCheckIcon,
  HistoryIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { Suspense, useRef, useState, type ReactNode } from "react";

import type { Objective } from "@/api/generated/model/objective";
import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast-manager";
import { RecordActivitySheet, useRecordActivity } from "@/features/audit/record-activity-sheet";
import { useCheckinOverlay } from "@/features/objectives/checkins";
import { ClampedText } from "@/shared/display/clamped-text";
import { useGoalListLink } from "@/features/objectives/components/goal-list";
import { GoalScore } from "@/features/objectives/components/goal-score";
import { KpiSection } from "@/features/objectives/components/kpi-section";
import { CoverageText } from "@/features/objectives/components/objective-cells";
import { useDeleteObjective } from "@/features/objectives/mutations";
import { useObjectiveKpis } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { PeopleSection } from "@/shared/detail/people-section";
import { PersonTime } from "@/shared/display/person-time";
import { LateBadge, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { lazyWithRetry } from "@/shared/lib/lazy";
import {
  ReaderBody,
  ReaderError,
  ReaderHeader,
  ReaderTitle,
} from "@/shared/list-reader/reader-parts";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const ObjectiveDialog = lazyWithRetry(
  () => import("@/features/objectives/components/objective-dialog"),
);
const PeopleSheet = lazyWithRetry(() => import("@/features/objectives/components/people-sheet"));
const DeleteDialog = lazyWithRetry(() => import("@/features/objectives/components/delete-dialog"));

function MissionLink({ objective, late }: { objective: Objective; late: boolean }) {
  const { t } = useLingui();
  const link = useGoalListLink({
    divisionId: objective.division_id,
    year: objective.year,
    late,
  });
  const { mission } = objective;
  const number = mission.number;
  return (
    <span className="flex min-w-0 max-w-full items-center gap-2">
      <Link
        {...link({ mission: mission.id })}
        title={mission.text}
        className="min-w-0 truncate rounded-sm underline-offset-4 hover:text-foreground hover:underline pointer-coarse:py-2.5"
      >
        {number === null ? null : <span className="tabular-nums">{t`Mission ${number}`} </span>}
        <span className={number === null ? undefined : "ms-1.5"}>{mission.text}</span>
      </Link>
      {number === null ? (
        <StatusBadge tone="neutral" icon={ArchiveIcon}>
          {t`Archived`}
        </StatusBadge>
      ) : null}
    </span>
  );
}

function Coverage({ objective }: { objective: Objective }) {
  const { t } = useLingui();
  const format = useFormat();
  const measured = objective.measured_kpi_count;
  const scored = objective.scored_kpi_count;
  if (objective.kpis.length === 0) return <span>{t`No KPIs yet`}</span>;
  if (measured >= scored) return null;
  return (
    <span>
      <CoverageText
        measured={measured}
        scored={scored}
        weight={format.percent(objective.measured_weight)}
      />
    </span>
  );
}

function ObjectiveHead({ objective, late }: { objective: Objective; late: boolean }) {
  const isLate = objective.risk_status === "late";
  const hasCoverage =
    objective.kpis.length === 0 || objective.measured_kpi_count < objective.scored_kpi_count;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
      <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        {objective.year === currentYear() ? null : (
          <span className="font-numeric tabular-nums">{objective.year}</span>
        )}
        <MissionLink objective={objective} late={late} />
        {isLate ? <LateBadge /> : null}
      </div>
      <ClampedText lines={3}>
        <ReaderTitle>{objective.name}</ReaderTitle>
      </ClampedText>
      <GoalScore value={objective.achievement}>
        {hasCoverage ? <Coverage objective={objective} /> : null}
      </GoalScore>
    </div>
  );
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function ObjectiveInfo({ objective }: { objective: ObjectiveDetail }) {
  const { t } = useLingui();
  return (
    <dl className="grid grid-cols-[minmax(0,1fr)] gap-1 border-t pt-4 text-[0.8125rem]/6">
      <InfoRow label={t`Division`}>
        <span className="[overflow-wrap:anywhere]">{objective.division_name}</span>
      </InfoRow>
      <InfoRow label={t`Created`}>
        <PersonTime name={objective.created_by_user?.name} at={objective.created_at} />
      </InfoRow>
      {objective.updated_at === objective.created_at ? null : (
        <InfoRow label={t`Updated`}>
          <PersonTime at={objective.updated_at} />
        </InfoRow>
      )}
    </dl>
  );
}

function useCheckinAction(objective: ObjectiveDetail): DetailAction[] {
  const { t } = useLingui();
  const checkin = useCheckinOverlay();
  const kpis = useObjectiveKpis(objective.id).data?.items ?? [];
  const fillable = kpis.filter((kpi) => kpi.permissions?.can_checkin === true);
  const [only] = fillable;
  if (!only) return [];
  const action = { id: "checkin", label: t`Record actual`, icon: ClipboardCheckIcon };
  const open = (kpi: string) => checkin.open({ kpi, checkin: "new" });
  if (fillable.length === 1) return [{ ...action, onSelect: () => open(only.id) }];
  return [
    {
      ...action,
      submenu: fillable.map((kpi) => (
        <DropdownMenuItem key={kpi.id} onClick={() => open(kpi.id)}>
          <span className="[overflow-wrap:anywhere]">{kpi.name}</span>
        </DropdownMenuItem>
      )),
    },
  ];
}

const actionTextClass = "@max-[34rem]/reader:sr-only";
const actionClass =
  "@max-[34rem]/reader:w-9 @max-[34rem]/reader:px-0! pointer-coarse:@max-[34rem]/reader:w-11";

function LoadedObjective({ objective, late }: { objective: ObjectiveDetail; late: boolean }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const perms = objective.permissions;
  const canEdit = perms?.can_edit === true;
  const canDelete = perms?.can_delete === true;
  const canManagePeople = perms?.can_manage_people === true;
  const pastYear = objective.year < currentYear();
  const missionLink = useGoalListLink({
    divisionId: objective.division_id,
    year: objective.year,
    late,
  });

  const editOverlay = useOverlayParam("edit");
  const peopleOverlay = useOverlayParam("people");
  const editOpen = canEdit && editOverlay.value === "objective";
  const peopleOpen = peopleOverlay.value === "edit";
  const editMounted = useMountAfterFirstOpen(editOpen);
  const peopleMounted = useMountAfterFirstOpen(peopleOpen);
  const activity = useRecordActivity();
  const activityRef = useRef<HTMLButtonElement>(null);
  const checkinActions = useCheckinAction(objective);
  const del = useDeleteObjective();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteMounted = useMountAfterFirstOpen(deleteOpen);

  const people = (role: "member" | "reviewer") =>
    objective.people.filter((p) => p.role === role).map((p) => p.user);
  const name = objective.name;
  const kpiCount = objective.kpis.length;
  const more: DetailAction[] = [
    ...checkinActions,
    ...(canDelete
      ? [
          {
            id: "delete",
            label: t`Delete objective`,
            icon: Trash2Icon,
            destructive: true,
            disabledReason:
              kpiCount > 0
                ? plural(kpiCount, { one: "Still has # KPI", other: "Still has # KPIs" })
                : undefined,
            onSelect: () => setDeleteOpen(true),
          },
        ]
      : []),
  ];

  return (
    <>
      <ReaderHeader>
        <div className="flex items-center gap-2 max-md:gap-0.5">
          {canEdit ? (
            <Button
              variant="outline"
              className={actionClass}
              onClick={() => editOverlay.open("objective")}
            >
              <PencilIcon aria-hidden="true" data-icon="inline-start" />
              <span className={actionTextClass}>{t`Edit objective`}</span>
            </Button>
          ) : null}
          <Button
            ref={activityRef}
            variant="outline"
            className={actionClass}
            aria-haspopup="dialog"
            aria-expanded={activity.isOpen}
            onClick={activity.open}
          >
            <HistoryIcon aria-hidden="true" data-icon="inline-start" />
            <span className={actionTextClass}>{t`Activity`}</span>
          </Button>
          <DetailOverflowMenu actions={more} variant="ghost" />
        </div>
      </ReaderHeader>
      <ReaderBody className="max-w-[60rem]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <ObjectiveHead objective={objective} late={late} />
          {pastYear && !canEdit ? (
            <DetailBanner icon={CalendarCheckIcon}>{t`Closed year · View only`}</DetailBanner>
          ) : null}
          {objective.description ? (
            <div className="max-w-[65ch] text-sm">
              <ClampedText lines={4}>
                <p className="whitespace-pre-line">{objective.description}</p>
              </ClampedText>
            </div>
          ) : null}
          <KpiSection objective={objective} />
          <PeopleSection
            id="people-heading"
            members={people("member")}
            reviewers={people("reviewer")}
            onManage={canManagePeople ? () => peopleOverlay.open("edit") : undefined}
          />
          <ObjectiveInfo objective={objective} />
        </div>
      </ReaderBody>
      <RecordActivitySheet
        type="objective"
        id={objective.id}
        version={objective.activity_version}
        recordName={name}
        finalFocus={activityRef}
      />
      {editMounted ? (
        <Suspense fallback={null}>
          <ObjectiveDialog
            open={editOpen}
            onClose={editOverlay.close}
            objectiveId={objective.id}
            year={objective.year}
          />
        </Suspense>
      ) : null}
      {peopleMounted ? (
        <Suspense fallback={null}>
          <PeopleSheet
            open={peopleOpen}
            onClose={peopleOverlay.close}
            objective={objective}
            canEdit={canManagePeople}
          />
        </Suspense>
      ) : null}
      {deleteMounted ? (
        <Suspense fallback={null}>
          <DeleteDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title={t`Delete objective “${name}”?`}
            description={t`Can’t be undone`}
            confirmLabel={t`Delete objective`}
            onConfirm={async () => {
              await del.remove(objective);
              toast.add({ type: "success", title: t`Objective deleted` });
              void navigate({ ...missionLink({ mission: objective.mission.id }), replace: true });
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}

function PendingObjective({ objective, late }: { objective: Objective; late: boolean }) {
  return (
    <>
      <ReaderHeader />
      <ReaderBody className="max-w-[60rem]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <ObjectiveHead objective={objective} late={late} />
          <div aria-hidden="true" className="grid gap-4">
            <SkeletonBlock className="h-9 w-24 rounded-md" />
            <SkeletonBlock className="h-48 rounded-lg" />
          </div>
        </div>
        <LoadingStatus />
      </ReaderBody>
    </>
  );
}

export function ObjectiveReader({
  detail,
  listed,
  error,
  late,
  onRetry,
}: {
  detail: ObjectiveDetail | undefined;
  listed: Objective | undefined;
  error: unknown;
  late: boolean;
  onRetry: () => void;
}) {
  const { t } = useLingui();
  if (detail) return <LoadedObjective key={detail.id} objective={detail} late={late} />;
  if (error)
    return (
      <ReaderError
        error={error}
        errorTitle={t`Objective couldn’t be loaded`}
        unavailableTitle={t`Objective not available`}
        onRetry={onRetry}
      />
    );
  return listed ? <PendingObjective objective={listed} late={late} /> : null;
}

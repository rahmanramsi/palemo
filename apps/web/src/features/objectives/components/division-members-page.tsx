import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { MoreHorizontalIcon, PlusIcon, ShieldIcon, UserIcon, UserMinusIcon } from "lucide-react";
import { Suspense, useState } from "react";

import { isForbiddenError } from "@/api/client";
import { useListDivisionMembers } from "@/api/generated/endpoints/organization/organization";
import type { Division } from "@/api/generated/model/division";
import type { DivisionMember } from "@/api/generated/model/divisionMember";
import { useActiveDivisionId } from "@/app/active-division";
import { useSession } from "@/app/session";
import { roleLabels } from "@/app/shell/shell-model";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast-manager";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import { DivisionPageProblem } from "@/features/objectives/components/division-page";
import { MemberTeams } from "@/features/objectives/components/member-teams";
import {
  usePutDivisionMember,
  useRemoveDivisionMember,
} from "@/features/objectives/member-mutations";
import { PersonLink } from "@/features/people/components/person-link";
import { useCanManageOrg } from "@/features/org/use-can-manage-org";
import { useDivisionDetail } from "@/features/objectives/queries";
import { showErrorToast } from "@/shared/async/action-error-toast";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";
import { DataTable } from "@/shared/data-table/data-table";
import { initialsOf } from "@/shared/lib/initials";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";

const AddMemberDialog = lazyWithRetry(
  () => import("@/features/objectives/components/add-member-dialog"),
);

const routeApi = getRouteApi("/_app/division/members");

type MemberRights = { manageStaff: boolean; manageSupervisors: boolean };

function rightsOf(division: Division | undefined): MemberRights {
  const archived = division?.archived_at != null;
  return {
    manageStaff: !archived && division?.permissions.can_manage_members === true,
    manageSupervisors: !archived && division?.permissions.can_manage_supervisors === true,
  };
}

function MemberName({ id, name, divisionId }: { id: string; name: string; divisionId: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar size="sm" aria-hidden="true">
        <AvatarFallback className="text-[0.625rem]! font-semibold text-foreground">
          {initialsOf(name)}
        </AvatarFallback>
      </Avatar>
      <PersonLink person={{ id, divisionId }}>{name}</PersonLink>
    </span>
  );
}

function MemberActions({
  member,
  rights,
  onChangeRole,
  onRemove,
}: {
  member: DivisionMember;
  rights: MemberRights;
  onChangeRole: (member: DivisionMember) => void;
  onRemove: (member: DivisionMember) => void;
}) {
  const { t } = useLingui();
  const name = member.user.name;
  const supervisor = member.role === "supervisor";
  const canRemove = supervisor ? rights.manageSupervisors : rights.manageStaff;
  if (!rights.manageSupervisors && !canRemove) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t`Actions for ${name}`}
            className="pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {rights.manageSupervisors ? (
          <DropdownMenuItem onClick={() => onChangeRole(member)}>
            {supervisor ? <UserIcon aria-hidden="true" /> : <ShieldIcon aria-hidden="true" />}
            {supervisor ? t`Make staff` : t`Make supervisor`}
          </DropdownMenuItem>
        ) : null}
        {canRemove ? (
          <DropdownMenuItem variant="destructive" onClick={() => onRemove(member)}>
            <UserMinusIcon aria-hidden="true" />
            {t`Remove from division`}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MembersTable({
  divisionId,
  rights,
  reserveActions,
  memberCount,
}: {
  divisionId: string;
  rights: MemberRights;
  reserveActions: boolean;
  memberCount: number | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const search = routeApi.useSearch();
  const put = usePutDivisionMember(divisionId);
  const removal = useRemoveDivisionMember(divisionId);
  const [removing, setRemoving] = useState<DivisionMember | null>(null);
  const query = useListDivisionMembers(
    divisionId,
    { limit: search.limit, ...(search.cursor ? { cursor: search.cursor } : {}) },
    {
      query: {
        placeholderData: keepPreviousData,
        select: (page) => ({ ...page, prev_cursor: null }),
      },
    },
  );
  const fail = (e: unknown) => showErrorToast(i18n, e);
  const changeRole = (member: DivisionMember) => {
    if (put.isPending) return;
    const role = member.role === "supervisor" ? "staff" : "supervisor";
    put.save({ userId: member.user.id, role }).then(() => {
      const name = member.user.name;
      const roleName = i18n._(roleLabels[role]);
      toast.add({ type: "success", title: t`${name}: ${roleName}` });
    }, fail);
  };
  const confirmRemove = () => {
    if (!removing || removal.isPending) return;
    const member = removing;
    removal.remove(member.user.id).then(() => {
      const name = member.user.name;
      setRemoving(null);
      toast.add({ type: "success", title: t`${name} removed` });
    }, fail);
  };
  const role = (m: DivisionMember) => i18n._(roleLabels[m.role]);
  const actions = (m: DivisionMember) => (
    <MemberActions member={m} rights={rights} onChangeRole={changeRole} onRemove={setRemoving} />
  );
  const showActions = rights.manageStaff || rights.manageSupervisors || reserveActions;
  if (isForbiddenError(query.error))
    return (
      <ErrorState
        title={t`Members couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  const removingName = removing?.user.name ?? "";
  return (
    <>
      <DataTable<DivisionMember>
        caption={t`Members`}
        errorTitle={t`Members couldn’t be loaded`}
        query={query}
        getRowKey={(m) => m.user.id}
        {...(memberCount ? { skeletonRows: memberCount } : {})}
        paginationLabel={t`Member pages`}
        columns={[
          {
            id: "name",
            header: t`Name`,
            rowHeader: true,
            cell: (m) => <MemberName id={m.user.id} name={m.user.name} divisionId={divisionId} />,
          },
          {
            id: "role",
            header: t`Role`,
            width: "8rem",
            grow: 18,
            skeletonWidth: "5rem",
            cell: role,
          },
          {
            id: "teams",
            header: t`Teams`,
            width: "10rem",
            grow: 40,
            skeletonWidth: "6rem",
            cell: (m) => <MemberTeams member={m} />,
          },
          ...(showActions
            ? [
                {
                  id: "actions",
                  header: <span className="sr-only">{t`Actions`}</span>,
                  width: "3.5rem",
                  skeletonWidth: "2rem",
                  cell: actions,
                },
              ]
            : []),
        ]}
        renderCard={(m) => (
          <div className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3">
            <div className="grid min-w-0 gap-1">
              <MemberName id={m.user.id} name={m.user.name} divisionId={divisionId} />
              <span className="ps-8 text-sm text-muted-foreground">{role(m)}</span>
              {m.teams.length > 0 ? (
                <span className="ps-8 text-sm">
                  <MemberTeams member={m} />
                </span>
              ) : null}
            </div>
            {showActions ? actions(m) : null}
          </div>
        )}
        cardSkeletonClassName="h-[5.75rem]"
        empty={<EmptyState kind="no-data" title={t`No members yet`} />}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t`Remove ${removingName} from division?`}
        confirmLabel={t`Remove`}
        destructive
        pending={removal.isPending}
        onConfirm={confirmRemove}
      />
    </>
  );
}

export function DivisionMembersPage() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const divisionId = useActiveDivisionId();
  const division = useDivisionDetail(divisionId ?? undefined);
  const { role } = useSession();
  const canManageOrg = useCanManageOrg();
  const rights = rightsOf(division.data);
  const [adding, setAdding] = useState(false);
  const addMounted = useMountAfterFirstOpen(adding);

  if (!divisionId || division.isError)
    return <DivisionPageProblem divisionId={divisionId} division={division} />;

  const reserveAdd = !division.data && (canManageOrg || role === "supervisor");
  const canAdd = rights.manageStaff || rights.manageSupervisors;
  return (
    <DivisionFrame
      division={division.data}
      divisionId={divisionId}
      section="members"
      year={search.year}
      primaryAction={
        canAdd ? (
          <Button
            onClick={() => setAdding(true)}
            onPointerEnter={() => void AddMemberDialog.preload()}
            onFocus={() => void AddMemberDialog.preload()}
            className={barActionSizeClass}
          >
            <BarActionLabel icon={PlusIcon} label={t`Add member`} />
          </Button>
        ) : null
      }
    >
      <MembersTable
        key={divisionId}
        divisionId={divisionId}
        rights={rights}
        reserveActions={reserveAdd}
        memberCount={division.data?.member_count}
      />
      {addMounted ? (
        <Suspense fallback={null}>
          <AddMemberDialog
            divisionId={divisionId}
            canAddSupervisor={rights.manageSupervisors}
            open={adding}
            onClose={() => setAdding(false)}
          />
        </Suspense>
      ) : null}
    </DivisionFrame>
  );
}

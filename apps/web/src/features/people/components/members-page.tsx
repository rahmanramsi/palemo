import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { MoreHorizontalIcon, PlusIcon, ShieldIcon, UserIcon, UserMinusIcon } from "lucide-react";
import { Suspense, useEffect, useEffectEvent, useRef, useState } from "react";

import { isForbiddenError } from "@/api/client";
import { useListDivisionMembers } from "@/api/generated/endpoints/organization/organization";
import type { Division } from "@/api/generated/model/division";
import type { DivisionMember } from "@/api/generated/model/divisionMember";
import { useActiveDivisionId } from "@/app/active-division";
import { useSession } from "@/app/session";
import { roleLabels } from "@/app/shell/shell-model";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast-manager";
import { PersonName } from "@/features/dashboard/components/person-name";
import { PanelBody } from "@/features/dashboard/panel/panel-body";
import { PanelLink, panelRowsClass } from "@/features/dashboard/panel/panel-link";
import { DivisionPageProblem } from "@/features/objectives/components/division-page";
import { MemberTeams } from "@/features/objectives/components/member-teams";
import {
  usePutDivisionMember,
  useRemoveDivisionMember,
} from "@/features/objectives/member-mutations";
import { DivisionToolsMenu } from "@/features/objectives/goals/division-tools-menu";
import { useCanManageOrg } from "@/features/org/use-can-manage-org";
import { useDivisionDetail } from "@/features/objectives/queries";
import { showErrorToast } from "@/shared/async/action-error-toast";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";
import { PageFrame } from "@/shared/components/page-frame";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { currentYear } from "@/features/objectives/year";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { useMediaQuery } from "@/shared/overlays/use-media-query";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";
import { DivisionSelectField } from "@/shared/pickers/division-select";

const AddMemberDialog = lazyWithRetry(
  () => import("@/features/objectives/components/add-member-dialog"),
);

const routeApi = getRouteApi("/_app/division/members");

const PICKER_IN_BAR_QUERY = "(min-width: 64rem)";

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
    <PanelLink record={{ kind: "person", id, divisionId }} className="block">
      <PersonName name={name} />
    </PanelLink>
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
            className="relative z-1 pointer-coarse:size-11"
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
        rowClassName="relative h-[3.3125rem]"
        narrow="rows"
        className={panelRowsClass}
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
          <div className="relative flex min-h-16 items-center justify-between gap-2 py-2 ps-4 pe-2 has-[[data-current]]:bg-selected">
            <div className="grid min-w-0 gap-0.5 text-sm">
              <MemberName id={m.user.id} name={m.user.name} divisionId={divisionId} />
              <span className="ps-8.5 text-[0.8125rem]/5 text-muted-foreground [overflow-wrap:anywhere]">
                {[role(m), ...m.teams.map((team) => team.name)].join(" · ")}
              </span>
            </div>
            {showActions ? (
              <span className="grid size-8 shrink-0 pointer-coarse:size-11">{actions(m)}</span>
            ) : null}
          </div>
        )}
        cardSkeletonClassName="h-16"
        empty={<EmptyState kind="no-data" title={t`No members yet`} />}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t`Remove ${removingName} from division?`}
        confirmLabel={t`Remove from division`}
        destructive
        pending={removal.isPending}
        onConfirm={confirmRemove}
      />
    </>
  );
}

function useMembersDivision() {
  const { division: requested } = routeApi.useSearch();
  const activeId = useActiveDivisionId();
  const list = useListSearch();
  const seen = useRef(activeId);
  const followActive = useEffectEvent(() => {
    if (requested) list.setFilters({ division: undefined, show: undefined }, { replace: true });
  });
  useEffect(() => {
    if (seen.current === activeId) return;
    seen.current = activeId;
    followActive();
  }, [activeId]);
  return {
    divisionId: requested ?? activeId,
    choose: (id: string) => list.setFilters({ division: id, show: undefined }),
  };
}

export function MembersPage() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const { divisionId, choose } = useMembersDivision();
  const division = useDivisionDetail(divisionId ?? undefined);
  const { role, tenantRole } = useSession();
  const canManageOrg = useCanManageOrg();
  const pickerInBar = useMediaQuery(PICKER_IN_BAR_QUERY);
  const rights = rightsOf(division.data);
  const [adding, setAdding] = useState(false);
  const addMounted = useMountAfterFirstOpen(adding);
  const picksDivision = tenantRole !== null;

  if ((!divisionId && !picksDivision) || division.isError)
    return <DivisionPageProblem divisionId={divisionId} division={division} />;

  const reserveAdd = !division.data && (canManageOrg || role === "supervisor");
  const canAdd = rights.manageStaff || rights.manageSupervisors;
  const picker = picksDivision ? (
    <FilterLabels hidden>
      <DivisionSelectField
        label={t`Division`}
        value={divisionId ?? undefined}
        knownLabel={division.data?.name}
        required
        className={pickerInBar ? "w-44 xl:w-64" : "w-full sm:w-72"}
        onValueChange={(id) => {
          if (id) choose(id);
        }}
      />
    </FilterLabels>
  ) : null;
  const addLabel = <BarActionLabel icon={PlusIcon} label={t`Add member`} />;
  return (
    <PageFrame
      title={t`Members`}
      documentTitle={division.data ? `${t`Members`} – ${division.data.name}` : undefined}
      body="fill"
      controls={pickerInBar ? picker : null}
      actions={
        divisionId ? (
          <>
            {canAdd ? (
              <Button
                onClick={() => setAdding(true)}
                onPointerEnter={() => void AddMemberDialog.preload()}
                onFocus={() => void AddMemberDialog.preload()}
                className={barActionSizeClass}
              >
                {addLabel}
              </Button>
            ) : reserveAdd ? (
              <span
                aria-hidden="true"
                className={buttonVariants({ className: cn("invisible", barActionSizeClass) })}
              >
                {addLabel}
              </span>
            ) : null}
            <DivisionToolsMenu
              division={division.data}
              divisionId={divisionId}
              year={search.year ?? currentYear()}
              activityValue="division"
            />
          </>
        ) : null
      }
    >
      <PanelBody name="division-members" toolbar={pickerInBar ? null : picker}>
        {divisionId ? (
          <MembersTable
            key={divisionId}
            divisionId={divisionId}
            rights={rights}
            reserveActions={reserveAdd}
            memberCount={division.data?.member_count}
          />
        ) : (
          <EmptyState kind="no-data" title={t`No division yet`} />
        )}
      </PanelBody>
      {addMounted && divisionId ? (
        <Suspense fallback={null}>
          <AddMemberDialog
            divisionId={divisionId}
            canAddSupervisor={rights.manageSupervisors}
            open={adding}
            onClose={() => setAdding(false)}
          />
        </Suspense>
      ) : null}
    </PageFrame>
  );
}

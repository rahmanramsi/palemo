import { useLingui } from "@lingui/react/macro";
import { PlusIcon } from "lucide-react";
import { Suspense, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { isForbiddenError } from "@/api/client";
import type { User } from "@/api/generated/model/user";
import { Forbidden } from "@/app/access-pages";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import {
  RoleText,
  StatusBadge,
  UserDivisions,
  UserName,
} from "@/features/users/components/user-cells";
import { UserRowActions, type UserActionKind } from "@/features/users/components/user-row-actions";
import { userFilterKeys, UsersFilters } from "@/features/users/components/users-filters";
import { useUsersList } from "@/features/users/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";
import { PageFrame } from "@/shared/components/page-frame";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const CreateUserDialog = lazyWithRetry(
  () => import("@/features/users/components/create-user-dialog"),
);
const UserActionDialog = lazyWithRetry(
  () => import("@/features/users/components/user-action-dialog"),
);

function EmailText({ email }: { email: string }) {
  const at = email.lastIndexOf("@");
  if (at <= 0) {
    return (
      <span className="block min-w-0 truncate" title={email}>
        {email}
      </span>
    );
  }
  return (
    <span className="flex min-w-0" title={email} dir="ltr">
      <span className={at <= 3 ? "shrink-0" : "min-w-[3ch] truncate"}>{email.slice(0, at)}</span>
      <span className="min-w-0 shrink-[0.001] truncate">{email.slice(at)}</span>
    </span>
  );
}

export function UsersPage() {
  const { t } = useLingui();
  const { me } = useSession();
  const selfId = me?.user.id;
  const canManage = me ? me.permissions.manage_users : true;
  const list = useListSearch();
  const { search, query } = useUsersList();
  const divisionLookup = useDivisionLookup();
  const divisions = divisionLookup.data;
  const lookupFailed = divisionLookup.isError;
  const overlay = useOverlayParam("new");
  const createOpen = overlay.value === "user";
  const createMounted = useMountAfterFirstOpen(createOpen);

  const [action, setAction] = useState<{ kind: UserActionKind; user: User; seq: number } | null>(
    null,
  );
  const [actionOpen, setActionOpen] = useState(false);
  const onAction = (kind: UserActionKind, user: User) => {
    setAction((prev) => ({ kind, user, seq: (prev?.seq ?? 0) + 1 }));
    setActionOpen(true);
  };

  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const hasFilters = Boolean(
    search.q ||
    search.role ||
    search.status ||
    search.division_id ||
    search.ecopa_linked !== undefined,
  );
  return (
    <PageFrame
      title={t`Users`}
      actions={
        canManage ? (
          <Button onClick={() => overlay.open("user")} className={barActionSizeClass}>
            <BarActionLabel icon={PlusIcon} label={t`Add user`} />
          </Button>
        ) : null
      }
    >
      {canManage ? <UsersFilters /> : null}
      <DataTable<User>
        cardsBelow="container"
        caption={t`Users`}
        errorTitle={t`Users couldn’t be loaded`}
        query={query}
        getRowKey={(u) => u.id}
        paginationLabel={t`Users pages`}
        columns={[
          {
            id: "name",
            header: t`Name`,
            width: "11.5rem",
            grow: 22,
            rowHeader: true,
            cell: (u) => <UserName user={u} isSelf={u.id === selfId} />,
          },
          {
            id: "email",
            header: t`Email`,
            cell: (u) => <EmailText email={u.email} />,
          },
          {
            id: "role",
            header: t`Role`,
            width: "7rem",
            grow: 11,
            skeletonWidth: "5rem",
            cell: (u) => <RoleText user={u} />,
          },
          {
            id: "divisions",
            header: t`Divisions`,
            width: "11rem",
            grow: 25,
            skeletonWidth: "6rem",
            cell: (u) => <UserDivisions user={u} lookup={divisions} failed={lookupFailed} />,
          },
          {
            id: "status",
            header: t`Status`,
            width: "7rem",
            grow: 10,
            skeletonWidth: "5rem",
            cell: (u) => <StatusBadge user={u} />,
          },
          {
            id: "actions",
            header: t`Actions`,
            width: "3.5rem",
            headerHidden: true,
            align: "end",
            skeletonWidth: "2rem",
            cell: (u) => <UserRowActions user={u} isSelf={u.id === selfId} onAction={onAction} />,
          },
        ]}
        renderCard={(u) => (
          <div className="flex items-start gap-3 rounded-xl border bg-card p-3">
            <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1">
              <UserName user={u} isSelf={u.id === selfId} />
              <p className="text-sm break-all text-muted-foreground">{u.email}</p>
              <p
                className={
                  u.tenant_role || u.is_platform_admin || u.status !== "active"
                    ? "flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
                    : "sr-only"
                }
              >
                <RoleText user={u} />
                {u.status === "active" ? null : <StatusBadge user={u} />}
              </p>
              <p className="text-sm text-muted-foreground">
                <UserDivisions user={u} lookup={divisions} failed={lookupFailed} />
              </p>
            </div>
            <UserRowActions user={u} isSelf={u.id === selfId} onAction={onAction} />
          </div>
        )}
        cardSkeletonClassName="h-[6.125rem]"
        empty={
          hasFilters ? (
            <EmptyState
              kind="no-results"
              onClearFilters={() => list.clearFilters(userFilterKeys)}
            />
          ) : (
            <EmptyState
              kind="no-data"
              title={t`No users yet`}
              description={t`Add the people who will use Palemo and choose their role.`}
              action={
                <Button
                  variant="outline"
                  onClick={() => overlay.open("user")}
                  className="pointer-coarse:h-11"
                >
                  <PlusIcon aria-hidden="true" data-icon="inline-start" />
                  {t`Add user`}
                </Button>
              }
            />
          )
        }
      />

      {createMounted ? (
        <Suspense fallback={null}>
          <CreateUserDialog open={createOpen} onClose={overlay.close} />
        </Suspense>
      ) : null}
      {action ? (
        <Suspense fallback={null}>
          <UserActionDialog
            key={action.seq}
            kind={action.kind}
            user={action.user}
            open={actionOpen}
            onOpenChange={setActionOpen}
          />
        </Suspense>
      ) : null}
    </PageFrame>
  );
}

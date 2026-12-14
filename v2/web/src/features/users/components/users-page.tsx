import { msg } from "@lingui/core/macro";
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
import { UsersFilters } from "@/features/users/components/users-filters";
import { useUsersList } from "@/features/users/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageHeader } from "@/shared/components/page";
import { DataTable } from "@/shared/data-table/data-table";
import { CopyButton } from "@/shared/display/copy-button";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const CreateUserDialog = lazyWithRetry(
  () => import("@/features/users/components/create-user-dialog"),
);
const UserActionDialog = lazyWithRetry(
  () => import("@/features/users/components/user-action-dialog"),
);

const title = msg`Users`;
const filterKeys = ["q", "role", "status", "division_id", "ecopa_linked"] as const;

/** Users admin screen (journey J-A2, UX §9.7): list, filters, add user, role/status/sessions. */
export function UsersPage() {
  const { t } = useLingui();
  const { me } = useSession();
  const selfId = me?.user.id;
  // Display only (the API authorizes): no add/filter controls for callers without manage_users,
  // who get the 403 state from GET /users. Shown in the dev role preview (no /me).
  const canManage = me ? me.permissions.manage_users : true;
  const list = useListSearch();
  const { search, query } = useUsersList();
  // One divisions request resolves every row's division names (no per-row requests).
  const divisionLookup = useDivisionLookup();
  const divisions = divisionLookup.data;
  const lookupFailed = divisionLookup.isError;
  const overlay = useOverlayParam("new");
  const createOpen = overlay.value === "user";
  const createMounted = useMountAfterFirstOpen(createOpen);

  // Confirmations are not URL-driven (UX §8.2); keep the target while the dialog animates out.
  // `seq` remounts the dialog per opening so its selection and error state start fresh.
  const [action, setAction] = useState<{ kind: UserActionKind; user: User; seq: number } | null>(
    null,
  );
  const [actionOpen, setActionOpen] = useState(false);
  const onAction = (kind: UserActionKind, user: User) => {
    setAction((prev) => ({ kind, user, seq: (prev?.seq ?? 0) + 1 }));
    setActionOpen(true);
  };

  // The server decides access: a 403 on the page's main list shows the forbidden state.
  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const hasFilters = Boolean(
    search.q ||
    search.role ||
    search.status ||
    search.division_id ||
    search.ecopa_linked !== undefined,
  );
  // Filled in the header; outline in the empty state, so one primary per view (W-31, F-r7-039).
  const addButton = (secondary = false) => (
    <Button
      variant={secondary ? "outline" : "default"}
      onClick={() => overlay.open("user")}
      className="pointer-coarse:h-11"
    >
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Add user`}
    </Button>
  );

  return (
    <>
      <PageHeader title={title} actions={canManage ? addButton() : undefined} />

      <div className="grid gap-4">
        {canManage ? <UsersFilters /> : null}
        <DataTable<User>
          caption={t`Users`}
          errorTitle={t`Users couldn’t be loaded`}
          query={query}
          getRowKey={(u) => u.id}
          paginationLabel={t`Users pages`}
          columns={[
            {
              id: "name",
              header: t`Name`,
              width: "14rem",
              rowHeader: true,
              cell: (u) => <UserName user={u} isSelf={u.id === selfId} />,
            },
            {
              // No width: the address takes the space left, so Status and Actions fit at 1280
              // (IA-26). A long address is cut in the column; the copy button gives the full value.
              id: "email",
              header: t`Email`,
              cell: (u) => {
                const name = u.name;
                return (
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="min-w-0 truncate" title={u.email}>
                      {u.email}
                    </span>
                    <CopyButton
                      value={u.email}
                      label={t`Copy email of ${name}`}
                      className="shrink-0"
                    />
                  </span>
                );
              },
            },
            {
              id: "role",
              header: t`Role`,
              width: "7rem",
              skeletonWidth: "5rem",
              cell: (u) => <RoleText user={u} />,
            },
            {
              id: "divisions",
              header: t`Divisions`,
              width: "11rem",
              skeletonWidth: "6rem",
              cell: (u) => <UserDivisions user={u} lookup={divisions} failed={lookupFailed} />,
            },
            {
              id: "status",
              header: t`Status`,
              width: "7rem",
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
                {/* The full address, wrapped anywhere (a long one has no break points). */}
                <p className="pl-10.5 text-sm break-all text-muted-foreground">{u.email}</p>
                <p className="flex flex-wrap items-center gap-2 pl-10.5 text-sm text-muted-foreground">
                  <RoleText user={u} />
                  {u.status === "active" ? null : <StatusBadge user={u} />}
                </p>
                <p className="pl-10.5 text-sm text-muted-foreground">
                  <UserDivisions user={u} lookup={divisions} failed={lookupFailed} />
                </p>
              </div>
              <UserRowActions user={u} isSelf={u.id === selfId} onAction={onAction} />
            </div>
          )}
          cardSkeletonClassName="h-[8.125rem]"
          empty={
            hasFilters ? (
              <EmptyState kind="no-results" onClearFilters={() => list.clearFilters(filterKeys)} />
            ) : (
              <EmptyState
                kind="no-data"
                title={t`No users yet`}
                description={t`Add the people who will use Palemo and choose their role.`}
                action={addButton(true)}
              />
            )
          }
        />
      </div>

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
    </>
  );
}

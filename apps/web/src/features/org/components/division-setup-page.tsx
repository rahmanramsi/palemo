import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { ArchiveIcon, HashIcon, HistoryIcon, PencilIcon, PlusIcon } from "lucide-react";
import { Suspense, useState, type ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import { Forbidden } from "@/app/access-pages";
import { useSetOwnedNavArea } from "@/app/shell/use-page-title";
import { Button } from "@/components/ui/button";
import { ArchivedRow } from "@/features/objectives/components/division-archived-row";
import { SupervisorNames } from "@/features/org/components/divisions-section";
import { TeamsSection } from "@/features/org/components/teams-section";
import { divisionRowActions } from "@/features/org/division-row-actions";
import { useDivision, usePrefetchDivisionTeams } from "@/features/org/queries";
import type { DivisionTeamsSearch } from "@/features/org/search";
import { useCanManageOrg } from "@/features/org/use-can-manage-org";
import { SkeletonText } from "@/shared/async/skeletons";
import { PageFrame } from "@/shared/components/page-frame";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import { isRecordId } from "@/shared/detail/record-id";
import { DetailFallback } from "@/shared/detail/detail-states";
import { useFormat } from "@/shared/lib/format";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { recallListSearch } from "@/shared/lib/list-memory";

const DivisionNameDialog = lazyWithRetry(
  () => import("@/features/org/components/division-name-dialog"),
);
const DivisionPrefixDialog = lazyWithRetry(
  () => import("@/features/org/components/division-prefix-dialog"),
);
const ArchiveDivisionDialog = lazyWithRetry(
  () => import("@/features/org/components/archive-division-dialog"),
);
const AddMemberDialog = lazyWithRetry(
  () => import("@/features/objectives/components/add-member-dialog"),
);

const LIST_PATH = "/admin/divisions";

type DialogKind = "name" | "prefix" | "supervisor" | "archive";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-0.5 px-4 py-3">
      <dt className="text-[0.8125rem] text-muted-foreground">{label}</dt>
      <dd className="flex min-h-7 min-w-0 items-center gap-1 text-sm font-medium">{children}</dd>
    </div>
  );
}

function DivisionFacts({
  division,
  onOpen,
}: {
  division: Division | undefined;
  onOpen: (kind: DialogKind) => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const active = division?.archived_at === null;
  const pending = <SkeletonText width="6rem" className="h-5" />;
  return (
    <dl className="grid divide-y rounded-lg border bg-card md:grid-cols-[13rem_minmax(0,1fr)_10rem] md:divide-x md:divide-y-0">
      <Fact label={t`Task number prefix`}>
        {division ? (
          <>
            <span className="font-numeric">{division.task_prefix}</span>
            {active && division.permissions.can_change_task_prefix === true ? (
              <Button
                variant="ghost"
                size="icon-sm"
                className="pointer-coarse:size-11"
                aria-label={t`Change task number prefix`}
                onClick={() => onOpen("prefix")}
              >
                <PencilIcon aria-hidden="true" className="size-3.5" />
              </Button>
            ) : null}
          </>
        ) : (
          pending
        )}
      </Fact>
      <Fact label={t`Supervisors`}>
        {!division ? (
          pending
        ) : division.supervisors.length === 0 &&
          active &&
          division.permissions.can_manage_supervisors === true ? (
          <Button
            variant="outline"
            size="sm"
            className="pointer-coarse:h-11"
            onClick={() => onOpen("supervisor")}
          >
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            {t`Choose supervisor`}
          </Button>
        ) : (
          <SupervisorNames people={division.supervisors} />
        )}
      </Fact>
      <Fact label={t`Members`}>
        {division ? (
          <span className="font-numeric tabular-nums">{format.number(division.member_count)}</span>
        ) : (
          pending
        )}
      </Fact>
    </dl>
  );
}

function DivisionDialogs({
  division,
  opened,
  onClose,
}: {
  division: Division;
  opened: { kind: DialogKind; open: boolean };
  onClose: () => void;
}) {
  const { kind, open } = opened;
  return (
    <Suspense fallback={null}>
      {kind === "name" ? (
        <DivisionNameDialog open={open} onClose={onClose} division={division} />
      ) : kind === "prefix" ? (
        <DivisionPrefixDialog open={open} onClose={onClose} division={division} />
      ) : kind === "archive" ? (
        <ArchiveDivisionDialog
          division={division}
          open={open}
          onOpenChange={(next) => {
            if (!next) onClose();
          }}
        />
      ) : (
        <AddMemberDialog
          divisionId={division.id}
          canAddSupervisor
          asSupervisor
          open={open}
          onClose={onClose}
        />
      )}
    </Suspense>
  );
}

function useDivisionActions(
  division: Division | undefined,
  onOpen: (kind: DialogKind) => void,
): DetailAction[] {
  const { t } = useLingui();
  const navigate = useNavigate();
  if (!division) return [];
  const allowed = divisionRowActions(division);
  const active = division.archived_at === null;
  return [
    allowed.rename && {
      id: "rename",
      label: t`Rename division`,
      icon: PencilIcon,
      onSelect: () => onOpen("name"),
    },
    active &&
      division.permissions.can_change_task_prefix === true && {
        id: "prefix",
        label: t`Change task number prefix`,
        icon: HashIcon,
        onSelect: () => onOpen("prefix"),
      },
    {
      id: "activity",
      label: t`Open activity`,
      icon: HistoryIcon,
      onSelect: () =>
        void navigate({
          to: "/admin/audit",
          search: { entity_type: "division", entity_id: division.id },
        }),
    },
    allowed.archive && {
      id: "archive",
      label: t`Archive division`,
      icon: ArchiveIcon,
      onSelect: () => onOpen("archive"),
    },
  ].filter((action) => action !== false);
}

export function DivisionSetupPage({
  divisionId,
  search,
}: {
  divisionId: string;
  search: DivisionTeamsSearch;
}) {
  const { t } = useLingui();
  const canManageOrg = useCanManageOrg();
  const validId = isRecordId(divisionId);
  const query = useDivision(divisionId);
  usePrefetchDivisionTeams(divisionId, search);
  useSetOwnedNavArea(LIST_PATH);
  const [opened, setOpened] = useState<{ kind: DialogKind; open: boolean } | null>(null);
  const onOpen = (kind: DialogKind) => setOpened({ kind, open: true });
  const division = query.data;
  const actions = useDivisionActions(division, onOpen);

  if (!canManageOrg) return <Forbidden embedded />;
  if (!division && !(validId && query.isPending))
    return (
      <DetailFallback
        query={query}
        validId={validId}
        objectName={t`Division`}
        errorTitle={t`Division couldn’t be loaded`}
        unavailable={{
          title: t`Division not available`,
          list: { label: t`Go to Divisions`, link: { to: LIST_PATH } },
        }}
      />
    );

  const listSearch: Record<string, unknown> = {
    ...recallListSearch(LIST_PATH, {}),
    archived: division && division.archived_at !== null ? true : undefined,
  };
  return (
    <PageFrame
      title={division?.name ?? t`Division`}
      pending={!division}
      documentTitle={division ? `${division.name} – ${t`Divisions`}` : undefined}
      crumbs={[{ label: t`Divisions`, link: { to: LIST_PATH, search: listSearch } }]}
      actions={
        division ? (
          <DetailOverflowMenu actions={actions} variant="ghost" />
        ) : (
          <span aria-hidden="true" className="size-9 shrink-0 pointer-coarse:size-11" />
        )
      }
      after={
        division && opened ? (
          <DivisionDialogs
            division={division}
            opened={opened}
            onClose={() => setOpened((now) => (now ? { ...now, open: false } : now))}
          />
        ) : null
      }
    >
      {division ? <ArchivedRow key={division.id} division={division} /> : null}
      <DivisionFacts division={division} onOpen={onOpen} />
      <TeamsSection
        divisionId={divisionId}
        search={search}
        canManage={division?.permissions.can_manage_teams === true}
        reserveActions={!division}
      />
    </PageFrame>
  );
}

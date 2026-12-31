import { useLingui } from "@lingui/react/macro";
import { ArchiveIcon, ArchiveRestoreIcon, ExternalLinkIcon } from "lucide-react";
import { Suspense } from "react";

import type { NotificationGroup } from "@/api/generated/model/notificationGroup";
import { Button, buttonVariants } from "@/components/ui/button";
import { groupFacts, RowMoreMenu } from "@/features/collaboration/components/inbox-row";
import {
  RowLink,
  rowTarget,
  useSubjectTitle,
  useUnavailableSubject,
  type RowTarget,
} from "@/features/collaboration/components/inbox-subject";
import {
  inboxMenuActions,
  type InboxRowAction,
  type InboxTab,
} from "@/features/collaboration/inbox-model";
import { useKpiReaderPanels } from "@/features/objectives/kpi-panels";
import { useKpi } from "@/features/objectives/queries";
import { ErrorState } from "@/shared/async/error-state";
import { EmptyState } from "@/shared/async/empty-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { cardClass } from "@/shared/components/card";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { PersonTime } from "@/shared/display/person-time";
import { useFormat } from "@/shared/lib/format";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";
import { ReaderBody, ReaderHeader, ReaderTitle } from "@/shared/list-reader/reader-parts";

const KpiView = lazyWithRetry(() =>
  import("@/features/objectives/components/kpi-view").then((m) => ({ default: m.KpiView })),
);

const noAction = () => undefined;

export function InboxReader({
  group,
  tab,
  onAction,
}: {
  group: NotificationGroup;
  tab: InboxTab;
  onAction: (action: InboxRowAction) => void;
}) {
  const { t } = useLingui();
  const title = useSubjectTitle(group);
  const unavailable = useUnavailableSubject(group);
  const name = title ?? unavailable;
  const target = rowTarget(group);
  const archived = tab === "archived";
  const facts = groupFacts(group);
  return (
    <>
      <ReaderHeader>
        <Button
          type="button"
          variant="ghost"
          onClick={() => onAction(archived ? "unarchive" : "archive")}
        >
          {archived ? (
            <ArchiveRestoreIcon aria-hidden="true" data-icon="inline-start" />
          ) : (
            <ArchiveIcon aria-hidden="true" data-icon="inline-start" />
          )}
          {archived ? t`Unarchive` : t`Archive`}
        </Button>
        {target?.kind === "kpi" ? (
          <RowLink
            target={target}
            onClick={noAction}
            className={buttonVariants({ variant: "ghost" })}
          >
            <ExternalLinkIcon aria-hidden="true" data-icon="inline-start" />
            {t`Go to KPI`}
          </RowLink>
        ) : null}
        <RowMoreMenu
          label={t`Actions for ${name}`}
          actions={inboxMenuActions(tab, facts).filter(
            (action) => action === "read" || action === "unread",
          )}
          onAction={onAction}
          snooze={null}
          unfollow={null}
        />
      </ReaderHeader>
      <ReaderBody>
        {target?.kind === "kpi" ? (
          <KpiBody kpiId={target.kpiId} />
        ) : (
          <DigestBody group={group} name={name} />
        )}
      </ReaderBody>
    </>
  );
}

function BodySkeleton() {
  return (
    <div className="grid gap-5">
      <SkeletonBlock className="h-5 w-40 rounded-md" />
      <SkeletonBlock className="h-7.5 w-3/4 rounded-md" />
      <SkeletonBlock className="h-40 rounded-lg" />
      <LoadingStatus />
    </div>
  );
}

function KpiBody({ kpiId }: { kpiId: string }) {
  const { t } = useLingui();
  const query = useKpi(kpiId);
  const panels = useKpiReaderPanels();
  if (query.data)
    return (
      <Suspense fallback={<BodySkeleton />}>
        <KpiView kpi={query.data} panels={panels} />
      </Suspense>
    );
  if (!query.error) return <BodySkeleton />;
  return isUnavailableError(query.error) ? (
    <EmptyState title={t`KPI unavailable`} />
  ) : (
    <ErrorState
      title={t`KPI couldn’t be loaded`}
      error={query.error}
      onRetry={() => void query.refetch()}
    />
  );
}

function CountLink({ target, label, count }: { target: RowTarget; label: string; count: number }) {
  const format = useFormat();
  return (
    <li className="border-t first:border-t-0">
      <RowLink
        target={target}
        onClick={noAction}
        className="flex min-h-12 items-center justify-between gap-4 px-4 py-2 focus-visible:-outline-offset-2 pointer-fine:hover:bg-muted/50"
      >
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground tabular-nums">{format.number(count)}</span>
      </RowLink>
    </li>
  );
}

function DigestBody({ group, name }: { group: NotificationGroup; name: string }) {
  const { t } = useLingui();
  const { digest, created_at: at } = group.latest;
  const overdue = digest?.overdue_tasks ?? 0;
  const reviews = digest?.pending_reviews ?? 0;
  const overdueTarget: RowTarget = group.division
    ? { kind: "overdue", divisionId: group.division.id }
    : { kind: "overview" };
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5 text-sm">
      <div className="grid gap-1">
        <p className="text-muted-foreground">
          <PersonTime name={t`Team digest`} at={at} />
        </p>
        <ReaderTitle>{name}</ReaderTitle>
      </div>
      {overdue > 0 || reviews > 0 ? (
        <ul className={cn(cardClass, "overflow-hidden")}>
          {overdue > 0 ? (
            <CountLink target={overdueTarget} label={t`Overdue tasks`} count={overdue} />
          ) : null}
          {reviews > 0 ? (
            <CountLink target={{ kind: "reviews" }} label={t`Reviews waiting`} count={reviews} />
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

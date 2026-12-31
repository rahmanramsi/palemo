import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { LockOpenIcon, PencilIcon, UserCheckIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import type { PersonalScore } from "@/api/generated/model/personalScore";
import type { PersonalScoreKpi } from "@/api/generated/model/personalScoreKpi";
import type { PersonalScoreProject } from "@/api/generated/model/personalScoreProject";
import { NotFound } from "@/app/access-pages";
import { useSession } from "@/app/session";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { Button } from "@/components/ui/button";
import { useThisYear, YearSelect } from "@/features/dashboard/components/dashboard-controls";
import { ProjectResult } from "@/features/dashboard/components/project-result";
import { RecordKpiLink } from "@/features/dashboard/components/record-kpi-link";
import { SectionHeading } from "@/features/dashboard/components/section-heading";
import { PanelBody } from "@/features/dashboard/panel/panel-body";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import {
  CheckScoreDialog,
  SetScoreDialog,
  UnlockScoreDialog,
} from "@/features/scores/components/score-dialogs";
import { ClampedText } from "@/shared/display/clamped-text";
import { ScoreSummary } from "@/features/scores/components/score-summary";
import { usePersonalScore } from "@/features/scores/queries";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { cardClass } from "@/shared/components/card";
import { PageFrame } from "@/shared/components/page-frame";
import { DataTable } from "@/shared/data-table/data-table";
import type { DataTableColumn } from "@/shared/data-table/types";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { useOriginCrumbs } from "@/shared/detail/origin-crumbs";
import { PersonTime } from "@/shared/display/person-time";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const routeApi = getRouteApi("/_app/scores/$userId");

type OpenDialog = "set" | "adjust" | "unlock" | "check";

export function PersonalScorePage() {
  const { userId } = routeApi.useParams();
  return <PersonalScoreContent key={userId} userId={userId} />;
}

function PersonalScoreContent({ userId }: { userId: string }) {
  const { t } = useLingui();
  const isMobile = useIsMobile();
  const list = useListSearch();
  const thisYear = useThisYear();
  const year = routeApi.useSearch().year ?? thisYear;
  const self = useSession().me?.user.id === userId;
  const ownKpis = useRoleHasArea("/my-kpis");
  const query = usePersonalScore(userId, year);
  const score = query.data;
  const busy = query.isPlaceholderData;
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const crumbs = useOriginCrumbs(
    self && ownKpis
      ? [{ label: t`My KPIs`, link: { to: "/my-kpis" } }]
      : [{ label: t`Performance`, link: { to: "/overview" } }],
  );
  if (isUnavailableError(query.error) && !score) return <NotFound embedded />;
  const title = score?.person.name ?? t`Final score`;
  const close = () => setDialog(null);
  const more: DetailAction[] = score
    ? [
        ...(score.if_set
          ? [
              {
                id: "adjust",
                label: t`Adjust score`,
                icon: PencilIcon,
                onSelect: () => setDialog("adjust"),
              },
            ]
          : []),
        ...(score.permissions.check_divisions.length > 0
          ? [
              {
                id: "check",
                label: t`Mark as checked`,
                icon: UserCheckIcon,
                onSelect: () => setDialog("check"),
              },
            ]
          : []),
        ...(score.permissions.can_unlock
          ? [
              {
                id: "unlock",
                label: t`Unlock score`,
                icon: LockOpenIcon,
                onSelect: () => setDialog("unlock"),
              },
            ]
          : []),
      ]
    : [];
  const actionClass = "active:scale-[0.97] pointer-coarse:h-11 max-md:flex-1";
  const showMenu = isMobile && score?.if_set != null;
  const decisions =
    more.length > 0 || score?.if_set ? (
      <span className={cn("flex items-center gap-2", isMobile && "mt-4")}>
        {showMenu
          ? null
          : more.map((action) => (
              <Button
                key={action.id}
                variant="outline"
                disabled={busy}
                className={actionClass}
                onClick={() => action.onSelect?.()}
              >
                {action.label}
              </Button>
            ))}
        {score?.if_set ? (
          <Button disabled={busy} className={actionClass} onClick={() => setDialog("set")}>
            {t`Set score`}
          </Button>
        ) : null}
        {showMenu ? <DetailOverflowMenu actions={busy ? [] : more} /> : null}
      </span>
    ) : null;
  return (
    <PageFrame
      title={title}
      pending={!score && !query.error}
      documentTitle={score ? `${score.person.name} – ${t`Final score`}` : undefined}
      crumbs={crumbs}
      body="fill"
      help={
        <span className="contents max-sm:*:-mx-1">
          <ReadingGuide topics={["personal-score"]} />
        </span>
      }
      controls={
        <YearSelect
          year={year}
          onChange={(next) => list.setFilters({ year: next })}
          className="w-22 shrink-0 sm:w-24"
        />
      }
      actions={isMobile ? null : decisions}
    >
      <PanelBody name="final-score">
        {query.error && !score ? (
          <ErrorState
            error={query.error}
            title={t`The final score couldn’t be loaded`}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <div className="@container/score">
            {score ? null : <LoadingStatus />}
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 @4xl/score:grid-cols-[minmax(0,1fr)_20rem] @4xl/score:grid-rows-[auto_1fr] @4xl/score:gap-x-4">
              <div className="min-w-0 @4xl/score:col-start-2 @4xl/score:pt-10">
                <ScoreSummary
                  score={score}
                  likelySet={year < thisYear}
                  busy={busy}
                  footer={isMobile ? decisions : null}
                />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-6 @4xl/score:col-start-1 @4xl/score:row-span-2 @4xl/score:row-start-1">
                <KpiRows query={query} score={score} />
                {score ? <ProjectRows query={query} score={score} /> : null}
              </div>
              {score && score.checks.length > 0 ? (
                <div className="min-w-0 @4xl/score:col-start-2">
                  <Checks score={score} />
                </div>
              ) : null}
            </div>
          </div>
        )}
      </PanelBody>
      {score && !busy && dialog === "set" ? (
        <SetScoreDialog score={score} adjust={false} onClose={close} />
      ) : null}
      {score && !busy && dialog === "adjust" ? (
        <SetScoreDialog score={score} adjust onClose={close} />
      ) : null}
      {score && !busy && dialog === "unlock" ? (
        <UnlockScoreDialog score={score} onClose={close} />
      ) : null}
      {score && !busy && dialog === "check" ? (
        <CheckScoreDialog score={score} onClose={close} />
      ) : null}
    </PageFrame>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid min-w-0 content-start gap-3">
      <SectionHeading id={id} title={title} />
      {children}
    </section>
  );
}

type QueryState = {
  error: unknown;
  isPending: boolean;
  isPlaceholderData: boolean;
  refetch: () => unknown;
};

const rowsOf = <T,>(query: QueryState, items: T[] | undefined) => ({
  data: items ? { items, next_cursor: null, prev_cursor: null } : undefined,
  error: query.error,
  isPending: query.isPending,
  isPlaceholderData: query.isPlaceholderData,
  refetch: query.refetch,
});

const phoneCard =
  "grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border bg-card p-3 text-sm [overflow-wrap:anywhere]";

function KpiRows({ query, score }: { query: QueryState; score: PersonalScore | undefined }) {
  const { t } = useLingui();
  const format = useFormat();
  const severalDivisions = new Set(score?.kpis.map((k) => k.division.id)).size > 1;
  const name = (k: PersonalScoreKpi) => (
    <span className="grid gap-0.5">
      {k.can_open ? (
        <RecordKpiLink kpiId={k.id} className="font-medium">
          {k.name}
        </RecordKpiLink>
      ) : (
        <span className="font-medium [overflow-wrap:anywhere]">{k.name}</span>
      )}
      <span className="text-xs text-muted-foreground">
        {severalDivisions ? `${k.objective_name} · ${k.division.name}` : k.objective_name}
      </span>
    </span>
  );
  const achievement = (k: PersonalScoreKpi) => {
    const counted = k.counted === null ? null : format.percentExact(k.counted);
    return (
      <span className="grid gap-0.5">
        <span className="font-numeric tabular-nums">
          {k.achievement === null ? t`No actual` : format.percentExact(k.achievement)}
        </span>
        {counted !== null && k.counted !== k.achievement ? (
          <span className="text-xs text-muted-foreground">{t`Counted as ${counted}`}</span>
        ) : null}
      </span>
    );
  };
  const missing = (k: PersonalScoreKpi) =>
    k.missing_periods > 0 ? (
      <span className="font-numeric tabular-nums">{format.number(k.missing_periods)}</span>
    ) : (
      <span className="text-muted-foreground">–</span>
    );
  const asZero = (k: PersonalScoreKpi) => {
    if (k.zero_periods === 0) return null;
    const periods = format.number(k.zero_periods);
    const counted = format.percentExact(0);
    return (
      <span className="text-xs text-muted-foreground">
        {k.zero_periods === k.missing_periods
          ? t`Counted as ${counted}`
          : t`${periods} counted as 0%`}
      </span>
    );
  };
  const columns: DataTableColumn<PersonalScoreKpi>[] = [
    { id: "name", header: t`KPI`, rowHeader: true, minWidth: "12rem", cell: name },
    {
      id: "missing",
      header: t`Periods not filled`,
      width: "9rem",
      grow: 18,
      align: "end",
      cell: (k) => (
        <span className="grid gap-0.5 justify-items-end">
          {missing(k)}
          {asZero(k)}
        </span>
      ),
    },
    {
      id: "achievement",
      header: t`Achievement`,
      width: "9rem",
      grow: 24,
      align: "end",
      cell: achievement,
    },
  ];
  const other = score?.other_divisions;
  const otherAverage = other
    ? other.kpi_average === null
      ? "–"
      : format.percentExact(other.kpi_average)
    : "";
  return (
    <Section id="score-kpis" title={t`KPIs`}>
      <DataTable<PersonalScoreKpi>
        caption={t`KPIs`}
        errorTitle={t`The final score couldn’t be loaded`}
        query={rowsOf(query, score?.kpis)}
        getRowKey={(k) => k.id}
        skeletonRows={3}
        rowClassName="h-16"
        cardSkeletonClassName="h-28"
        columns={columns}
        renderCard={(k) => (
          <div className={phoneCard}>
            {name(k)}
            <span className="flex flex-wrap justify-between gap-x-4 gap-y-1">
              {achievement(k)}
              {k.missing_periods > 0 ? (
                <span className="grid gap-0.5 text-end">
                  <span className="text-muted-foreground">
                    {t`Periods not filled`} {missing(k)}
                  </span>
                  {asZero(k)}
                </span>
              ) : null}
            </span>
          </div>
        )}
        empty={
          <p className={cn(cardClass, "px-4 py-3 text-sm text-muted-foreground")}>
            {t`No scored KPIs`}
          </p>
        }
      />
      {other ? (
        <dl className="flex flex-wrap gap-x-6 gap-y-1 px-1 text-sm">
          {[
            { label: t`KPIs in other divisions`, value: format.number(other.kpi_count) },
            { label: t`Achievement`, value: otherAverage },
            { label: t`Periods not filled`, value: format.number(other.missing_periods) },
            {
              label: t`Projects on time`,
              value: `${format.number(other.projects_on_time)} / ${format.number(other.project_count)}`,
            },
          ].map((fact) => (
            <div key={fact.label} className="flex gap-1.5">
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd className="font-numeric tabular-nums">{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </Section>
  );
}

function ProjectRows({ query, score }: { query: QueryState; score: PersonalScore }) {
  const { t } = useLingui();
  const format = useFormat();
  const name = (p: PersonalScoreProject) =>
    p.can_open ? (
      <Link
        to="/projects/$projectId"
        params={{ projectId: p.id }}
        className="font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3"
      >
        {p.name}
      </Link>
    ) : (
      <span className="font-medium [overflow-wrap:anywhere]">{p.name}</span>
    );
  const date = (value: string | null) => (
    <span className="font-numeric tabular-nums">{value ? format.date(value) : "–"}</span>
  );
  return (
    <Section id="score-projects" title={t`Projects`}>
      <DataTable<PersonalScoreProject>
        caption={t`Projects`}
        errorTitle={t`The final score couldn’t be loaded`}
        query={rowsOf(query, score.projects)}
        getRowKey={(p) => p.id}
        skeletonRows={2}
        rowClassName="h-14"
        cardSkeletonClassName="h-28"
        columns={[
          { id: "name", header: t`Project`, rowHeader: true, minWidth: "12rem", cell: name },
          {
            id: "due",
            header: t`Due date`,
            width: "9rem",
            grow: 14,
            cell: (p) => date(p.due_date),
          },
          {
            id: "finished",
            header: t`Finished`,
            width: "9rem",
            grow: 14,
            cell: (p) => date(p.completed_on),
          },
          {
            id: "result",
            header: t`Result`,
            width: "8rem",
            grow: 12,
            cell: (p) => <ProjectResult onTime={p.on_time} />,
          },
        ]}
        renderCard={(p) => (
          <div className={phoneCard}>
            {name(p)}
            <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <span>
                <span className="text-muted-foreground">{t`Due date`}</span> {date(p.due_date)}
              </span>
              <ProjectResult onTime={p.on_time} />
            </span>
          </div>
        )}
        empty={
          <p className={cn(cardClass, "px-4 py-3 text-sm text-muted-foreground")}>
            {t`No counted projects`}
          </p>
        }
      />
    </Section>
  );
}

function Checks({ score }: { score: PersonalScore }) {
  const { t } = useLingui();
  return (
    <Section id="score-checks" title={t`Supervisor check`}>
      <ul className={cn(cardClass, "divide-y text-sm")}>
        {score.checks.map((check) => (
          <li key={check.division.id} className="grid grid-cols-[minmax(0,1fr)] gap-1 px-4 py-3">
            <span className="font-medium [overflow-wrap:anywhere]">{check.division.name}</span>
            <PersonTime
              name={check.checked_by.name}
              at={check.checked_at}
              className="text-muted-foreground"
            />
            {check.note ? <ClampedText lines={4}>{check.note}</ClampedText> : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}

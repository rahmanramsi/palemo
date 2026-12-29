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
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import {
  CheckScoreDialog,
  SetScoreDialog,
  UnlockScoreDialog,
} from "@/features/scores/components/score-dialogs";
import { ScoreTiles } from "@/features/scores/components/score-tiles";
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
import { KpiLink } from "@/shared/display/kpi-link";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const routeApi = getRouteApi("/_app/scores/$userId");

type OpenDialog = "set" | "adjust" | "unlock" | "check";

export function PersonalScorePage() {
  const { userId } = routeApi.useParams();
  return <PersonalScoreContent key={userId} userId={userId} />;
}

function PersonalScoreContent({ userId }: { userId: string }) {
  const { t } = useLingui();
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
  return (
    <PageFrame
      title={title}
      pending={!score && !query.error}
      documentTitle={score ? `${score.person.name} – ${t`Final score`}` : undefined}
      crumbs={crumbs}
      help={
        <span className="contents max-sm:*:-mx-1">
          <ReadingGuide topics={["personal-score"]} />
        </span>
      }
      controls={
        score || query.error ? (
          <YearSelect
            year={year}
            onChange={(next) => list.setFilters({ year: next })}
            className="w-20 shrink-0 sm:w-24"
          />
        ) : null
      }
      actions={
        <>
          <span className="hidden items-center gap-2 sm:flex">
            {more.map((action) => (
              <Button
                key={action.id}
                variant="outline"
                disabled={busy}
                className="pointer-coarse:h-11"
                onClick={() => action.onSelect?.()}
              >
                {action.label}
              </Button>
            ))}
          </span>
          {score?.if_set ? (
            <Button
              disabled={busy}
              className="pointer-coarse:h-11"
              onClick={() => setDialog("set")}
            >
              {t`Set score`}
            </Button>
          ) : null}
          <span className="contents sm:hidden">
            <DetailOverflowMenu variant="ghost" actions={busy ? [] : more} />
          </span>
        </>
      }
    >
      {query.error && !score ? (
        <ErrorState
          error={query.error}
          title={t`The final score couldn’t be loaded`}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          {score ? null : <LoadingStatus />}
          <ScoreTiles score={score} busy={busy} />
          {score ? <Decision score={score} /> : null}
          {score ? <KpiRows query={query} score={score} /> : null}
          {score ? <ProjectRows query={query} score={score} /> : null}
          {score && score.checks.length > 0 ? <Checks score={score} /> : null}
        </div>
      )}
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
      <h2 id={id} className="font-heading text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Decision({ score }: { score: PersonalScore }) {
  const { t } = useLingui();
  const format = useFormat();
  if (!score.set_by) return null;
  const facts = [
    {
      label: t`Set by`,
      value: score.self_set ? `${score.set_by.name} · ${t`Own score`}` : score.set_by.name,
    },
    ...(score.adjustment_reason !== null
      ? [
          {
            label: t`Calculated score`,
            value:
              score.calculated_score === null ? "–" : format.percentExact(score.calculated_score),
          },
          { label: t`Reason for the adjustment`, value: score.adjustment_reason },
        ]
      : []),
  ];
  return (
    <dl className={cn(cardClass, "grid gap-x-8 gap-y-3 px-4 py-3 text-sm sm:grid-cols-3")}>
      {facts.map((fact) => (
        <div key={fact.label} className="grid content-start gap-0.5">
          <dt className="text-muted-foreground">{fact.label}</dt>
          <dd className="[overflow-wrap:anywhere] whitespace-pre-line">{fact.value}</dd>
        </div>
      ))}
    </dl>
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

function KpiRows({ query, score }: { query: QueryState; score: PersonalScore }) {
  const { t } = useLingui();
  const format = useFormat();
  const severalDivisions = new Set(score.kpis.map((k) => k.division.id)).size > 1;
  const name = (k: PersonalScoreKpi) => (
    <span className="grid gap-0.5">
      {k.can_open ? (
        <KpiLink kpiId={k.id} className="font-medium">
          {k.name}
        </KpiLink>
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
    { id: "achievement", header: t`Achievement`, width: "11rem", grow: 20, cell: achievement },
    {
      id: "missing",
      header: t`Periods not filled`,
      width: "9rem",
      grow: 14,
      cell: (k) => (
        <span className="grid gap-0.5">
          {missing(k)}
          {asZero(k)}
        </span>
      ),
    },
  ];
  const other = score.other_divisions;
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
        query={rowsOf(query, score.kpis)}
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
        className="font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline"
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
  const format = useFormat();
  return (
    <Section id="score-checks" title={t`Supervisor check`}>
      <ul className={cn(cardClass, "divide-y text-sm")}>
        {score.checks.map((check) => (
          <li key={check.division.id} className="grid gap-1 px-4 py-3">
            <span className="text-muted-foreground">
              {check.division.name} · {check.checked_by.name} ·{" "}
              <span className="font-numeric tabular-nums">
                {format.timestampDate(check.checked_at)}
              </span>
            </span>
            {check.note ? (
              <p className="max-w-[65ch] [overflow-wrap:anywhere] whitespace-pre-line">
                {check.note}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}

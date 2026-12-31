import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import type { GoalTreeDivision } from "@/api/generated/model/goalTreeDivision";
import { Button, buttonVariants } from "@/components/ui/button";
import { PanelScroller } from "@/features/dashboard/panel/side-panel";
import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionPageProblem } from "@/features/objectives/components/division-page";
import { DivisionStatementDialog } from "@/features/objectives/components/division-statement-dialog";
import { GoalActionsProvider } from "@/features/objectives/goals/goal-actions";
import { useGoalActions } from "@/features/objectives/goals/goal-actions-context";
import { chooseGoalArea } from "@/features/objectives/goals/chosen-goal-area";
import { useGoalArea } from "@/features/objectives/goals/goal-area";
import { GoalPanelHost } from "@/features/objectives/goals/goal-panel";
import { useGoalPanel } from "@/features/objectives/goals/goal-panel-context";
import { GoalPhoneList, GoalPhonePending } from "@/features/objectives/goals/goal-phone-list";
import { parseGoalRef, parseGoalStack } from "@/features/objectives/goals/goal-ref";
import { useGoalReveal } from "@/features/objectives/goals/goal-return";
import {
  GoalTableFrame,
  GoalTablePending,
  GoalTableRows,
} from "@/features/objectives/goals/goal-table";
import {
  bringIntoView,
  titleOf,
  useGoalTableKeys,
} from "@/features/objectives/goals/goal-table-keys";
import { GoalTools } from "@/features/objectives/goals/goal-tools";
import { goalNodeRef, goalNodeRefText, type GoalNode } from "@/features/objectives/goals/goal-tree";
import { useGoalTree } from "@/features/objectives/goals/goal-tree-queries";
import { GoalsFrame } from "@/features/objectives/goals/goals-frame";
import { useGoalTable, type GoalTable } from "@/features/objectives/goals/use-goal-table";
import { useHrefTemplate } from "@/features/objectives/goals/use-href-template";
import { useDivisionDetail } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { LoadMoreButton } from "@/shared/data-table/load-more";
import { isPlainClick } from "@/shared/lib/plain-click";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const routeApi = getRouteApi("/_app/division/");

function DivisionRowStatus({
  node,
  table,
  year,
}: {
  node: GoalNode;
  table: GoalTable;
  year: number;
}): ReactNode {
  const { t } = useLingui();
  const read = table.opened.get(node.id);
  if (read?.error)
    return (
      <span className="flex items-center gap-3">
        {t`Goals couldn’t be loaded`}
        <Button variant="outline" size="sm" onClick={read.retry}>
          {t`Try again`}
        </Button>
      </span>
    );
  if (read?.isPending) return <span className="text-muted-foreground">{t`Loading…`}</span>;
  if (!read || read.division?.truncated)
    return (
      <Link
        to="/division"
        search={{ division: node.id, year: year === currentYear() ? undefined : year }}
        className={buttonVariants({ variant: "ghost", size: "sm" })}
        onClick={(event) => {
          if (isPlainClick(event)) chooseGoalArea(node.id);
        }}
      >
        {t`View all objectives`}
      </Link>
    );
  return (
    <span className="text-muted-foreground">
      {table.filtered ? t`No results for these filters` : t`No goals in ${year}`}
    </span>
  );
}

function GoalsEmpty({
  table,
  division,
  year,
}: {
  table: GoalTable;
  division: GoalTreeDivision | undefined;
  year: number;
}) {
  const { t } = useLingui();
  const access = useObjectiveAccess();
  const actions = useGoalActions();
  if (table.filtered) return <EmptyState kind="no-results" onClearFilters={table.clearFilters} />;
  const withoutMissions =
    division !== undefined && division.missions.every((item) => item.mission.archived_at !== null);
  if (!withoutMissions)
    return (
      <EmptyState
        title={table.group === "mission" ? t`No goals in ${year}` : t`No KPIs in ${year}`}
      />
    );
  return (
    <EmptyState
      title={t`No missions yet`}
      action={
        access.canEditStatement(division) ? (
          <Button variant="outline" onClick={actions.addMission}>
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            {t`Add mission`}
          </Button>
        ) : null
      }
    />
  );
}

function useRevealed(
  table: GoalTable,
  reveal: { id: string } | null,
  root: { current: HTMLElement | null },
  onFound: (key: string) => void,
) {
  const [asked, setAsked] = useState<{ id: string } | null>(null);
  const show = routeApi.useSearch({ select: (search) => search.show });
  const [startId] = useState(() => parseGoalStack(show)[0]?.id);
  const [started, setStarted] = useState(false);
  if (!started && table.lines.length > 0) {
    setStarted(true);
    if (startId && !reveal) setAsked({ id: startId });
  }
  const [taken, setTaken] = useState<{ id: string } | null>(null);
  if (reveal && reveal !== taken) {
    setTaken(reveal);
    setAsked(reveal);
  }
  const line = asked ? table.lines.find((item) => item.node.id === asked.id) : undefined;
  const openPath = useEffectEvent((id: string) => table.openPathTo(id));
  useEffect(() => {
    if (asked) openPath(asked.id);
  }, [asked, table.nodes]);
  const key = line?.key;
  const found = useEffectEvent(onFound);
  useEffect(() => {
    if (key === undefined) return;
    found(key);
    bringIntoView(titleOf(root.current, key));
    const done = requestAnimationFrame(() => setAsked(null));
    return () => cancelAnimationFrame(done);
  }, [key, root]);
}

function GoalsBody({
  table,
  division,
  year,
  wholeOrganization,
  pending,
  reveal,
  footer,
}: {
  table: GoalTable;
  division: GoalTreeDivision | undefined;
  year: number;
  wholeOrganization: boolean;
  pending: boolean;
  reveal: { id: string } | null;
  footer: ReactNode;
}) {
  const phone = useIsMobile();
  const panel = useGoalPanel();
  const hrefTemplate = useHrefTemplate();
  const root = useRef<HTMLDivElement>(null);
  const [reached, setReached] = useState<string | null>(null);
  const { lines } = table;
  const activeKey =
    lines.find((line) => line.key === reached)?.key ??
    lines.find((line) => goalNodeRefText(line.node) === panel?.root)?.key ??
    lines[0]?.key ??
    null;
  const listed = new Set(lines.map((line) => goalNodeRefText(line.node)));
  const selected =
    [panel?.current, panel?.root].find((text) => text != null && listed.has(text)) ?? null;
  const toggle = (node: GoalNode, open: boolean) => table.setOpen([node], open);
  useRevealed(table, reveal, root, setReached);
  const onKeyDown = useGoalTableKeys({
    root,
    lines,
    activeKey,
    enabled: !phone,
    onToggle: toggle,
    onMove: (node) => {
      const ref = goalNodeRef(node);
      if (ref && !phone) panel?.follow(ref);
    },
  });
  const onClick = (event: MouseEvent) => {
    const link = (event.target as Element).closest<HTMLElement>("[data-goal-open]");
    const ref = parseGoalRef(link?.dataset["goalOpen"] ?? "");
    if (!link || !ref || !isPlainClick(event)) return;
    event.preventDefault();
    link.focus({ preventScroll: true });
    panel?.open(ref);
  };
  const onFocus = (event: FocusEvent) => {
    const row = (event.target as Element).closest("tr, li");
    const key = row?.querySelector<HTMLElement>("[data-goal-title]")?.dataset["goalTitle"];
    if (key !== undefined) setReached(key);
  };
  const statusOf = (node: GoalNode) => {
    const read = table.opened.get(node.id);
    const complete = read && !read.isPending && !read.error && !read.division?.truncated;
    return complete && node.children.length > 0 ? null : (
      <DivisionRowStatus node={node} table={table} year={year} />
    );
  };
  const rows = {
    table,
    year,
    withDivision: wholeOrganization,
    hrefTemplate,
    onToggle: toggle,
    statusOf,
  };
  const empty = !pending && lines.length === 0;
  return (
    <div
      ref={root}
      onKeyDown={onKeyDown}
      onClick={onClick}
      onFocus={onFocus}
      className={empty ? "pt-4" : undefined}
    >
      {empty ? (
        <GoalsEmpty table={table} division={division} year={year} />
      ) : phone ? (
        pending ? (
          <GoalPhonePending />
        ) : (
          <GoalPhoneList {...rows} />
        )
      ) : (
        <GoalTableFrame table={table} withDivision={wholeOrganization}>
          {(columnCount) =>
            pending ? (
              <GoalTablePending columnCount={columnCount} />
            ) : (
              <GoalTableRows
                {...rows}
                selected={selected}
                activeKey={activeKey}
                columnCount={columnCount}
              />
            )
          }
        </GoalTableFrame>
      )}
      {pending ? <LoadingStatus /> : footer}
    </div>
  );
}

function MissionDialogOf({ divisions }: { divisions: readonly GoalTreeDivision[] }) {
  const { editMission } = routeApi.useSearch();
  const [last, setLast] = useState<string>();
  const divisionId = editMission
    ? divisions.find((division) =>
        division.missions.some((item) => item.mission.id === editMission),
      )?.id
    : undefined;
  if (divisionId && divisionId !== last) setLast(divisionId);
  const division = useDivisionDetail(last).data;
  return division ? <DivisionStatementDialog key={division.id} division={division} /> : null;
}

export function GoalsPage() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const navigate = useNavigate();
  const access = useObjectiveAccess();
  const year = search.year ?? currentYear();
  const area = useGoalArea({ wholeOrganization: true });
  const { divisionId } = area;
  const wholeOrganization = divisionId === null && area.seesAll;
  const division = useDivisionDetail(divisionId ?? undefined);
  const tree = useGoalTree({ divisionId, year, enabled: divisionId !== null || area.seesAll });
  const { reveal, show } = useGoalReveal();
  const table = useGoalTable({ divisions: tree.divisions, wholeOrganization, year, reveal });
  const { isPending, error, refetch } = tree.query;

  if ((!divisionId && !area.seesAll) || division.isError)
    return <DivisionPageProblem title={t`Goals`} divisionId={divisionId} division={division} />;

  const forget = (id: string) => {
    if (!parseGoalStack(search.show).some((ref) => ref.id === id)) return;
    void navigate({
      to: ".",
      search: ((prev: Record<string, unknown>) => ({ ...prev, show: undefined })) as never,
      replace: true,
      resetScroll: false,
    });
  };
  const opened = [...table.opened.values()].flatMap((read) => read.division ?? []);
  const known = [...opened, ...tree.divisions];
  return (
    <GoalActionsProvider
      year={year}
      divisionId={divisionId}
      canCreate={wholeOrganization || access.canCreate(division.data, year) === true}
      onCreated={(objective) => show(objective.id)}
      onDeleted={forget}
    >
      <GoalsFrame
        view={t`Division goals`}
        area={area}
        year={year}
        division={division.data}
        tools={<GoalTools table={table} />}
      >
        <GoalPanelHost source={{ divisions: known, isPending }}>
          <PanelScroller name={`goals-${divisionId ?? "all"}`} className="gap-0 pt-0">
            {error && !tree.query.data ? (
              <div className="pt-4">
                <ErrorState
                  title={t`Goals couldn’t be loaded`}
                  error={error}
                  onRetry={() => void refetch()}
                />
              </div>
            ) : (
              <GoalsBody
                key={divisionId ?? "all"}
                table={table}
                division={wholeOrganization ? undefined : tree.divisions[0]}
                year={year}
                wholeOrganization={wholeOrganization}
                pending={isPending}
                reveal={reveal}
                footer={<LoadMoreButton {...tree.paging}>{t`Load more objectives`}</LoadMoreButton>}
              />
            )}
          </PanelScroller>
        </GoalPanelHost>
      </GoalsFrame>
      {wholeOrganization ? <MissionDialogOf divisions={known} /> : null}
    </GoalActionsProvider>
  );
}

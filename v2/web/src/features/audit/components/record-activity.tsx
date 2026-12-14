// Lazy chunk: the "Activity" section of a detail page (UX §18, D-13, D-14) for everyone who can
// read the record: GET /{tasks|projects|objectives|kpis|divisions}/{id}/activity (the record's and
// its children's changes, e.g. a task's checklist items and reviews, an objective's KPIs, a KPI's
// check-ins and knowledge links, a division's teams). Newest first, cursor-paged ("Show older activity", 10 per page); consecutive events of
// the same action by the same actor on the same item are merged into one row with a count. Each
// row: what happened (and to which child), who, when, and the changed fields with readable
// before → after values where the API gives them (never free text; ids as the record's or user's
// name from `before_name` / `after_name`, e.g. `task_id`, `team_id`, `pic_id`; a knowledge link row
// names the knowledge item from its `knowledge_id` change, never its id). Nothing renders until
// the first page arrives (no placeholder that could collapse in view); empty: the section is left
// out; a new record version keeps the shown entries until its first page replaces them. A failed
// load shows an error with "Try again" in this section only.
import type { MessageDescriptor } from "@lingui/core";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Plural, useLingui } from "@lingui/react/macro";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BotIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { getListKpiActivityQueryKey, listKpiActivity } from "@/api/generated/endpoints/kpis/kpis";
import {
  getListObjectiveActivityQueryKey,
  listObjectiveActivity,
} from "@/api/generated/endpoints/objectives/objectives";
import {
  getListDivisionActivityQueryKey,
  listDivisionActivity,
} from "@/api/generated/endpoints/organization/organization";
import {
  getListProjectActivityQueryKey,
  listProjectActivity,
} from "@/api/generated/endpoints/projects/projects";
import {
  getListTaskActivityQueryKey,
  listTaskActivity,
} from "@/api/generated/endpoints/tasks/tasks";
import type { ActivityChange } from "@/api/generated/model/activityChange";
import type { ActivityCheckin } from "@/api/generated/model/activityCheckin";
import type { ActivityEntry } from "@/api/generated/model/activityEntry";
import type { ActivityList } from "@/api/generated/model/activityList";
import { auditFieldLabels } from "@/features/audit/field-labels";
import { actionLabel } from "@/features/audit/labels";
import { enumLabels } from "@/features/audit/value-labels";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { ErrorState } from "@/shared/async/error-state";
import { flattenPages, LoadMoreButton, nextCursorParam } from "@/shared/data-table/load-more";
import { DetailSection } from "@/shared/detail/detail-page";
import { RelativeTime } from "@/shared/display/relative-time";
import { useFormat } from "@/shared/lib/format";
import { usePermissions } from "@/shared/lib/permissions";

const PAGE = 10;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export type ActivityRecordType = "task" | "project" | "objective" | "kpi" | "division";

type Fetcher = (
  id: string,
  params: { limit: number; cursor?: string },
  options: { signal: AbortSignal },
) => Promise<ActivityList>;

const sources: Record<
  ActivityRecordType,
  { key: (id: string, params: { limit: number }) => readonly unknown[]; fetch: Fetcher }
> = {
  task: { key: getListTaskActivityQueryKey, fetch: listTaskActivity },
  project: { key: getListProjectActivityQueryKey, fetch: listProjectActivity },
  objective: { key: getListObjectiveActivityQueryKey, fetch: listObjectiveActivity },
  kpi: { key: getListKpiActivityQueryKey, fetch: listKpiActivity },
  division: { key: getListDivisionActivityQueryKey, fetch: listDivisionActivity },
};

type Group = { first: ActivityEntry; count: number };

const KNOWLEDGE_LINK = /^knowledge_link\.(create|delete)$/u;

/**
 * The knowledge item of a `knowledge_link.create` (after) / `knowledge_link.delete` (before)
 * entry: its id and title as the API sends them (title null: deleted or not readable).
 */
function linkedKnowledge(entry: ActivityEntry): { id: string; name: string | null } | null {
  const match = KNOWLEDGE_LINK.exec(entry.action);
  if (!match) return null;
  const change = entry.changes.find((c) => c.field === "knowledge_id");
  if (!change) return null;
  const create = match[1] === "create";
  const id = create ? change.after : change.before;
  if (typeof id !== "string") return null;
  return { id, name: create ? change.after_name : change.before_name };
}

/** Consecutive events with the same action, actor and item become one row (D-13). */
function groupEntries(entries: ActivityEntry[]): Group[] {
  const groups: Group[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (
      last &&
      last.first.action === entry.action &&
      last.first.entity.id === entry.entity.id &&
      (last.first.actor?.id ?? null) === (entry.actor?.id ?? null) &&
      // Each knowledge link keeps its own row: the row names the knowledge item.
      linkedKnowledge(last.first)?.id === linkedKnowledge(entry)?.id &&
      // Each check-in change keeps its own row: the row names its period and values.
      last.first.checkin === null &&
      entry.checkin === null
    ) {
      last.count += 1;
    } else {
      groups.push({ first: entry, count: 1 });
    }
  }
  return groups;
}

/** A readable value, or null when it is not shown (ids, lists, objects: the field name only). */
function useValueText() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  return (value: unknown, labels: Record<string, MessageDescriptor> | undefined): string | null => {
    if (value === null || value === undefined) return t`None`;
    if (typeof value === "string") {
      const label = labels?.[value];
      if (label) return i18n._(label);
      if (ISO_DATE.test(value)) return format.date(value);
      if (TIMESTAMP.test(value)) return format.dateTime(value);
      return null;
    }
    if (typeof value === "boolean") return value ? t`Yes` : t`No`;
    if (typeof value === "number") return format.number(value);
    return null;
  };
}

/**
 * A KPI check-in change (`ActivityEntry.checkin`): its period (the API's period label, else the
 * period start date) and the value: saved → the new value; changed → old → new; deleted → the
 * old value. The check-in note is never shown (the API doesn't send it).
 */
function CheckinChange({ checkin }: { checkin: ActivityCheckin }) {
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const periodText = usePeriodText();
  const label = (field: string) => {
    const message = auditFieldLabels[field];
    return message ? i18n._(message) : field;
  };
  const period = checkin.period
    ? periodText(checkin.period.label, true)
    : format.date(checkin.period_start);
  const { value_before: before, value_after: after } = checkin;
  // Saved: only the new value; deleted: only the old one.
  const only = after ?? before;
  const number = (value: number) => (
    <span className="font-numeric text-foreground tabular-nums">{format.number(value)}</span>
  );
  return (
    <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
      <li className="[overflow-wrap:anywhere]">
        {label("period_start")} <span className="text-foreground">{period}</span>
      </li>
      {only !== null ? (
        <li className="[overflow-wrap:anywhere]">
          {label("value")}{" "}
          {before !== null && after !== null ? (
            <>
              {number(before)}
              {" → "}
              {number(after)}
            </>
          ) : (
            number(only)
          )}
        </li>
      ) : null}
    </ul>
  );
}

function ChangeList({ entry, recordId }: { entry: ActivityEntry; recordId: string }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const valueText = useValueText();
  if (entry.checkin) return <CheckinChange checkin={entry.checkin} />;
  const nameText = (value: unknown, name: string | null) =>
    value === null || value === undefined ? t`None` : name;
  const byField = new Map<string, ActivityChange>(entry.changes.map((c) => [c.field, c]));
  // A child's reference to this record (a review's or checklist item's `task_id` on the task's
  // page) says nothing new: left out.
  const self = (field: string) => {
    const c = byField.get(field);
    return c !== undefined && c.after === recordId && (c.before === null || c.before === recordId);
  };
  // A knowledge link (on this record or, e.g. on an objective's page, on one of its KPIs): which
  // knowledge item, by its title; deleted or not readable → "Not available", never the id.
  const knowledge = linkedKnowledge(entry);
  if (knowledge) {
    const label = auditFieldLabels.knowledge_id;
    return (
      <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <li className="min-w-0 [overflow-wrap:anywhere]">
          {label ? i18n._(label) : null}{" "}
          {knowledge.name === null ? (
            <span>{t`Not available`}</span>
          ) : (
            <Link
              to="/knowledge/$id"
              params={{ id: knowledge.id }}
              className="text-foreground underline-offset-4 hover:underline"
            >
              {knowledge.name}
            </Link>
          )}
        </li>
      </ul>
    );
  }
  // Creates, deletes, archives and restores: the action says it all.
  if (entry.fields.length === 0 || /\.(create|delete|archive|unarchive)$/u.test(entry.action))
    return null;
  // Who changed the status is the row's actor already.
  const fields = entry.fields.filter((field) => field !== "status_changed_by" && !self(field));
  if (fields.length === 0) return null;
  return (
    <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
      {fields.map((field) => {
        const label = auditFieldLabels[field];
        const name = label ? i18n._(label) : field;
        const change = byField.get(field);
        if (!change) return <li key={field}>{name}</li>;
        const labels = enumLabels(entry.entity.type, field);
        // A single-id field (assignee, KPI, mission, …) carries the record's name from the API;
        // an id without a name (deleted or not readable) leaves the field name only.
        const named = change.before_name !== null || change.after_name !== null;
        const before = named
          ? nameText(change.before, change.before_name)
          : valueText(change.before, labels);
        const after = named
          ? nameText(change.after, change.after_name)
          : valueText(change.after, labels);
        if (before === null || after === null) return <li key={field}>{name}</li>;
        return (
          <li key={field} className="[overflow-wrap:anywhere]">
            {name} <span className="text-foreground">{before}</span>
            {" → "}
            <span className="text-foreground">{after}</span>
          </li>
        );
      })}
    </ul>
  );
}

export default function RecordActivity({
  type,
  id,
  version,
  onFirstPage,
}: {
  type: ActivityRecordType;
  id: string;
  /** In the query key: a new version of the record starts the list again from the newest. */
  version: number;
  /** Called once the first page has arrived (or failed). */
  onFirstPage?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  // The event itself opens in the audit log for whoever may read it (display only).
  const viewAudit = usePermissions()?.view_audit === true;
  const source = sources[type];
  const params = { limit: PAGE };
  const query = useInfiniteQuery({
    queryKey: [...source.key(id, params), "infinite", version],
    queryFn: ({ pageParam, signal }) =>
      source.fetch(id, { ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    // Same record (the component is keyed by it), new version: keep the rows until the new ones.
    placeholderData: keepPreviousData,
  });
  const settled = !query.isPending;
  const onFirstPageRef = useRef(onFirstPage);
  useEffect(() => {
    onFirstPageRef.current = onFirstPage;
  });
  useEffect(() => {
    if (settled) onFirstPageRef.current?.();
  }, [settled]);
  const entries = flattenPages(query.data);
  if (query.isPending || (query.isSuccess && entries.length === 0)) return null;
  return (
    <DetailSection id="record-activity-heading" title={t`Activity`}>
      {query.isError && entries.length === 0 ? (
        <ErrorState
          title={t`Activity couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <ol className="grid gap-0 border-s ps-4">
            {groupEntries(entries).map(({ first, count }) => {
              const action = actionLabel(i18n, first.action);
              // A child's change (checklist item, KPI, check-in, knowledge link, team): name the child.
              const child = first.entity.id !== id ? first.entity.name : null;
              return (
                <li key={first.id} className="relative grid gap-0.5 py-2 text-sm">
                  <span
                    aria-hidden="true"
                    className="absolute top-3.5 -start-[1.3125rem] size-2 rounded-full bg-border"
                  />
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    {viewAudit ? (
                      <Link
                        to="/audit"
                        search={{ event: first.id }}
                        className="font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline"
                      >
                        {action}
                      </Link>
                    ) : (
                      <span className="font-medium [overflow-wrap:anywhere]">{action}</span>
                    )}
                    {child ? (
                      <span className="min-w-0 [overflow-wrap:anywhere]">{child}</span>
                    ) : null}
                    {count > 1 ? (
                      <span className="font-numeric text-muted-foreground tabular-nums">
                        <Plural value={count} one="# time" other="# times" />
                      </span>
                    ) : null}
                  </span>
                  <ChangeList entry={first} recordId={id} />
                  <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-muted-foreground">
                    {first.actor ? (
                      <span className="max-w-[24ch] min-w-0 truncate" title={first.actor.name}>
                        {first.actor.name}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <BotIcon aria-hidden="true" className="size-4" />
                        {t`System`}
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <RelativeTime timestamp={first.at} />
                  </span>
                </li>
              );
            })}
          </ol>
          <LoadMoreButton
            hasNextPage={query.hasNextPage}
            isFetchingNextPage={query.isFetchingNextPage}
            fetchNextPage={query.fetchNextPage}
          >
            {t`Show older activity`}
          </LoadMoreButton>
        </>
      )}
    </DetailSection>
  );
}

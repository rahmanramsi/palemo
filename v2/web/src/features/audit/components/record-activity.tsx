import type { MessageDescriptor } from "@lingui/core";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Plural, useLingui } from "@lingui/react/macro";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BotIcon } from "lucide-react";

import {
  getListKnowledgeActivityQueryKey,
  listKnowledgeActivity,
} from "@/api/generated/endpoints/knowledge/knowledge";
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
import { getListTaskFeedQueryKey, listTaskFeed } from "@/api/generated/endpoints/tasks/tasks";
import type { ActivityChange } from "@/api/generated/model/activityChange";
import type { ActivityCheckin } from "@/api/generated/model/activityCheckin";
import type { ActivityEntry } from "@/api/generated/model/activityEntry";
import type { ActivityList } from "@/api/generated/model/activityList";
import type { ActivityPerson } from "@/api/generated/model/activityPerson";
import { auditFieldLabels } from "@/features/audit/field-labels";
import { actionLabel } from "@/features/audit/labels";
import { enumLabels } from "@/features/audit/value-labels";
import { peopleRoleLabels } from "@/features/objectives/labels";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { ErrorState } from "@/shared/async/error-state";
import { flattenPages, LoadMoreButton, nextCursorParam } from "@/shared/data-table/load-more";
import { EmptyState } from "@/shared/async/empty-state";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import { RelativeTime } from "@/shared/display/relative-time";
import { useFormat } from "@/shared/lib/format";
import { usePermissions } from "@/shared/lib/permissions";

const PAGE = 10;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export type ActivityRecordType =
  "task" | "project" | "objective" | "kpi" | "division" | "knowledge";

type Fetcher = (
  id: string,
  params: { limit: number; cursor?: string },
  options: { signal: AbortSignal },
) => Promise<ActivityList>;

const activityOnly = { kind: "activity" } as const;

const listTaskEvents: Fetcher = async (id, params, options) => {
  const page = await listTaskFeed(id, { ...params, ...activityOnly }, options);
  return {
    items: page.items.flatMap(({ activity, count }) =>
      activity ? Array.from({ length: count }, () => activity) : [],
    ),
    next_cursor: page.next_cursor,
    prev_cursor: null,
  };
};

const sources: Record<
  ActivityRecordType,
  { key: (id: string, params: { limit: number }) => readonly unknown[]; fetch: Fetcher }
> = {
  task: {
    key: (id, params) => getListTaskFeedQueryKey(id, { ...params, ...activityOnly }),
    fetch: listTaskEvents,
  },
  project: { key: getListProjectActivityQueryKey, fetch: listProjectActivity },
  objective: { key: getListObjectiveActivityQueryKey, fetch: listObjectiveActivity },
  kpi: { key: getListKpiActivityQueryKey, fetch: listKpiActivity },
  division: { key: getListDivisionActivityQueryKey, fetch: listDivisionActivity },
  knowledge: { key: getListKnowledgeActivityQueryKey, fetch: listKnowledgeActivity },
};

type Group = { first: ActivityEntry; count: number };

const FREE_TEXT_CHANGE_FIELDS = new Set(["status_reason"]);
const ID_LIST_CHANGE_FIELDS = new Set(["people", "supervisor_ids", "member_ids"]);

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

function listDiff(change: ActivityChange): { added: string[]; removed: string[] } {
  const before = stringList(change.before);
  const after = stringList(change.after);
  return {
    added: after.filter((v) => !before.includes(v)),
    removed: before.filter((v) => !after.includes(v)),
  };
}

function hasListDiff(change: ActivityChange): boolean {
  const { added, removed } = listDiff(change);
  return added.length + removed.length > 0;
}

interface PersonRoles {
  userId: string;
  name: string | null;
  roles: string[];
}

function rolesByUser(people: readonly ActivityPerson[]): Map<string, PersonRoles> {
  const byUser = new Map<string, PersonRoles>();
  for (const person of people) {
    const entry = byUser.get(person.user_id) ?? {
      userId: person.user_id,
      name: person.name,
      roles: [],
    };
    if (!entry.roles.includes(person.role)) entry.roles.push(person.role);
    entry.name ??= person.name;
    byUser.set(person.user_id, entry);
  }
  return byUser;
}

interface PeopleDiff {
  added: { person: PersonRoles; roles: string[] }[];
  removed: { person: PersonRoles; roles: string[] }[];
  roleChanged: { person: PersonRoles; before: string[]; after: string[] }[];
}

function peopleDiff(
  beforePeople: readonly ActivityPerson[],
  afterPeople: readonly ActivityPerson[],
): PeopleDiff {
  const before = rolesByUser(beforePeople);
  const after = rolesByUser(afterPeople);
  const diff: PeopleDiff = { added: [], removed: [], roleChanged: [] };
  for (const [userId, now] of after) {
    const was = before.get(userId);
    const gained = now.roles.filter((role) => !was?.roles.includes(role));
    const lost = was ? was.roles.filter((role) => !now.roles.includes(role)) : [];
    if (!was) diff.added.push({ person: now, roles: now.roles });
    else if (gained.length > 0 && lost.length > 0)
      diff.roleChanged.push({ person: now, before: was.roles, after: now.roles });
    else if (gained.length > 0) diff.added.push({ person: now, roles: gained });
    else if (lost.length > 0) diff.removed.push({ person: now, roles: lost });
  }
  for (const [userId, was] of before) {
    if (!after.has(userId)) diff.removed.push({ person: was, roles: was.roles });
  }
  return diff;
}

function hasPeopleDiff(diff: PeopleDiff): boolean {
  return diff.added.length + diff.removed.length + diff.roleChanged.length > 0;
}

function peopleDiffOf(change: ActivityChange): PeopleDiff | null {
  if (!change.before_people && !change.after_people) return null;
  const diff = peopleDiff(change.before_people ?? [], change.after_people ?? []);
  return hasPeopleDiff(diff) ? diff : null;
}

function NamedPeopleChange({ diff }: { diff: PeopleDiff }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const roleText = (roles: readonly string[]) =>
    roles
      .map((role) => {
        const label = peopleRoleLabels[role as keyof typeof peopleRoleLabels];
        return label ? i18n._(label) : role;
      })
      .join(", ");
  const personName = (person: PersonRoles) => person.name ?? t`Unknown user`;
  const withRoles = (items: PeopleDiff["added"]) =>
    items.map(({ person, roles }) => `${personName(person)} (${roleText(roles)})`).join(", ");
  return (
    <>
      {diff.added.length > 0 ? (
        <li className="[overflow-wrap:anywhere]">
          {t`Added`} <span className="text-foreground">{withRoles(diff.added)}</span>
        </li>
      ) : null}
      {diff.removed.length > 0 ? (
        <li className="[overflow-wrap:anywhere]">
          {t`Removed`} <span className="text-foreground">{withRoles(diff.removed)}</span>
        </li>
      ) : null}
      {diff.roleChanged.map(({ person, before, after }) => (
        <li key={person.userId} className="[overflow-wrap:anywhere]">
          {t`Role`} <span className="text-foreground">{personName(person)}</span>{" "}
          <span className="text-foreground">{roleText(before)}</span>
          {" → "}
          <span className="text-foreground">{roleText(after)}</span>
        </li>
      ))}
    </>
  );
}

function PeopleCountChange({ field, change }: { field: string; change: ActivityChange }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const label = auditFieldLabels[field];
  const name = label ? i18n._(label) : field;
  const { added, removed } = listDiff(change);
  const addedCount = added.length;
  const removedCount = removed.length;
  return (
    <li className="[overflow-wrap:anywhere]">
      {name}{" "}
      <span className="text-foreground">
        {addedCount > 0 ? t`${addedCount} added` : null}
        {addedCount > 0 && removedCount > 0 ? " · " : null}
        {removedCount > 0 ? t`${removedCount} removed` : null}
      </span>
    </li>
  );
}

const KNOWLEDGE_LINK = /^knowledge_link\.(create|delete)$/u;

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

function groupEntries(entries: ActivityEntry[]): Group[] {
  const groups: Group[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (
      last &&
      last.first.action === entry.action &&
      last.first.entity.id === entry.entity.id &&
      (last.first.actor?.id ?? null) === (entry.actor?.id ?? null) &&
      linkedKnowledge(last.first)?.id === linkedKnowledge(entry)?.id &&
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

function useChangeValues() {
  const { t } = useLingui();
  const valueText = useValueText();
  return (entityType: string, change: ActivityChange): { before: string; after: string } | null => {
    const labels = enumLabels(entityType, change.field);
    const named = change.before_name !== null || change.after_name !== null;
    const textOf = (value: unknown, name: string | null) => {
      if (!named) return valueText(value, labels);
      return value === null || value === undefined ? t`None` : name;
    };
    const before = textOf(change.before, change.before_name);
    const after = textOf(change.after, change.after_name);
    return before === null || after === null ? null : { before, after };
  };
}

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
  const valuesOf = useChangeValues();
  if (entry.checkin) return <CheckinChange checkin={entry.checkin} />;
  const byField = new Map<string, ActivityChange>(entry.changes.map((c) => [c.field, c]));
  const self = (field: string) => {
    const c = byField.get(field);
    return c !== undefined && c.after === recordId && (c.before === null || c.before === recordId);
  };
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
  if (entry.fields.length === 0 || /\.(create|delete|archive|unarchive)$/u.test(entry.action))
    return null;
  const fields = entry.fields.filter((field) => field !== "status_changed_by" && !self(field));
  if (fields.length === 0) return null;
  return (
    <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
      {fields.map((field) => {
        const label = auditFieldLabels[field];
        const name = label ? i18n._(label) : field;
        const change = byField.get(field);
        if (!change) return <li key={field}>{name}</li>;
        const namedPeople = peopleDiffOf(change);
        if (namedPeople) return <NamedPeopleChange key={field} diff={namedPeople} />;
        if (ID_LIST_CHANGE_FIELDS.has(field) && hasListDiff(change))
          return <PeopleCountChange key={field} field={field} change={change} />;
        if (
          FREE_TEXT_CHANGE_FIELDS.has(field) &&
          typeof change.after === "string" &&
          change.after.trim()
        )
          return (
            <li
              key={field}
              className="line-clamp-3 w-full [overflow-wrap:anywhere] whitespace-pre-line"
            >
              {name} <span className="text-foreground">{change.after}</span>
            </li>
          );
        const values = valuesOf(entry.entity.type, change);
        if (!values) return <li key={field}>{name}</li>;
        const { before, after } = values;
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
}: {
  type: ActivityRecordType;
  id: string;
  version: number;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const viewAudit = usePermissions()?.view_audit === true;
  const source = sources[type];
  const params = { limit: PAGE };
  const query = useInfiniteQuery({
    queryKey: [...source.key(id, params), "infinite", version],
    queryFn: ({ pageParam, signal }) =>
      source.fetch(id, { ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    placeholderData: keepPreviousData,
  });
  const entries = flattenPages(query.data);
  if (query.isPending) return <ActivitySkeleton />;
  if (query.isSuccess && entries.length === 0) {
    return <EmptyState title={t`No activity yet`} />;
  }
  return (
    <div className="grid min-w-0 content-start gap-3">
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
    </div>
  );
}

function ActivitySkeleton() {
  return (
    <div className="grid gap-4 border-s ps-4 pt-2">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} aria-hidden="true" className="grid gap-1.5">
          <SkeletonText width="12rem" className="h-4" />
          <SkeletonText width="8rem" className="h-4" />
        </div>
      ))}
      <LoadingStatus />
    </div>
  );
}

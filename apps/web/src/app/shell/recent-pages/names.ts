import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { isForbiddenError, isNotFoundError } from "@/api/client";
import { getGetKpiQueryOptions } from "@/api/generated/endpoints/kpis/kpis";
import { getGetObjectiveQueryOptions } from "@/api/generated/endpoints/objectives/objectives";
import { getGetDivisionQueryOptions } from "@/api/generated/endpoints/organization/organization";
import { getGetProjectQueryOptions } from "@/api/generated/endpoints/projects/projects";
import { getGetReviewQueryOptions } from "@/api/generated/endpoints/reviews/reviews";
import { getGetTaskQueryOptions } from "@/api/generated/endpoints/tasks/tasks";
import { useSession } from "@/app/session";
import {
  distinctRecentLabels,
  isRecentFormRoute,
  OVERVIEW_ROUTE,
  recordOfRecentPage,
  type RecentPage,
  type RecordRef,
} from "@/app/shell/recent-pages/model";
import { isTaskId, taskIdFromKeyOptions, taskKeyOf } from "@/features/tasks/queries";

const sectionLabels: Record<string, MessageDescriptor> = {
  "/_app/org/": msg`Organization`,
  "/_app/org/settings": msg`Organization`,
  "/_app/platform/ecopa/": msg`Ecopa integration`,
  "/_app/platform/ecopa/sync": msg`Ecopa integration`,
};

function nameQueryOptions({ kind, id }: RecordRef) {
  switch (kind) {
    case "project":
      return getGetProjectQueryOptions(id, { query: { select: (data) => data.name } });
    case "task":
      return getGetTaskQueryOptions(id, { query: { select: (data) => data.title } });
    case "objective":
      return getGetObjectiveQueryOptions(id, { query: { select: (data) => data.name } });
    case "kpi":
      return getGetKpiQueryOptions(id, { query: { select: (data) => data.name } });
    case "review":
      return getGetReviewQueryOptions(id, { query: { select: (data) => data.task.title } });
    case "division":
      return getGetDivisionQueryOptions(id, { query: { select: (data) => data.name } });
  }
}

const isGone = (error: unknown) => isForbiddenError(error) || isNotFoundError(error);
const refKey = ({ kind, id }: RecordRef) => `${kind}:${id.toLowerCase()}`;
const uniqueBy = <T>(items: readonly T[], keyOf: (item: T) => string): T[] => [
  ...new Map(items.map((item) => [keyOf(item), item])).values(),
];

export interface NamedRecentPage {
  page: RecentPage;
  label: string;
  gone: boolean;
}

export function useNamedRecentPages(
  pages: readonly RecentPage[],
  activeDivisionId: string | null,
): NamedRecentPage[] {
  const { i18n } = useLingui();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const allDivisions = me?.permissions.view_all_divisions === true;

  const refs = pages.map((page) => recordOfRecentPage(page, activeDivisionId));
  const taskKeyOfRef = (ref: RecordRef | null) =>
    ref?.kind === "task" && !isTaskId(ref.id) ? taskKeyOf(ref.id) : null;
  const taskKeys = activeDivisionId
    ? uniqueBy(
        refs.map(taskKeyOfRef).filter((key) => key !== null),
        (key) => key,
      )
    : [];
  const taskIds = useQueries({
    queries: taskKeys.map((key) =>
      taskIdFromKeyOptions(queryClient, { division_id: activeDivisionId ?? "", key }),
    ),
  });
  const resolved = refs.map((ref) => {
    const key = taskKeyOfRef(ref);
    if (key === null) return { ref, gone: false };
    const found = taskIds[taskKeys.indexOf(key)];
    return {
      ref: found?.data ? { kind: "task" as const, id: found.data } : null,
      gone: isGone(found?.error),
    };
  });
  const records = uniqueBy(
    resolved.map((item) => item.ref).filter((ref) => ref !== null),
    refKey,
  );
  const names = useQueries({ queries: records.map(nameQueryOptions) });

  const rows = pages.map((page, index) => {
    const data =
      router.routesById[page.route as keyof typeof router.routesById]?.options.staticData;
    const routeMessage = (allDivisions ? data?.allDivisionsTitle : undefined) ?? data?.title;
    const routeTitle = routeMessage ? i18n._(routeMessage) : "";
    const { ref, gone } = resolved[index]!;
    const query = ref
      ? names[records.findIndex((record) => refKey(record) === refKey(ref))]
      : undefined;
    const recordName = query?.data?.trim() || null;
    const section = sectionLabels[page.route];
    const named = (name: string) => {
      if (page.route === OVERVIEW_ROUTE) return i18n._(msg`${name} overview`);
      return isRecentFormRoute(page.route) ? `${routeTitle} · ${name}` : name;
    };
    return {
      page,
      gone: gone || isGone(query?.error),
      name: {
        route: page.route,
        routeTitle,
        label: recordName ? named(recordName) : section ? i18n._(section) : routeTitle,
        isRecordName: recordName !== null,
      },
    };
  });
  const labels = distinctRecentLabels(rows.map((row) => row.name));
  return rows.map(({ page, gone }, index) => ({ page, gone, label: labels[index]! }));
}

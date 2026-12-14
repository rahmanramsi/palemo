import { keepPreviousData } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import { useGetAuditEvent, useListAuditEvents } from "@/api/generated/endpoints/audit/audit";
import type { AuditEvent } from "@/api/generated/model/auditEvent";
import type { ListAuditEventsParams } from "@/api/generated/model/listAuditEventsParams";
import { hasIssues, validateAuditFilters, type AuditFilterValues } from "@/features/audit/schemas";
import { addDays, dayStartInZone, useOrgTimeZone } from "@/shared/lib/org-date";
import { usePermissions } from "@/shared/lib/permissions";

export const auditRoute = getRouteApi("/_app/audit");

/** The URL filters as form values ("" for unset). */
export function useAuditFilterValues(): AuditFilterValues {
  const search = auditRoute.useSearch();
  return {
    entity_type: search.entity_type ?? "",
    entity_id: search.entity_id ?? "",
    actor_id: search.actor_id ?? "",
    from: search.from ?? "",
    to: search.to ?? "",
  };
}

/**
 * GET /audit for the current URL filters (admin only; others get 403). Calendar days from the URL
 * become RFC 3339 instants in the organization time zone (`to` = start of the next day, exclusive).
 * An invalid combination is not sent (`issues` explains it; the server would answer 422).
 * `allowed` is false when `/me.permissions.view_audit` says no (display only: the page shows the
 * forbidden state without a request; the server still answers 403 on its own).
 */
export function useAuditList() {
  const search = auditRoute.useSearch();
  const tz = useOrgTimeZone();
  const values = useAuditFilterValues();
  const issues = validateAuditFilters(values);
  const valid = !hasIssues(issues);
  const permissions = usePermissions();
  const allowed = permissions ? permissions.view_audit : true;
  const params: ListAuditEventsParams = {
    limit: search.limit,
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...(search.entity_type ? { entity_type: search.entity_type } : {}),
    ...(search.entity_type && search.entity_id ? { entity_id: search.entity_id } : {}),
    ...(search.actor_id ? { actor_id: search.actor_id } : {}),
    ...(search.from ? { from: dayStartInZone(search.from, tz) } : {}),
    ...(search.to ? { to: dayStartInZone(addDays(search.to, 1), tz) } : {}),
  };
  const query = useListAuditEvents(params, {
    query: { enabled: valid && allowed, placeholderData: keepPreviousData },
  });
  return { search, query, issues, valid, allowed };
}

/**
 * One audit event for the `?event=<id>` sheet. Uses the row from the current page when it is there;
 * otherwise GET /audit/{event_id} (a shared deep link, or a page that moved on). 404 = unknown id or
 * another organization.
 */
export function useAuditEvent(
  id: string | undefined,
  pageEvents: readonly AuditEvent[] | undefined,
  listPending: boolean,
  allowed: boolean,
) {
  const fromPage = id ? pageEvents?.find((e) => e.id === id) : undefined;
  const fetchOne = Boolean(id) && allowed && !fromPage && !listPending;
  const single = useGetAuditEvent(id ?? "", {
    query: { enabled: fetchOne, retry: false, staleTime: 60_000 },
  });
  const event = fromPage ?? (fetchOne ? single.data : undefined);
  return {
    event,
    loading: !event && (listPending || (fetchOne && single.isPending)),
    error: fetchOne ? single.error : null,
    retry: () => void single.refetch(),
  };
}

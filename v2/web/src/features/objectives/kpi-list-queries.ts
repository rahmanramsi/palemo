// GET /kpis list hooks of the KPI lists (contract-web.md §A "C"): Division › KPIs ("List" and
// "By period") and My work "KPIs to update". Every key starts with getListKpisQueryKey(params), so
// invalidateAfterCheckin() (prefix `/api/v1/kpis`) refreshes them after any check-in write.
import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";

import { useListKpis } from "@/api/generated/endpoints/kpis/kpis";
import type { ListKpisParams } from "@/api/generated/model/listKpisParams";
import type { RiskStatus } from "@/api/generated/model/riskStatus";

/** Upper bound of "KPIs to update" (one request; a PIC rarely has more, PLAN §4). */
export const KPIS_TO_UPDATE_LIMIT = 50;

export type DivisionKpiFilters = {
  risk?: RiskStatus | undefined;
  needsCheckin?: boolean | undefined;
  /** "By period": every item carries `kpi.periods` (one query for the page, R7). */
  periods?: boolean | undefined;
  cursor?: string | undefined;
  limit: number;
};

export function divisionKpiParams(
  divisionId: string,
  year: number,
  filters: DivisionKpiFilters,
): ListKpisParams {
  return {
    division_id: divisionId,
    year,
    limit: filters.limit,
    ...(filters.risk ? { risk: filters.risk } : {}),
    ...(filters.needsCheckin ? { needs_checkin: true } : {}),
    ...(filters.periods ? { include_periods: true } : {}),
    ...(filters.cursor ? { cursor: filters.cursor } : {}),
  };
}

/** Division › KPIs (both views): one cursor page, the previous page kept while the next loads. */
export function useDivisionKpiList(
  divisionId: string | undefined,
  year: number,
  filters: DivisionKpiFilters,
) {
  return useListKpis(divisionKpiParams(divisionId ?? "", year, filters), {
    query: { placeholderData: keepPreviousData, enabled: Boolean(divisionId) },
  });
}

/**
 * My work "KPIs to update": the caller's KPIs with a check-in due or overdue
 * (`GET /kpis?pic_id=me&needs_checkin=true`). The API's order is kept as-is.
 */
export function useKpisToUpdate(enabled = true) {
  return useListKpis(
    { pic_id: "me", needs_checkin: true, limit: KPIS_TO_UPDATE_LIMIT },
    { query: { enabled } },
  );
}

const monthFormats = new Map<string, Intl.DateTimeFormat>();
function monthFormat(locale: string, withYear: boolean) {
  const key = `${locale}|${withYear}`;
  let f = monthFormats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, {
      month: "short",
      ...(withYear ? { year: "numeric" } : {}),
      timeZone: "UTC",
    });
    monthFormats.set(key, f);
  }
  return f;
}

/**
 * Display text of a canonical period label (`KpiPeriod.label`, contract §E): `2027-01` → "Jan"
 * ("Jan 2027" with the year), `2027-Q1` → "Q1" ("Q1 2027"), `2027` → "2027". `quarter` renders
 * the quarter word (a translated message of the caller). Unknown shapes are shown as they are.
 */
export function formatPeriodLabel(
  locale: string,
  label: string,
  options: {
    withYear?: boolean;
    /** Quarter text, e.g. "Q1" or with `year` "Q1 2027" (a translated message of the caller). */
    quarter: (n: number, year: string | undefined) => string;
  },
): string {
  const month = /^(\d{4})-(\d{2})$/.exec(label);
  if (month) {
    const date = new Date(Date.UTC(Number(month[1]), Number(month[2]) - 1, 1));
    return monthFormat(locale, options.withYear === true).format(date);
  }
  const quarter = /^(\d{4})-Q([1-4])$/.exec(label);
  if (quarter) {
    return options.quarter(Number(quarter[2]), options.withYear ? quarter[1] : undefined);
  }
  return label;
}

/** Canonical label of the period starting on `start` (YYYY-MM-DD) for a KPI frequency. */
export function periodLabelOf(start: string, frequency: "monthly" | "quarterly" | "yearly") {
  const year = start.slice(0, 4);
  const monthNo = Number(start.slice(5, 7));
  if (frequency === "yearly") return year;
  if (frequency === "quarterly") return `${year}-Q${Math.ceil(monthNo / 3)}`;
  return start.slice(0, 7);
}

/** `formatPeriodLabel` bound to the current locale and the translated quarter word. */
export function usePeriodText() {
  const { t, i18n } = useLingui();
  const quarter = (n: number, year: string | undefined) => (year ? t`Q${n} ${year}` : t`Q${n}`);
  return (label: string, withYear = false) =>
    formatPeriodLabel(i18n.locale, label, { withYear, quarter });
}

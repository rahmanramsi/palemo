import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";

import { useActiveDivisionId } from "@/app/active-division";
import { useListKpis } from "@/api/generated/endpoints/kpis/kpis";
import type { ListKpisParams } from "@/api/generated/model/listKpisParams";
import type { RiskStatus } from "@/api/generated/model/riskStatus";

export const KPIS_TO_UPDATE_LIMIT = 50;

export type DivisionKpiFilters = {
  risk?: RiskStatus | undefined;
  needsCheckin?: boolean | undefined;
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
    ...(filters.cursor ? { cursor: filters.cursor } : {}),
  };
}

export function useDivisionKpiList(
  divisionId: string | undefined,
  year: number,
  filters: DivisionKpiFilters,
) {
  return useListKpis(divisionKpiParams(divisionId ?? "", year, filters), {
    query: { placeholderData: keepPreviousData, enabled: Boolean(divisionId) },
  });
}

export function useKpisToUpdate(enabled = true) {
  const divisionId = useActiveDivisionId() ?? "";
  return useListKpis(
    { division_id: divisionId, pic_id: "me", needs_checkin: true, limit: KPIS_TO_UPDATE_LIMIT },
    { query: { enabled: enabled && Boolean(divisionId) } },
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

export function formatPeriodLabel(
  locale: string,
  label: string,
  options: {
    withYear?: boolean;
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

export function periodLabelOf(start: string, frequency: "monthly" | "quarterly" | "yearly") {
  const year = start.slice(0, 4);
  const monthNo = Number(start.slice(5, 7));
  if (frequency === "yearly") return year;
  if (frequency === "quarterly") return `${year}-Q${Math.ceil(monthNo / 3)}`;
  return start.slice(0, 7);
}

export function usePeriodText() {
  const { t, i18n } = useLingui();
  const quarter = (n: number, year: string | undefined) => (year ? t`Q${n} ${year}` : t`Q${n}`);
  return (label: string, withYear = false) =>
    formatPeriodLabel(i18n.locale, label, { withYear, quarter });
}

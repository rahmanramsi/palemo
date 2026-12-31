import type { SearchMiddleware } from "@tanstack/react-router";

import { todayInZone } from "@/shared/lib/org-date";
import { yearParam } from "@/shared/lib/search";

const yearPage =
  /^\/(?:overview|my-kpis|division(?:\/(?:map|members))?|(?:admin\/)?divisions\/[^/]+|scores\/[^/]+)\/?$/;

let chosenYear: number | undefined;

const thisYear = () => Number(todayInZone().slice(0, 4));

export function noteShownYear({ pathname, search }: { pathname: string; search: unknown }): void {
  if (!yearPage.test(pathname)) return;
  chosenYear = yearParam.parse((search as { year?: unknown } | undefined)?.year);
}

export function forgetChosenYear(): void {
  chosenYear = undefined;
}

export function carryChosenYear<
  TSearch extends { year?: number | undefined },
>(): SearchMiddleware<TSearch> {
  return ({ search, next }) => {
    const { year = chosenYear, ...rest } = next(search);
    return (year === undefined || year === thisYear() ? rest : { ...rest, year }) as TSearch;
  };
}

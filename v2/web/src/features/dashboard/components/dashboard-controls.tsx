import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CompassIcon } from "lucide-react";
import type { ReactNode } from "react";

import { isForbiddenError, isNotFoundError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { buttonVariants } from "@/components/ui/button";
import { yearOptions } from "@/features/dashboard/calendar";
import { ErrorState } from "@/shared/async/error-state";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { SelectField } from "@/shared/forms/select-field";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";

export function useThisYear(): number {
  const format = useFormat();
  return Number(todayInZone(format.timeZone).slice(0, 4));
}

export function YearSelect({
  year,
  onChange,
  className,
}: {
  year: number;
  onChange: (year: number | undefined) => void;
  className?: string;
}) {
  const { t } = useLingui();
  const thisYear = useThisYear();
  return (
    <FilterLabels hidden>
      <SelectField
        label={t`Year`}
        numeric
        value={String(year)}
        options={yearOptions(year, thisYear).map((y) => ({ value: String(y), label: String(y) }))}
        onChange={(value) => {
          const next = value ? Number(value) : thisYear;
          onChange(next === thisYear ? undefined : next);
        }}
        {...(className ? { className } : {})}
      />
    </FilterLabels>
  );
}

export function AsOfLine({
  data,
}: {
  data: { as_of: string; year: number; year_elapsed_percent: number } | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  if (!data || data.as_of === todayInZone(format.timeZone))
    return <div className="min-h-6" aria-hidden="true" />;
  const asOf =
    data.as_of.slice(0, 4) === String(data.year)
      ? format.shortDate(data.as_of)
      : format.date(data.as_of);
  return (
    <p className="flex min-h-6 items-center text-sm text-muted-foreground">{t`As of ${asOf}`}</p>
  );
}

export function DashboardError({
  error,
  onRetry,
  header,
  title,
}: {
  error: unknown;
  onRetry: () => void;
  header?: ReactNode;
  title: string;
}) {
  if (isForbiddenError(error)) return <Forbidden embedded requestId={error.requestId} />;
  return (
    <>
      {header}
      {isNotFoundError(error) ? (
        <DivisionNotVisible />
      ) : (
        <ErrorState error={error} onRetry={onRetry} title={title} />
      )}
    </>
  );
}

export function isPageForbidden(error: unknown, hasData: boolean): boolean {
  return !hasData && isForbiddenError(error);
}

function DivisionNotVisible() {
  return (
    <div className="grid justify-items-center gap-3 rounded-xl border border-dashed border-input px-4 py-10 text-center">
      <CompassIcon aria-hidden="true" className="size-6 text-muted-foreground" />
      <p className="font-heading text-base font-semibold">
        <Trans>Division not found</Trans>
      </p>
      <p className="max-w-[55ch] text-sm text-muted-foreground">
        <Trans>This division doesn’t exist, or its overview isn’t available to you.</Trans>
      </p>
      <Link to="/overview" className={buttonVariants({ variant: "outline" })}>
        <Trans>Go to Overview</Trans>
      </Link>
    </div>
  );
}

// Small pieces shared by the dashboard pages: year picker, "as of" line and the access/error state
// of a dashboard query (403 → Forbidden, 404 → not visible, else ErrorState with request ID).
import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CompassIcon } from "lucide-react";
import type { ReactNode } from "react";

import { isForbiddenError, isNotFoundError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { buttonVariants } from "@/components/ui/button";
import { yearOptions } from "@/features/dashboard/calendar";
import { ErrorState } from "@/shared/async/error-state";
import { LabelValue } from "@/shared/display/help-popover";
import { SelectField } from "@/shared/forms/select-field";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";

/** Current calendar year in the organization time zone. */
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
  /** `undefined` = the current year (kept out of the URL). */
  onChange: (year: number | undefined) => void;
  className?: string;
}) {
  const { t } = useLingui();
  const thisYear = useThisYear();
  return (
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
  );
}

/** "As of Dec 11" + "Year elapsed 95%" chips (W-1) from the API's `as_of` / `year_elapsed_percent`. */
export function AsOfLine({
  data,
}: {
  data: { as_of: string; year: number; year_elapsed_percent: number } | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  // Fixed chip height: the placeholder has the same size as the loaded chips (no CLS).
  if (!data) return <div className="min-h-6" aria-hidden="true" />;
  const asOf =
    data.as_of.slice(0, 4) === String(data.year)
      ? format.shortDate(data.as_of)
      : format.date(data.as_of);
  return (
    <div className="flex min-h-6 flex-wrap gap-2">
      <LabelValue label={t`As of`} value={asOf} />
      <LabelValue label={t`Year elapsed`} value={format.percent(data.year_elapsed_percent)} />
    </div>
  );
}

/**
 * Whole-page state for a failed dashboard query without data to show. 403 replaces the page (the
 * Forbidden page brings its own <h1>); otherwise `header` (the page heading) stays above the state.
 */
export function DashboardError({
  error,
  onRetry,
  header,
  title,
}: {
  error: unknown;
  onRetry: () => void;
  header?: ReactNode;
  /** What failed, e.g. "Overview couldn’t be loaded" (W-26, D-14): required, never only the cause. */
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

/** True for an error that replaces the whole page (403). */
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

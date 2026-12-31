import { useLingui } from "@lingui/react/macro";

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

export function usePeriodText() {
  const { t, i18n } = useLingui();
  const quarter = (n: number, year: string | undefined) => (year ? t`Q${n} ${year}` : t`Q${n}`);
  return (label: string, withYear = false) =>
    formatPeriodLabel(i18n.locale, label, { withYear, quarter });
}

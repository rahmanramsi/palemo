import { Plural, Trans } from "@lingui/react/macro";

export function CoverageText({
  measured,
  scored,
  weight,
}: {
  measured: number;
  scored: number;
  weight: string;
}) {
  return (
    <Trans>
      Measured {measured} of <Plural value={scored} one="# KPI" other="# KPIs" /> (weight {weight})
    </Trans>
  );
}

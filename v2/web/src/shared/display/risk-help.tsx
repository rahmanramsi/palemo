// The risk rules behind a "?" popover (W-36), with the same numbers the API uses (progress.Rule,
// PLAN Q3, tolerance 10 points):
// - objectives and KPIs: achievement vs. the year elapsed;
// - projects (active only): tasks done vs. the time elapsed between start and finish date.
import { Trans, useLingui } from "@lingui/react/macro";

import { HelpPopover } from "@/shared/display/help-popover";

export type RiskRuleKind = "objective" | "project";

export function RiskHelp({
  kind = "objective",
  className,
}: {
  kind?: RiskRuleKind;
  className?: string;
}) {
  const { t } = useLingui();
  return (
    <HelpPopover
      label={kind === "project" ? t`Project risk` : t`Risk`}
      {...(className ? { className } : {})}
    >
      {kind === "project" ? (
        <ul className="grid gap-1">
          <li>
            <Trans>At risk: tasks done more than 10 points behind the time elapsed</Trans>
          </li>
          <li>
            <Trans>Late: past the finish date with open tasks</Trans>
          </li>
          <li>
            <Trans>Active projects only</Trans>
          </li>
        </ul>
      ) : (
        <ul className="grid gap-1">
          <li>
            <Trans>At risk: achievement more than 10 points behind the year elapsed</Trans>
          </li>
          <li>
            <Trans>Late: the year has ended below 100%</Trans>
          </li>
          <li>
            <Trans>Not measured yet: no actual entered</Trans>
          </li>
        </ul>
      )}
    </HelpPopover>
  );
}

/** Column header "Risk" + the risk rule popover. */
export function RiskHeader({ kind = "objective" }: { kind?: RiskRuleKind }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Trans>Risk</Trans>
      <RiskHelp kind={kind} />
    </span>
  );
}

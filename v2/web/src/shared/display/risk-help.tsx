import { Trans, useLingui } from "@lingui/react/macro";

import { HelpPopover } from "@/shared/display/help-popover";

export type RiskRuleKind = "objective" | "project";

export function RiskRules({
  kind = "objective",
  activeOnly = false,
}: {
  kind?: RiskRuleKind;
  activeOnly?: boolean;
}) {
  return kind === "project" ? (
    <>
      <li>
        <Trans>At risk: tasks done more than 10 points behind the time elapsed</Trans>
      </li>
      <li>
        <Trans>Late: past the finish date with open tasks</Trans>
      </li>
      {activeOnly ? (
        <li>
          <Trans>Active projects only</Trans>
        </li>
      ) : null}
    </>
  ) : (
    <>
      <li>
        <Trans>At risk: achievement more than 10 points behind the time elapsed</Trans>
      </li>
      <li>
        <Trans>Late: the year has ended below 100%</Trans>
      </li>
      <li>
        <Trans>Not measured yet: no actual entered</Trans>
      </li>
    </>
  );
}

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
      <ul className="grid gap-1">
        <RiskRules kind={kind} activeOnly />
      </ul>
    </HelpPopover>
  );
}

export function RiskHeader({
  kind = "objective",
  help = false,
}: {
  kind?: RiskRuleKind;
  help?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      <Trans>Risk</Trans>
      {help ? <RiskHelp kind={kind} /> : null}
    </span>
  );
}

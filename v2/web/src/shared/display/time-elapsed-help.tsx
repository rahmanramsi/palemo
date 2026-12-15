import { useLingui } from "@lingui/react/macro";

import { HelpPopover } from "@/shared/display/help-popover";

export function TimeElapsedRule({ year }: { year: number }) {
  const { t } = useLingui();
  return <li>{t`Days of ${year} passed ÷ days in ${year}`}</li>;
}

export function TimeElapsedHelp({ year, className }: { year: number; className?: string }) {
  const { t } = useLingui();
  return (
    <HelpPopover label={t`Time elapsed`} {...(className ? { className } : {})}>
      <ul className="grid gap-1">
        <TimeElapsedRule year={year} />
        <li>{t`At risk: achievement more than 10 points below this`}</li>
      </ul>
    </HelpPopover>
  );
}

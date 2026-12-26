import { useLingui } from "@lingui/react/macro";

import { HelpPopover } from "@/shared/display/help-popover";

export function ProjectLateHelp({ className }: { className?: string }) {
  const { t } = useLingui();
  return (
    <HelpPopover label={t`Late`} {...(className ? { className } : {})}>
      {t`Past the finish date with open tasks`}
    </HelpPopover>
  );
}

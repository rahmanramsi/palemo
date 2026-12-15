import { useLingui } from "@lingui/react/macro";

import { HelpPopover } from "@/shared/display/help-popover";

export const KPI_ACHIEVEMENT_CAP = 120;

export function CappedAchievementHelp({ className }: { className?: string }) {
  const { t } = useLingui();
  return (
    <HelpPopover label={t`Achievement`} {...(className ? { className } : {})}>
      {t`Each KPI counts at most ${KPI_ACHIEVEMENT_CAP}%.`}
    </HelpPopover>
  );
}

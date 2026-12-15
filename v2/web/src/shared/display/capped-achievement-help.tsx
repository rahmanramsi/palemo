import { useLingui } from "@lingui/react/macro";

import { HelpPopover } from "@/shared/display/help-popover";

export const KPI_ACHIEVEMENT_CAP = 120;

export function CappedAchievementRule() {
  const { t } = useLingui();
  return <>{t`Each KPI counts at most ${KPI_ACHIEVEMENT_CAP}%.`}</>;
}

export function CappedAchievementHelp({ className }: { className?: string }) {
  const { t } = useLingui();
  return (
    <HelpPopover label={t`Achievement`} {...(className ? { className } : {})}>
      <CappedAchievementRule />
    </HelpPopover>
  );
}

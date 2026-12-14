// Owner: B "KPI core" (contract-web.md §B). The "?" next to an AGGREGATE achievement (objective,
// mission group, dashboard objective/KPI achievement): each KPI counts at most 120% (owner
// decision 2026-12-13, item 2). Never next to a single KPI's achievement (raw value, uncapped).
// Values themselves come from the API as-is; never recompute or clamp on the client.
import { useLingui } from "@lingui/react/macro";

import { HelpPopover } from "@/shared/display/help-popover";

/** Max contribution of one KPI to aggregates; mirrors the API rule (display text only). */
export const KPI_ACHIEVEMENT_CAP = 120;

export function CappedAchievementHelp({ className }: { className?: string }) {
  const { t } = useLingui();
  return (
    <HelpPopover label={t`Achievement`} {...(className ? { className } : {})}>
      {t`Each KPI counts at most ${KPI_ACHIEVEMENT_CAP}%.`}
    </HelpPopover>
  );
}

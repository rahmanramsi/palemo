import { useLingui } from "@lingui/react/macro";
import { ClockIcon } from "lucide-react";

import { StatusBadge } from "@/shared/display/status-badge";

export function ProjectResult({ onTime }: { onTime: boolean }) {
  const { t } = useLingui();
  return onTime ? (
    <span>{t`On time`}</span>
  ) : (
    <StatusBadge tone="late" icon={ClockIcon}>
      {t`Late`}
    </StatusBadge>
  );
}

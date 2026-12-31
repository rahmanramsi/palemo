import { useLingui } from "@lingui/react/macro";
import { CheckIcon } from "lucide-react";
import type { CSSProperties } from "react";

import type { FinishAction } from "@/features/tasks/calendar/use-bar-changes";

export function BarCheck({
  title,
  action,
  busy,
  tabIndex,
  style,
  onFinish,
}: {
  title: string;
  action: FinishAction;
  busy: boolean;
  tabIndex: number;
  style?: CSSProperties;
  onFinish: () => void;
}) {
  const { t } = useLingui();
  const label = action === "submit" ? t`Submit for review` : t`Mark done`;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={false}
      aria-disabled={busy || undefined}
      className="cal-check"
      style={style}
      aria-label={`${label}: ${title}`}
      title={label}
      tabIndex={tabIndex}
      onClick={() => {
        if (!busy) onFinish();
      }}
    >
      <span>
        <CheckIcon aria-hidden="true" />
      </span>
    </button>
  );
}

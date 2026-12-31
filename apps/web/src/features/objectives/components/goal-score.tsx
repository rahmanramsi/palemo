import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import { ProgressBar } from "@/shared/display/progress-bar";
import { useFormat } from "@/shared/lib/format";

export function GoalScore({ value, children }: { value: number | null; children?: ReactNode }) {
  const { t } = useLingui();
  const format = useFormat();
  return (
    <div className="grid gap-1 text-sm">
      <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1">
        <span
          aria-hidden="true"
          className="text-[1.625rem]/9 font-semibold tracking-[-0.015em] [overflow-wrap:anywhere] tabular-nums"
        >
          {value === null ? "–" : format.percent(value)}
        </span>
        <ProgressBar
          value={value}
          label={t`Achievement`}
          showValue={false}
          className="w-55 max-w-full"
        />
      </div>
      {children ? (
        <div className="flex min-h-6 flex-wrap items-center gap-x-4 text-muted-foreground tabular-nums">
          {children}
        </div>
      ) : null}
    </div>
  );
}

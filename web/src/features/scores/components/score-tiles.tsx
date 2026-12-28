import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { PersonalScore } from "@/api/generated/model/personalScore";
import { usePointsText } from "@/features/dashboard/components/score-bar";
import { NotMeasured, StatTile } from "@/features/dashboard/components/stat-tile";
import { useFormat } from "@/shared/lib/format";

export function ScoreTiles({
  score,
  busy = false,
  action,
}: {
  score: PersonalScore | undefined;
  busy?: boolean;
  action?: ReactNode;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const pointsText = usePointsText();
  const percent = (value: number | null) =>
    value === null ? <NotMeasured /> : format.percentExact(value);
  const setOn = score?.set_at ? format.timestampDate(score.set_at) : null;
  return (
    <div aria-busy={busy || undefined} className="grid gap-2">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <StatTile
          compactOnPhone
          label={t`KPI`}
          value={score ? percent(score.kpi_average) : undefined}
          busy={busy}
          className="sm:min-h-0"
        />
        <StatTile
          compactOnPhone
          label={t`Projects`}
          value={score ? pointsText(score.project_points) : undefined}
          busy={busy}
          className="sm:min-h-0"
        />
        <StatTile
          compactOnPhone
          label={t`Final score`}
          value={score ? percent(score.score) : undefined}
          busy={busy}
          className="sm:min-h-0"
        />
      </div>
      <div className="flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {score ? (
          <span>{setOn ? t`Set ${setOn}` : t({ message: "Not set", context: "final score" })}</span>
        ) : null}
        {score ? action : null}
      </div>
    </div>
  );
}

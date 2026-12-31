import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { PersonalScore } from "@/api/generated/model/personalScore";
import { Figure, figureListClass, LeadFigure } from "@/features/dashboard/components/figure";
import { NotMeasured } from "@/features/dashboard/components/not-measured";
import { usePointsText } from "@/features/dashboard/components/score-bar";
import { ClampedText } from "@/shared/display/clamped-text";
import { SkeletonText } from "@/shared/async/skeletons";
import { cardClass } from "@/shared/components/card";
import { PersonTime } from "@/shared/display/person-time";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function ScoreSummary({
  score,
  likelySet,
  busy,
  footer,
}: {
  score: PersonalScore | undefined;
  likelySet: boolean;
  busy: boolean;
  footer: ReactNode;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const pointsText = usePointsText();
  const percent = (value: number | null) =>
    value === null ? <NotMeasured /> : format.percentExact(value);
  const adjusted = score !== undefined && score.adjustment_reason !== null;
  return (
    <div
      aria-busy={busy || undefined}
      className={cn(cardClass, "min-w-0 p-4 transition-opacity", busy && "opacity-60")}
    >
      <LeadFigure
        label={t`Final score`}
        value={score ? percent(score.score) : undefined}
        note={score && !score.set_at ? t({ message: "Not set", context: "final score" }) : null}
      />
      <dl className={cn("mt-3", figureListClass)}>
        <Figure label={t`KPI achievement`}>{score ? percent(score.kpi_average) : undefined}</Figure>
        <Figure label={t`Project points`}>
          {score ? pointsText(score.project_points) : undefined}
        </Figure>
        {adjusted ? (
          <Figure label={t`Calculated score`}>{percent(score.calculated_score)}</Figure>
        ) : null}
      </dl>
      {!score && likelySet ? (
        <div className="mt-2 grid gap-0.5 border-t pt-3 text-sm" aria-hidden="true">
          <SkeletonText width="5rem" />
          <SkeletonText width="12rem" />
        </div>
      ) : null}
      {score?.set_at ? (
        <dl className="mt-2 grid gap-3 border-t pt-3 text-sm">
          <Fact label={t({ message: "Set", context: "final score" })}>
            <PersonTime name={score.set_by?.name} at={score.set_at} />
            {score.self_set ? (
              <span className="block text-muted-foreground">{t`Own score`}</span>
            ) : null}
          </Fact>
          {score.adjustment_reason !== null ? (
            <Fact label={t`Reason for the adjustment`}>
              <ClampedText lines={4}>{score.adjustment_reason}</ClampedText>
            </Fact>
          ) : null}
        </dl>
      ) : null}
      {footer}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

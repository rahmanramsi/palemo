import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { useSession } from "@/app/session";
import { usePointsText } from "@/features/dashboard/components/score-bar";
import { usePersonalScore } from "@/features/scores/queries";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonText } from "@/shared/async/skeletons";
import { cardClass } from "@/shared/components/card";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

function Fact({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      {label}
      <span className={cn("flex min-h-5 items-center text-foreground", className)}>{children}</span>
    </span>
  );
}

export function ScoreSummary({ year }: { year: number }) {
  const { t } = useLingui();
  const format = useFormat();
  const pointsText = usePointsText();
  const userId = useSession().me?.user.id;
  const query = usePersonalScore(userId, year);
  const score = query.data;
  if (!userId) return null;
  if (query.error && !score)
    return (
      <ErrorState
        error={query.error}
        title={t`The final score couldn’t be loaded`}
        onRetry={() => void query.refetch()}
        className="mb-1 max-md:mx-4"
      />
    );
  const percent = (value: number | null) => (value === null ? "–" : format.percentExact(value));
  const setOn = score?.set_at ? format.timestampDate(score.set_at) : null;
  return (
    <section
      aria-labelledby="my-score-heading"
      aria-busy={!score || query.isPlaceholderData || undefined}
      className={cn(
        cardClass,
        "mb-1 flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2.5 text-sm text-muted-foreground tabular-nums max-md:mx-4 max-[26rem]:gap-x-5",
      )}
    >
      <div className="flex min-h-7 items-center gap-2.5">
        <h2 id="my-score-heading" className="font-sans text-sm font-normal">
          {t`Final score`}
        </h2>
        <strong className="flex min-h-7 min-w-[3.75rem] items-center text-lg/7 font-semibold text-foreground">
          {score ? percent(score.score) : <SkeletonText width="3.75rem" className="h-5" />}
        </strong>
      </div>
      <Fact label={t`KPI`} className="min-w-[2.875rem]">
        {score ? percent(score.kpi_average) : <SkeletonText width="2.875rem" className="h-4" />}
      </Fact>
      <Fact label={t`Projects`} className="min-w-5">
        {score ? (
          pointsText(score.project_points)
        ) : (
          <SkeletonText width="1.25rem" className="h-4" />
        )}
      </Fact>
      <span className="flex min-h-7 flex-1 items-center justify-between gap-4 max-md:min-h-9 max-md:basis-full">
        {score ? (
          <span>{setOn ? t`Set ${setOn}` : t({ message: "Not set", context: "final score" })}</span>
        ) : (
          <SkeletonText width="6rem" className="h-4" />
        )}
        <Link
          to="/scores/$userId"
          params={{ userId }}
          search={{ year, from: "my-kpis" }}
          className="relative font-medium whitespace-nowrap text-foreground underline decoration-muted-foreground/60 underline-offset-4 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3 pointer-fine:hover:decoration-foreground"
        >
          {t`Score details`}
        </Link>
      </span>
    </section>
  );
}

import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import { useSession } from "@/app/session";
import { usePointsText } from "@/features/dashboard/components/score-bar";
import { usePersonalScore } from "@/features/scores/queries";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonText } from "@/shared/async/skeletons";
import { useFormat } from "@/shared/lib/format";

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
        className="mb-2 max-md:mx-4 max-md:mt-3"
      />
    );
  const percent = (value: number | null) => (value === null ? "–" : format.percentExact(value));
  const setOn = score?.set_at ? format.timestampDate(score.set_at) : null;
  return (
    <section
      aria-labelledby="my-score-heading"
      aria-busy={!score || query.isPlaceholderData || undefined}
      className="mb-2 grid grid-cols-1 gap-1 rounded-lg border bg-card px-3 py-2.5 text-sm text-muted-foreground tabular-nums max-md:mx-4 max-md:mt-3"
    >
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h2 id="my-score-heading" className="font-sans text-sm font-normal">
          {t`Final score`}
        </h2>
        {score ? (
          <strong className="text-lg/7 font-semibold text-foreground">
            {percent(score.score)}
          </strong>
        ) : (
          <SkeletonText width="4rem" className="h-6" />
        )}
      </div>
      {score ? (
        <p className="flex min-h-5 flex-wrap gap-x-3">
          <span>
            {t`KPI`} {percent(score.kpi_average)}
          </span>
          <span>
            {t`Projects`} {pointsText(score.project_points)}
          </span>
        </p>
      ) : (
        <SkeletonText width="9rem" className="h-5" />
      )}
      <div className="flex min-h-5 flex-wrap items-center justify-between gap-x-3">
        {score ? (
          <>
            <span>
              {setOn ? t`Set ${setOn}` : t({ message: "Not set", context: "final score" })}
            </span>
            <Link
              to="/scores/$userId"
              params={{ userId }}
              search={{ year, from: "my-kpis" }}
              className="relative font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3 pointer-fine:hover:decoration-foreground"
            >
              {t`Score details`}
            </Link>
          </>
        ) : (
          <SkeletonText width="6rem" className="h-5" />
        )}
      </div>
    </section>
  );
}

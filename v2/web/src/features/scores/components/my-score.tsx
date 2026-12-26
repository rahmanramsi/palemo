import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import { useSession } from "@/app/session";
import { ScoreTiles } from "@/features/scores/components/score-tiles";
import { usePersonalScore } from "@/features/scores/queries";
import { ErrorState } from "@/shared/async/error-state";

export function MyScore({ year }: { year: number }) {
  const { t } = useLingui();
  const userId = useSession().me?.user.id;
  const query = usePersonalScore(userId, year);
  if (!userId) return null;
  return (
    <section aria-labelledby="my-score-heading" className="min-w-0">
      <h2 id="my-score-heading" className="sr-only">
        {t`Final score`}
      </h2>
      {query.error && !query.data ? (
        <ErrorState
          error={query.error}
          title={t`The final score couldn’t be loaded`}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <ScoreTiles
          score={query.data}
          busy={query.isPlaceholderData}
          action={
            <Link
              to="/scores/$userId"
              params={{ userId }}
              search={{ year, from: "my-kpis" }}
              className="font-medium text-foreground underline underline-offset-4"
            >
              {t`Score details`}
            </Link>
          }
        />
      )}
    </section>
  );
}

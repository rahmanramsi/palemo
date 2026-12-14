import { useLingui } from "@lingui/react/macro";

import type { UserSummary } from "@/api/generated/model/userSummary";

/** Members and reviewers as name chips (objective page summary, read-only sheet). */
export function ReadOnlyPeople({
  members,
  reviewers,
}: {
  members: readonly UserSummary[];
  reviewers: readonly UserSummary[];
}) {
  const { t } = useLingui();
  const list = (people: readonly UserSummary[], empty: string) =>
    people.length === 0 ? (
      <p className="text-sm text-muted-foreground">{empty}</p>
    ) : (
      <ul className="flex flex-wrap gap-1.5">
        {people.map((p) => (
          <li
            key={p.id}
            className="rounded-full bg-muted px-2.5 py-0.5 text-sm [overflow-wrap:anywhere]"
          >
            {p.name}
          </li>
        ))}
      </ul>
    );
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="grid content-start gap-2">
        <h3 className="text-sm font-medium text-muted-foreground">{t`Members`}</h3>
        {list(members, t`No members yet`)}
      </div>
      <div className="grid content-start gap-2">
        <h3 className="text-sm font-medium text-muted-foreground">{t`Reviewers`}</h3>
        {list(reviewers, t`Division supervisors (default)`)}
      </div>
    </div>
  );
}

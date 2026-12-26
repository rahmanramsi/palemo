import { useLingui } from "@lingui/react/macro";
import { UsersIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DetailSection } from "@/shared/detail/detail-section";
import { initialsOf } from "@/shared/lib/initials";

type Person = { id: string; name: string };

function PersonList({ people }: { people: readonly Person[] }) {
  return (
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
      {people.map((person) => (
        <li key={person.id} className="flex min-w-0 items-center gap-2 text-sm">
          <span
            aria-hidden="true"
            className="grid size-6 shrink-0 place-items-center rounded-full bg-accent font-heading text-[0.625rem] font-bold text-accent-foreground"
          >
            {initialsOf(person.name)}
          </span>
          <span className="min-w-0 truncate" title={person.name}>
            {person.name}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function PeopleSection({
  id,
  members,
  reviewers,
  onManage,
  card = false,
}: {
  id: string;
  members: readonly Person[];
  reviewers: readonly Person[];
  onManage?: (() => void) | undefined;
  card?: boolean;
}) {
  const { t } = useLingui();
  const hasPeople = members.length > 0 || reviewers.length > 0;
  if (!hasPeople && !onManage) return null;
  return (
    <DetailSection
      id={id}
      title={t`Members and reviewers`}
      card={card}
      small={!card}
      action={
        onManage ? (
          <Button
            variant="outline"
            size="sm"
            className="pointer-coarse:h-11"
            aria-label={t`Manage members and reviewers`}
            onClick={onManage}
          >
            <UsersIcon aria-hidden="true" data-icon="inline-start" />
            {t`Manage`}
          </Button>
        ) : null
      }
    >
      {hasPeople ? (
        <div className="grid gap-4">
          {members.length > 0 ? (
            <div className="grid gap-2">
              <h3 className="text-xs font-medium text-muted-foreground">{t`Members`}</h3>
              <PersonList people={members} />
            </div>
          ) : null}
          {reviewers.length > 0 ? (
            <div className="grid gap-2">
              <h3 className="text-xs font-medium text-muted-foreground">{t`Reviewers`}</h3>
              <PersonList people={reviewers} />
            </div>
          ) : null}
        </div>
      ) : null}
    </DetailSection>
  );
}

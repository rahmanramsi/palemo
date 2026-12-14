// Aside card: members and reviewers of a project; "Manage" opens the people sheet.
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import { DetailSection } from "@/shared/detail/detail-page";

function PeopleList({ names, empty }: { names: string[]; empty: string }) {
  if (names.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {names.map((name, i) => (
        <li
          // Names can repeat (two people with the same name); the index keeps keys unique.
          key={`${name}-${i}`}
          className="max-w-full truncate rounded-full bg-muted px-2.5 py-0.5 text-sm"
          title={name}
        >
          {name}
        </li>
      ))}
    </ul>
  );
}

export function ProjectPeopleSection({
  project,
  manageButton,
}: {
  project: ProjectDetail;
  manageButton: ReactNode;
}) {
  const { t } = useLingui();
  const members = project.people.filter((p) => p.role === "member").map((p) => p.user.name);
  const reviewers = project.people.filter((p) => p.role === "reviewer").map((p) => p.user.name);
  return (
    <DetailSection
      id="project-people-heading"
      title={t`Members and reviewers`}
      card
      action={manageButton}
    >
      <div className="grid gap-1.5">
        <h3 className="text-sm font-medium">{t`Members`}</h3>
        <PeopleList names={members} empty={t`No members yet`} />
      </div>
      <div className="grid gap-1.5">
        <h3 className="text-sm font-medium">{t`Reviewers`}</h3>
        <PeopleList names={reviewers} empty={t`Division supervisors (default)`} />
      </div>
    </DetailSection>
  );
}

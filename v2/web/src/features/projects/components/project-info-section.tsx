import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import { DetailSection } from "@/shared/detail/detail-page";
import { NameList } from "@/shared/display/name-list";

function PeopleRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Names({ names, empty }: { names: string[]; empty: string }) {
  if (names.length === 0) return <span className="text-muted-foreground">{empty}</span>;
  return <NameList names={names} />;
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
      <dl className="grid gap-3 text-sm">
        <PeopleRow label={t`Members`}>
          <Names names={members} empty={t`No members yet`} />
        </PeopleRow>
        <PeopleRow label={t`Reviewers`}>
          <Names names={reviewers} empty={t`Division supervisors (default)`} />
        </PeopleRow>
      </dl>
    </DetailSection>
  );
}

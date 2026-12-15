import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import { DetailSection } from "@/shared/detail/detail-page";
import { useFormat } from "@/shared/lib/format";

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Names({ names, empty }: { names: string[]; empty: string }) {
  if (names.length === 0) return <span className="text-muted-foreground">{empty}</span>;
  return <>{names.join(", ")}</>;
}

export function ProjectInfoSection({
  project,
  manageButton,
}: {
  project: ProjectDetail;
  manageButton: ReactNode;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const members = project.people.filter((p) => p.role === "member").map((p) => p.user.name);
  const reviewers = project.people.filter((p) => p.role === "reviewer").map((p) => p.user.name);
  return (
    <DetailSection id="project-info-heading" title={t`Info`} card action={manageButton}>
      <dl className="grid gap-3 text-sm">
        <InfoRow label={t`Members`}>
          <Names names={members} empty={t`No members yet`} />
        </InfoRow>
        <InfoRow label={t`Reviewers`}>
          <Names names={reviewers} empty={t`Division supervisors (default)`} />
        </InfoRow>
        {project.project_type ? (
          <InfoRow label={t`Project type`}>{project.project_type}</InfoRow>
        ) : null}
        {project.created_by_user ? (
          <InfoRow label={t`Created by`}>{project.created_by_user.name}</InfoRow>
        ) : null}
        <InfoRow label={t`Created`}>
          <span className="font-numeric tabular-nums">{format.dateTime(project.created_at)}</span>
        </InfoRow>
      </dl>
    </DetailSection>
  );
}

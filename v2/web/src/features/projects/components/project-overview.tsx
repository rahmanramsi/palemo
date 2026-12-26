import { useLingui } from "@lingui/react/macro";
import { XCircleIcon } from "lucide-react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { DetailSection } from "@/shared/detail/detail-section";
import { useFormat } from "@/shared/lib/format";
import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";

export function ProjectDescription({ project }: { project: ProjectDetail }) {
  const { t } = useLingui();
  if (!project.description) return null;
  return (
    <DetailSection id="project-description-heading" title={t`Description`}>
      <p className="max-w-[65ch] text-sm [overflow-wrap:anywhere] whitespace-pre-line">
        {project.description}
      </p>
    </DetailSection>
  );
}

function useStatusDay(project: ProjectDetail) {
  const format = useFormat();
  const timeZone = useOrgTimeZone();
  const at =
    project.status === "completed"
      ? (project.status_changed_at ?? project.completed_at)
      : project.status_changed_at;
  return at ? format.date(todayInZone(timeZone, new Date(at))) : null;
}

export function ProjectCompletedOn({ project }: { project: ProjectDetail }) {
  const when = useStatusDay(project);
  const by = project.status_changed_by?.name;
  return (
    <span className="grid gap-0.5">
      <span className="font-numeric tabular-nums">{when ?? "–"}</span>
      {by ? <span className="text-xs text-muted-foreground">{by}</span> : null}
    </span>
  );
}

export function ProjectBanner({ project }: { project: ProjectDetail }) {
  const { t } = useLingui();
  const when = useStatusDay(project);
  if (project.status !== "cancelled") return null;
  const by = project.status_changed_by?.name;
  const reason = project.status_reason;
  return (
    <DetailBanner icon={XCircleIcon}>
      {when && by ? t`Cancelled ${when} by ${by}` : when ? t`Cancelled ${when}` : t`Cancelled`}
      {reason ? <span className="whitespace-pre-line"> · {reason}</span> : null}
    </DetailBanner>
  );
}

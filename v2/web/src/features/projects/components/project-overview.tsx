// Project description (main column), the state banner and the "Details" aside card (type, created).
// Dates, progress, task count and risk are the DetailPage key facts (project-detail-page.tsx).
import { useLingui } from "@lingui/react/macro";
import { CircleCheckIcon, XCircleIcon } from "lucide-react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { DetailSection } from "@/shared/detail/detail-page";
import { useFormat } from "@/shared/lib/format";
import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";

export function ProjectDescription({ project }: { project: ProjectDetail }) {
  const { t } = useLingui();
  if (!project.description) return null;
  return (
    <DetailSection id="project-description-heading" title={t`Description`}>
      {/* Plain text (rendered as text, never as HTML); line breaks are kept. */}
      <p className="max-w-[65ch] text-sm [overflow-wrap:anywhere] whitespace-pre-line">
        {project.description}
      </p>
    </DetailSection>
  );
}

export function ProjectDetailsCard({ project }: { project: ProjectDetail }) {
  const { t } = useLingui();
  const format = useFormat();
  // Division is in the header next to the status: each fact once (D-2).
  return (
    <DetailSection id="project-details-heading" title={t`Details`} card>
      <dl className="grid gap-3 text-sm">
        {project.project_type ? (
          <div className="grid min-w-0 gap-0.5">
            <dt className="text-xs font-medium text-muted-foreground">{t`Project type`}</dt>
            <dd className="[overflow-wrap:anywhere]">{project.project_type}</dd>
          </div>
        ) : null}
        <div className="grid gap-0.5">
          <dt className="text-xs font-medium text-muted-foreground">{t`Created`}</dt>
          <dd className="font-numeric tabular-nums">{format.dateTime(project.created_at)}</dd>
        </div>
      </dl>
    </DetailSection>
  );
}

/**
 * Completed / cancelled: one banner (D-27) with when and by whom (`status_changed_*`) and, for a
 * cancelled project, the reason (`status_reason`, plain text). Projects closed before the API
 * recorded these show the parts that are known.
 */
export function ProjectBanner({ project }: { project: ProjectDetail }) {
  const { t } = useLingui();
  const format = useFormat();
  const timeZone = useOrgTimeZone();
  // A timestamp → its calendar day in the organization time zone.
  const day = (at: string) => format.date(todayInZone(timeZone, new Date(at)));
  const changedAt = project.status_changed_at;
  const by = project.status_changed_by?.name;
  if (project.status === "completed") {
    const at = changedAt ?? project.completed_at;
    const when = at ? day(at) : null;
    return (
      <DetailBanner icon={CircleCheckIcon}>
        {when && by ? t`Completed ${when} by ${by}` : when ? t`Completed ${when}` : t`Completed`}
      </DetailBanner>
    );
  }
  if (project.status === "cancelled") {
    const when = changedAt ? day(changedAt) : null;
    const reason = project.status_reason;
    return (
      <DetailBanner icon={XCircleIcon}>
        {when && by ? t`Cancelled ${when} by ${by}` : when ? t`Cancelled ${when}` : t`Cancelled`}
        {/* User text: rendered as text, line breaks kept. */}
        {reason ? <span className="whitespace-pre-line"> · {reason}</span> : null}
      </DetailBanner>
    );
  }
  return null;
}

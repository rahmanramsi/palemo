// Route `/projects/templates/$templateId`: one project template (J-M2) on the detail frame (D-29):
// its details and task plan (day offsets), with "Use for a new project" (create_projects) as the
// primary action and Edit/Delete (manage_templates) in "More" (display only, the API decides).
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { PencilIcon, Trash2Icon } from "lucide-react";
import { Suspense, useState } from "react";

import { RelativeTime } from "@/shared/display/relative-time";
import { lazyWithRetry } from "@/shared/lib/lazy";
import type { ProjectTemplateDetail } from "@/api/generated/model/projectTemplateDetail";
import { buttonVariants } from "@/components/ui/button";
import { useProjectAccess } from "@/features/projects/access";
import { useTemplateUnavailable } from "@/features/projects/components/template-unavailable";
import { TemplatePreview } from "@/features/projects/components/template-preview";
import { PROJECT_TASKS_PREVIEW, useTemplate } from "@/features/projects/queries";
import { TemplateEndDay } from "@/features/projects/components/template-end-day";
import { ViewAllLabel, viewAllLinkClass } from "@/shared/detail/view-all-link";
import type { DetailAction } from "@/shared/detail/detail-actions";
import { isRecordId } from "@/shared/detail/detail-nav";
import { DetailPage } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { usePermissions } from "@/shared/lib/permissions";
import { recallListSearch } from "@/shared/lib/list-memory";

const DeleteTemplateDialog = lazyWithRetry(
  () => import("@/features/projects/components/delete-template-dialog"),
);

const routeApi = getRouteApi("/_app/projects/templates/$templateId/");

/** Tasks shown before "View all tasks (n)", the same as on the project detail. */
const TEMPLATE_TASKS_PREVIEW = PROJECT_TASKS_PREVIEW;

function TemplateView({ template }: { template: ProjectTemplateDetail }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const access = useProjectAccess();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const canManage = access.canManageTemplates;
  const templateId = template.id;
  const allTasks = routeApi.useSearch().tasks === "all";

  const newProjectLink = (
    <Link
      to="/projects/new"
      search={{ template: templateId }}
      className={buttonVariants({ className: "pointer-coarse:h-11" })}
    >
      {t`Use for a new project`}
    </Link>
  );
  const editLink = (
    <Link
      to="/projects/templates/$templateId/edit"
      params={{ templateId }}
      className={buttonVariants({ className: "pointer-coarse:h-11" })}
    >
      {t`Edit template`}
    </Link>
  );
  const editAction: DetailAction = {
    id: "edit",
    label: t`Edit template`,
    icon: PencilIcon,
    onSelect: () =>
      void navigate({ to: "/projects/templates/$templateId/edit", params: { templateId } }),
  };
  const deleteAction: DetailAction = {
    id: "delete",
    label: t`Delete template`,
    icon: Trash2Icon,
    destructive: true,
    onSelect: () => setDeleteOpen(true),
  };
  const primaryAction = access.canCreate ? newProjectLink : canManage ? editLink : null;
  const overflowActions = canManage
    ? access.canCreate
      ? [editAction, deleteAction]
      : [deleteAction]
    : [];

  return (
    <DetailPage
      title={template.name}
      module={t`Project templates`}
      crumbs={[
        { label: t`Projects`, link: { to: "/projects" } },
        {
          label: t`Project templates`,
          link: {
            to: "/projects/templates",
            search: recallListSearch("/projects/templates", {}),
          },
        },
      ]}
      primaryAction={primaryAction}
      overflowActions={overflowActions}
      facts={[
        {
          label: t`Project type`,
          value: template.project_type ?? <span className="text-muted-foreground">{t`None`}</span>,
        },
        {
          label: t`Duration`,
          value: <TemplateEndDay days={template.duration_days} taskCount={template.task_count} />,
        },
        { label: t`Updated`, value: <RelativeTime timestamp={template.updated_at} /> },
      ]}
      main={
        <TemplatePreview
          templateId={templateId}
          startDate=""
          startDateSource="elsewhere"
          // First 10 tasks, the rest behind "View all tasks (n)" (D-12, like the project detail).
          limit={allTasks ? undefined : TEMPLATE_TASKS_PREVIEW}
          viewAll={(total) => (
            <Link
              from="/projects/templates/$templateId/"
              to="."
              search={{ tasks: "all" as const }}
              resetScroll={false}
              className={viewAllLinkClass}
            >
              <ViewAllLabel>{t`View all tasks (${total})`}</ViewAllLabel>
            </Link>
          )}
        />
      }
    >
      {deleteOpen ? (
        <Suspense fallback={null}>
          <DeleteTemplateDialog
            template={{ id: template.id, name: template.name, version: template.version }}
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            onDeleted={() => void navigate({ to: "/projects/templates" })}
          />
        </Suspense>
      ) : null}
    </DetailPage>
  );
}

export function TemplateDetailPage() {
  const { t } = useLingui();
  const { templateId } = routeApi.useParams();
  const validId = isRecordId(templateId);
  const query = useTemplate(validId ? templateId : undefined);
  // Header actions to reserve while loading (D-25, F-r6-007): a /me hint, display only.
  const perms = usePermissions();
  const unavailable = useTemplateUnavailable();
  if (query.data) return <TemplateView template={query.data} />;
  return (
    <DetailFallback
      actions={perms?.manage_templates === true || perms?.create_projects === true ? "row" : false}
      query={query}
      validId={validId}
      objectName={t`Project template`}
      errorTitle={t`Template couldn’t be loaded`}
      unavailable={unavailable}
      aside={false}
      facts={3}
    />
  );
}

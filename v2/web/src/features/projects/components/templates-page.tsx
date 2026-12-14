// Route `/projects/templates`: project templates (journey J-M2). Everyone who can read templates
// sees the list; a row opens the template page (/projects/templates/$templateId). Create, and the
// row menu (Edit → /projects/templates/$templateId/edit, Delete), are shown to managers and admins
// (the API decides).
import { msg } from "@lingui/core/macro";
import { Plural, useLingui } from "@lingui/react/macro";
import { Link, Navigate } from "@tanstack/react-router";
import { MoreHorizontalIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Suspense, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { isForbiddenError } from "@/api/client";
import type { ProjectTemplate } from "@/api/generated/model/projectTemplate";
import { Forbidden } from "@/app/access-pages";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useProjectAccess } from "@/features/projects/access";
import type { TemplateRef } from "@/features/projects/components/delete-template-dialog";
import { useTemplatesList } from "@/features/projects/template-queries";
import { EmptyState } from "@/shared/async/empty-state";
import { RelativeTime } from "@/shared/display/relative-time";
import { PageHeader } from "@/shared/components/page";
import { DetailBreadcrumb } from "@/shared/detail/detail-page";
import { DataTable } from "@/shared/data-table/data-table";
import { cn } from "@/shared/lib/utils";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { useLegacySearchParam } from "@/shared/lib/legacy-search";
import { TemplateEndDay } from "@/features/projects/components/template-end-day";

const DeleteTemplateDialog = lazyWithRetry(
  () => import("@/features/projects/components/delete-template-dialog"),
);

const title = msg`Project templates`;

/** `stretched`: on a phone card the link's ::after covers the card (one target, my-task-card pattern). */
function TemplateLink({
  template,
  stretched = false,
}: {
  template: ProjectTemplate;
  stretched?: boolean;
}) {
  return (
    <Link
      to="/projects/templates/$templateId"
      params={{ templateId: template.id }}
      dir="auto"
      className={cn(
        "block truncate font-medium underline-offset-4 hover:underline focus-visible:underline",
        stretched && "outline-none after:absolute after:inset-0 after:rounded-xl",
      )}
      title={template.name}
    >
      {template.name}
    </Link>
  );
}

export function TemplatesPage() {
  // The old preview sheet (`?template=<id>`) is now the template's own page: redirect before the
  // list query, so an old bookmark sends no request it throws away.
  const legacyTemplate = useLegacySearchParam("template");
  if (legacyTemplate) {
    return (
      <Navigate
        to="/projects/templates/$templateId"
        params={{ templateId: legacyTemplate }}
        replace
      />
    );
  }
  return <TemplatesList />;
}

function TemplatesList() {
  const { t, i18n } = useLingui();
  const access = useProjectAccess();
  const { search, query } = useTemplatesList();
  const list = useListSearch();
  useRememberListSearch();
  const [deleting, setDeleting] = useState<TemplateRef | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const canManage = access.canManageTemplates;
  // Filled in the header; outline in the empty state, so one primary per view (W-31, F-r7-039).
  const newButton = (secondary = false) => (
    <Link
      to="/projects/templates/new"
      className={buttonVariants({
        variant: secondary ? "outline" : "default",
        className: "pointer-coarse:h-11",
      })}
    >
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Create template`}
    </Link>
  );
  const askDelete = (template: TemplateRef) => {
    setDeleting(template);
    setDeleteOpen(true);
  };
  // Row actions in the "…" menu like every other list (IA-26, D-10). Display only: the API decides.
  const rowActions = (tpl: ProjectTemplate) => {
    const name = tpl.name;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={t`Actions for ${name}`}
              className="relative z-10 pointer-coarse:size-11"
            />
          }
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem
            render={
              <Link to="/projects/templates/$templateId/edit" params={{ templateId: tpl.id }} />
            }
          >
            <PencilIcon aria-hidden="true" />
            {t`Edit`}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => askDelete({ id: tpl.id, name: tpl.name, version: tpl.version })}
          >
            <Trash2Icon aria-hidden="true" />
            {t`Delete template`}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  return (
    <>
      <PageHeader
        breadcrumb={
          <DetailBreadcrumb
            crumbs={[{ label: t`Projects`, link: { to: "/projects" } }]}
            current={i18n._(title)}
          />
        }
        title={title}
        actions={canManage ? newButton() : undefined}
      />
      <div role="search" aria-label={t`Search templates`} className="max-w-sm">
        <ListSearchBox q={search.q} placeholder={t`Template name`} />
      </div>

      <DataTable<ProjectTemplate>
        caption={t`Project templates`}
        errorTitle={t`Templates couldn’t be loaded`}
        query={query}
        getRowKey={(tpl) => tpl.id}
        paginationLabel={t`Template pages`}
        columns={[
          {
            id: "name",
            header: t`Name`,
            rowHeader: true,
            className: "max-w-80",
            cell: (tpl) => <TemplateLink template={tpl} />,
          },
          {
            id: "type",
            header: t`Project type`,
            className: "max-w-48 truncate",
            skeletonWidth: "6rem",
            cell: (tpl) =>
              tpl.project_type ?? (
                // The one muted empty marker ("–") with a spoken label (W-11, F-after-040).
                <span className="text-muted-foreground">
                  <span aria-hidden="true">–</span>
                  <span className="sr-only">{t`No project type`}</span>
                </span>
              ),
          },
          {
            id: "tasks",
            header: t`Tasks`,
            align: "end",
            skeletonWidth: "3rem",
            cell: (tpl) => <span className="font-numeric tabular-nums">{tpl.task_count}</span>,
          },
          {
            id: "duration",
            header: t`Duration`,
            align: "end",
            skeletonWidth: "4rem",
            cell: (tpl) => <TemplateEndDay days={tpl.duration_days} taskCount={tpl.task_count} />,
          },
          {
            id: "updated",
            header: t`Updated`,
            skeletonWidth: "6rem",
            // Past activity: relative, exact time on tap/hover (W-12, F-r7-060), like Knowledge.
            cell: (tpl) => <RelativeTime timestamp={tpl.updated_at} />,
          },
          ...(canManage
            ? [
                {
                  id: "actions",
                  header: t`Actions`,
                  headerHidden: true,
                  align: "end" as const,
                  className: "w-14",
                  cell: rowActions,
                },
              ]
            : []),
        ]}
        renderCard={(tpl) => (
          <div className="relative flex items-start justify-between gap-2 rounded-xl border bg-card p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
            <div className="grid min-w-0 gap-1">
              <TemplateLink template={tpl} stretched />
              <p className="text-sm text-muted-foreground">
                <span className="font-numeric tabular-nums">
                  <Plural value={tpl.task_count} one="# task" other="# tasks" />
                </span>
                {tpl.task_count > 0 ? (
                  <>
                    {" · "}
                    <TemplateEndDay days={tpl.duration_days} taskCount={tpl.task_count} />
                  </>
                ) : null}
                {tpl.project_type ? ` · ${tpl.project_type}` : null}
              </p>
            </div>
            {canManage ? rowActions(tpl) : null}
          </div>
        )}
        cardSkeletonClassName="h-[4.5rem]"
        empty={
          search.q ? (
            <EmptyState kind="no-results" onClearFilters={() => list.clearFilters(["q"])} />
          ) : (
            <EmptyState
              kind="no-data"
              title={t`No project templates yet`}
              action={canManage ? newButton(true) : undefined}
            />
          )
        }
      />

      {deleting ? (
        <Suspense fallback={null}>
          <DeleteTemplateDialog
            key={deleting.id}
            template={deleting}
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            onDeleted={() => undefined}
          />
        </Suspense>
      ) : null}
    </>
  );
}

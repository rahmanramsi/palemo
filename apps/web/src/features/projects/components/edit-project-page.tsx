import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import type { ProjectUpdate } from "@/api/generated/model/projectUpdate";
import { Forbidden } from "@/app/access-pages";
import { toast } from "@/components/ui/toast-manager";
import { useProjectAccess } from "@/features/projects/access";
import {
  ProjectDateField,
  ProjectDescriptionField,
  ProjectNameField,
} from "@/features/projects/components/project-fields";
import { withWrittenLineBreaks } from "@/features/projects/description-lines";
import { useUpdateProject } from "@/features/projects/mutations";
import { fetchLatestProject, useProject } from "@/features/projects/queries";
import { projectFieldsSchema, textOrNull } from "@/features/projects/schemas";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { CancelLink } from "@/shared/forms/form-actions";
import { recallListSearch } from "@/shared/lib/list-memory";
import { PageFrame } from "@/shared/components/page-frame";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { isRecordId } from "@/shared/detail/record-id";
import { DetailUnavailable } from "@/shared/detail/detail-states";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";

const routeApi = getRouteApi("/_app/projects/$projectId_/edit");

type Values = {
  name: string;
  description: string;
  start_date: string;
  finish_date: string;
};

function toValues(p: ProjectDetail): Values {
  return {
    name: p.name,
    description: withWrittenLineBreaks(p.description ?? ""),
    start_date: p.start_date,
    finish_date: p.finish_date,
  };
}

function diff(project: ProjectDetail, v: Values): Partial<ProjectUpdate> {
  const out: Partial<ProjectUpdate> = {};
  const name = v.name.trim();
  if (name !== project.name) out.name = name;
  const description = textOrNull(v.description);
  if (description !== project.description) out.description = description;
  if (v.start_date !== project.start_date) out.start_date = v.start_date;
  if (v.finish_date !== project.finish_date) out.finish_date = v.finish_date;
  return out;
}

function ProjectForm({ project }: { project: ProjectDetail }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const update = useUpdateProject();
  const projectId = project.id;
  const backToProject = () => {
    skipNextDiscardGuard();
    void navigate({ to: "/projects/$projectId", params: { projectId } });
  };

  const [valuesWhenOpened] = useState(() => toValues(project));
  const [ifMatchTarget, setIfMatchTarget] = useState(() => ({
    id: project.id,
    version: project.version,
  }));
  const form = useForm({
    ...apiFormOptions,
    defaultValues: toValues(project),
    validators: { onChange: projectFieldsSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const changes = diff(project, value);
      for (const key of Object.keys(changes) as (keyof Values)[]) {
        if (value[key] === valuesWhenOpened[key]) delete changes[key];
      }
      if (Object.keys(changes).length === 0) {
        backToProject();
        return;
      }
      try {
        await update.save(ifMatchTarget, changes as ProjectUpdate);
        toast.add({ type: "success", title: t`Project saved` });
        backToProject();
      } catch (e) {
        errors.handleError(form, e);
      }
    },
  });
  const dirty = useUnsavedChanges(form, errors);
  const startDate = useStore(form.store, (s) => s.values.start_date);
  const finishDateMoved = useStore(form.store, (s) => s.values.finish_date !== project.finish_date);

  return (
    <ApiForm form={form} formRef={errors.formRef} className="grid content-start gap-5">
      <RequiredNote />
      <FormErrorAlert
        error={errors.error}
        unmappedFieldErrors={errors.unmappedFieldErrors}
        onLoadLatest={() => {
          errors.clear();
          void fetchLatestProject(queryClient, projectId).then(
            (latest) => setIfMatchTarget({ id: latest.id, version: latest.version }),
            () => undefined,
          );
        }}
      />
      <form.Field name="name">{(field) => <ProjectNameField field={field} />}</form.Field>
      <form.Field name="description">
        {(field) => <ProjectDescriptionField field={field} />}
      </form.Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <form.Field name="start_date">
          {(field) => <ProjectDateField field={field} label={t`Start date`} />}
        </form.Field>
        <form.Field name="finish_date">
          {(field) => (
            <ProjectDateField
              field={field}
              label={t`End date`}
              min={startDate}
              description={
                project.finish_date_passed ? (
                  <span role="status">
                    {finishDateMoved ? t`The project still counts as late` : null}
                  </span>
                ) : undefined
              }
              enterKeyHint="done"
            />
          )}
        </form.Field>
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <CancelLink
          to="/projects/$projectId"
          params={{ projectId }}
          className="pointer-coarse:h-11"
        >
          {t`Cancel`}
        </CancelLink>
        <SubmitButton form={form} pendingLabel={t`Saving…`}>
          {t`Save project`}
        </SubmitButton>
      </div>
      <DiscardChangesGuard dirty={dirty} />
    </ApiForm>
  );
}

function EditProjectFrame({
  projectId,
  name,
  pending = false,
  children,
}: {
  projectId: string;
  name: string;
  pending?: boolean;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const projects: DetailCrumb = {
    label: t`Projects`,
    link: { to: "/projects", search: recallListSearch("/projects", {}) },
  };
  const project: DetailCrumb = {
    label: name,
    link: { to: "/projects/$projectId", params: { projectId } },
  };
  return (
    <PageFrame
      title={t`Edit project`}
      pending={pending}
      documentTitle={pending ? undefined : [name, t`Edit`, t`Projects`].join(" – ")}
      crumbs={pending ? [projects] : [projects, project]}
      width="form"
    >
      {children}
    </PageFrame>
  );
}

export function EditProjectPage() {
  const { t } = useLingui();
  const { projectId } = routeApi.useParams();
  const query = useProject(projectId);
  const access = useProjectAccess();
  const [opened, setOpened] = useState<ProjectDetail | undefined>(undefined);
  const record = opened?.id === projectId ? opened : undefined;
  const openable = (p: ProjectDetail) => access.canManage(p) && p.status === "active";
  if (!record && query.data?.id === projectId && openable(query.data)) setOpened(query.data);

  if (record) {
    return (
      <EditProjectFrame projectId={projectId} name={record.name}>
        <ProjectForm key={record.id} project={record} />
      </EditProjectFrame>
    );
  }

  if (!isRecordId(projectId) || isUnavailableError(query.error)) {
    return (
      <DetailUnavailable
        title={t`Project not available`}
        list={{
          label: t`Go to Projects`,
          link: { to: "/projects", search: recallListSearch("/projects", {}) },
        }}
      />
    );
  }
  const project = query.data;
  if (project && !openable(project)) return <Forbidden embedded />;

  return (
    <EditProjectFrame
      projectId={projectId}
      name={project?.name ?? t`Project`}
      pending={query.isPending}
    >
      {query.isPending ? (
        <div className="grid content-start gap-5">
          <SkeletonBlock className="h-16 rounded-lg" />
          <SkeletonBlock className="h-32 rounded-lg" />
          <SkeletonBlock className="h-16 rounded-lg" />
          <LoadingStatus />
        </div>
      ) : project ? (
        <ProjectForm key={project.id} project={project} />
      ) : (
        <ErrorState
          title={t`Project couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      )}
    </EditProjectFrame>
  );
}

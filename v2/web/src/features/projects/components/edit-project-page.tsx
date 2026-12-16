import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import type { ProjectUpdate } from "@/api/generated/model/projectUpdate";
import { Forbidden } from "@/app/access-pages";
import { toast } from "@/components/ui/toast-manager";
import { useProjectAccess } from "@/features/projects/access";
import {
  ProjectDateField,
  ProjectDescriptionField,
  ProjectNameField,
  ProjectReviewField,
  ProjectTypeField,
} from "@/features/projects/components/project-fields";
import { useUpdateProject } from "@/features/projects/mutations";
import { fetchLatestProject, useProject } from "@/features/projects/queries";
import { projectFieldsSchema, textOrNull } from "@/features/projects/schemas";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { BackLink } from "@/shared/components/back-link";
import { CancelLink } from "@/shared/forms/form-actions";
import { recallListSearch } from "@/shared/lib/list-memory";
import { PageHeader } from "@/shared/components/page";
import { isRecordId, isUnavailableError } from "@/shared/detail/detail-nav";
import { DetailUnavailable } from "@/shared/detail/detail-states";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { formColumnClass } from "@/shared/forms/form-page";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";

const title = msg`Edit project`;
const routeApi = getRouteApi("/_app/projects/$projectId_/edit");

type Values = {
  name: string;
  description: string;
  project_type: string;
  start_date: string;
  finish_date: string;
  review_required: boolean;
};

function toValues(p: ProjectDetail): Values {
  return {
    name: p.name,
    description: p.description ?? "",
    project_type: p.project_type ?? "",
    start_date: p.start_date,
    finish_date: p.finish_date,
    review_required: p.review_required,
  };
}

function diff(project: ProjectDetail, v: Values): Partial<ProjectUpdate> {
  const out: Partial<ProjectUpdate> = {};
  const name = v.name.trim();
  if (name !== project.name) out.name = name;
  const description = textOrNull(v.description);
  if (description !== project.description) out.description = description;
  const type = textOrNull(v.project_type);
  if (type !== project.project_type) out.project_type = type;
  if (v.start_date !== project.start_date) out.start_date = v.start_date;
  if (v.finish_date !== project.finish_date) out.finish_date = v.finish_date;
  if (v.review_required !== project.review_required && project.permissions?.can_manage_people) {
    out.review_required = v.review_required;
  }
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

  return (
    <ApiForm form={form} formRef={errors.formRef} className={formColumnClass}>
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
      <form.Field name="project_type">{(field) => <ProjectTypeField field={field} />}</form.Field>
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
              enterKeyHint="done"
            />
          )}
        </form.Field>
      </div>
      <form.Field name="review_required">
        {(field) => (
          <ProjectReviewField
            field={field}
            editing
            disabled={project.permissions?.can_manage_people !== true}
          />
        )}
      </form.Field>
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

export function EditProjectPage() {
  const { t } = useLingui();
  const { projectId } = routeApi.useParams();
  const query = useProject(projectId);
  const access = useProjectAccess();
  useRecordPageDocumentTitle(query.data?.name, t`Edit`, t`Projects`);
  const [opened, setOpened] = useState<ProjectDetail | undefined>(undefined);
  const record = opened?.id === projectId ? opened : undefined;
  const openable = (p: ProjectDetail) => access.canManage(p) && p.status === "active";
  if (!record && query.data?.id === projectId && openable(query.data)) setOpened(query.data);

  if (record) {
    return (
      <div>
        <BackLink to="/projects/$projectId" params={{ projectId }}>
          {record.name}
        </BackLink>
        <PageHeader title={title} />
        <ProjectForm key={record.id} project={record} />
      </div>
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
    <div>
      <BackLink to="/projects/$projectId" params={{ projectId }}>
        {query.isPending ? (
          <>
            <span className="sr-only">{t`Project`}</span>
            <SkeletonText width="8rem" className="inline-block align-middle" />
          </>
        ) : (
          (project?.name ?? t`Project`)
        )}
      </BackLink>
      <PageHeader title={title} />
      {query.isPending ? (
        <div className={formColumnClass}>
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
    </div>
  );
}

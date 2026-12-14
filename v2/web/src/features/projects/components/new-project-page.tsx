// Route `/projects/new` (journey J-M2, Q6): blank project or from a template. POST /projects with
// an Idempotency-Key; `template_id` + `start_date` make the server copy the template's tasks with
// dates shifted from the start date. The preview shows those dates; the server computes them.
import { useSession } from "@/app/session";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { isForbiddenError } from "@/api/client";
import type { ProjectTemplate } from "@/api/generated/model/projectTemplate";
import { formColumnClass } from "@/shared/forms/form-page";
import { useProjectAccess } from "@/features/projects/access";
import { DivisionField, TemplateField } from "@/features/projects/components/new-project-fields";
import {
  ProjectDateField,
  ProjectDescriptionField,
  ProjectNameField,
  ProjectTypeField,
} from "@/features/projects/components/project-fields";
import { TemplatePreview } from "@/features/projects/components/template-preview";
import { useCreateProject } from "@/features/projects/mutations";
import { newProjectRoute, useTemplate } from "@/features/projects/queries";
import {
  addDays,
  projectCreateFormSchema,
  textOrNull,
  todayIso,
} from "@/features/projects/schemas";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { BackLink } from "@/shared/components/back-link";
import { CancelLink } from "@/shared/forms/form-actions";
import { recallListSearch } from "@/shared/lib/list-memory";
import { PageHeader } from "@/shared/components/page";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import {
  defaultDivisionId,
  divisionsWhere,
  useDivisionLookup,
  type DivisionOption,
} from "@/shared/lookups/divisions";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";

const title = msg`Create project`;

function NewProjectForm({
  divisions,
  initialTemplateId,
  initialTemplate,
}: {
  divisions: readonly DivisionOption[];
  /** `?template=`. */
  initialTemplateId: string | undefined;
  /** That template, when it loaded (suggests type and end date). */
  initialTemplate: ProjectTemplate | undefined;
}) {
  const { me } = useSession();
  const { t } = useLingui();
  const navigate = useNavigate({ from: "/projects/new" });
  const errors = useApiFormErrors();
  const create = useCreateProject();
  const start = todayIso();
  const finish = initialTemplate ? addDays(start, initialTemplate.duration_days) : "";

  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      division_id: defaultDivisionId(divisions, me),
      template_id: initialTemplateId ?? "",
      name: "",
      description: "",
      project_type: initialTemplate?.project_type ?? "",
      start_date: start,
      finish_date: finish,
    },
    validators: { onChange: projectCreateFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      try {
        const project = await create({
          division_id: value.division_id,
          name: value.name.trim(),
          description: textOrNull(value.description),
          project_type: textOrNull(value.project_type),
          start_date: value.start_date,
          finish_date: value.finish_date,
          template_id: value.template_id || null,
        });
        // No toast: the result is on screen (W-27, F-r4-069).
        skipNextDiscardGuard();
        void navigate({ to: "/projects/$projectId", params: { projectId: project.id } });
      } catch (e) {
        errors.handleError(form, e);
      }
    },
  });
  const dirty = useUnsavedChanges(form, errors);
  const startDate = useStore(form.store, (s) => s.values.start_date);
  const templateId = useStore(form.store, (s) => s.values.template_id);

  // Choosing a template suggests its type and an end date (start + duration) unless the user
  // already typed their own; the URL keeps the choice (shareable, survives reload).
  // The chosen template (its duration moves the suggested end date with the start date).
  const chosenTemplate = useRef(initialTemplate);
  const onTemplateChange = (template: ProjectTemplate | undefined) => {
    chosenTemplate.current = template;
    void navigate({ search: { template: template?.id }, replace: true });
    if (!template) return;
    if (!form.getFieldMeta("project_type")?.isDirty || !form.getFieldValue("project_type")) {
      form.setFieldValue("project_type", template.project_type ?? "", { dontUpdateMeta: true });
    }
    const s = form.getFieldValue("start_date");
    if (s && !form.getFieldMeta("finish_date")?.isDirty) {
      form.setFieldValue("finish_date", addDays(s, template.duration_days), {
        dontUpdateMeta: true,
      });
    }
  };

  return (
    <ApiForm
      form={form}
      formRef={errors.formRef}
      // The field column takes the shared form width first (max-w-2xl, like the edit page,
      // F-r7-045); the preview gets the rest, never under 16rem.
      className="grid gap-8 lg:grid-cols-[minmax(0,42rem)_minmax(16rem,1fr)]"
    >
      {/* The shared form column (F-r5-040), the template preview beside it from lg. */}
      <div className={formColumnClass}>
        <RequiredNote />
        <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
        <form.Field name="template_id">
          {(field) => (
            <TemplateField
              field={field}
              initialTemplate={initialTemplate}
              onTemplateChange={onTemplateChange}
            />
          )}
        </form.Field>
        <form.Field name="division_id">
          {(field) => <DivisionField field={field} options={divisions} />}
        </form.Field>
        <form.Field name="name">{(field) => <ProjectNameField field={field} />}</form.Field>
        <form.Field name="description">
          {(field) => <ProjectDescriptionField field={field} />}
        </form.Field>
        <form.Field name="project_type">{(field) => <ProjectTypeField field={field} />}</form.Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <form.Field
            name="start_date"
            listeners={{
              // A template's suggested end date follows the start date until the user edits it.
              onChange: ({ value }) => {
                const id = form.getFieldValue("template_id");
                const template =
                  chosenTemplate.current?.id === id ? chosenTemplate.current : undefined;
                if (template && value && !form.getFieldMeta("finish_date")?.isDirty) {
                  form.setFieldValue("finish_date", addDays(value, template.duration_days), {
                    dontUpdateMeta: true,
                  });
                }
              },
            }}
          >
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
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <CancelLink to="/projects">{t`Cancel`}</CancelLink>
          <SubmitButton form={form} pendingLabel={t`Creating…`}>
            {t`Create project`}
          </SubmitButton>
        </div>
      </div>
      {/* Only a chosen template has something to preview: a blank project shows no panel (W-6,
          F-r8-031). The form column keeps its width either way (grid column above). */}
      {templateId ? (
        <div className="grid content-start gap-4 lg:sticky lg:top-(--shell-sticky-top)">
          <TemplatePreview templateId={templateId} startDate={startDate} />
        </div>
      ) : null}
      {/* Search-only changes (`?template=`) keep the form. */}
      <DiscardChangesGuard dirty={dirty} allowSamePath />
    </ApiForm>
  );
}

export function NewProjectPage() {
  const { t } = useLingui();
  const search = newProjectRoute.useSearch();
  const access = useProjectAccess();
  const divisions = useDivisionLookup();
  // Only the `?template=` template is read up front; the picker searches the server (F-6).
  const urlTemplate = useTemplate(search.template);
  const [formShown, setFormShown] = useState(false);

  const header = (
    <>
      <BackLink to="/projects" search={recallListSearch("/projects", {})}>{t`Projects`}</BackLink>
      {/* No link to the templates here: leaving would drop a half-filled form (F-r7-030); the
          templates are one click away on /projects ("Project templates"). */}
      <PageHeader title={title} />
    </>
  );

  if (!access.canCreate) {
    return (
      <div>
        {header}
        <EmptyState
          kind="no-data"
          title={t`View only`}
          action={
            <Link
              to="/projects"
              search={recallListSearch("/projects", {})}
              className={buttonVariants({ variant: "outline" })}
            >
              {t`Go to Projects`}
            </Link>
          }
        />
      </div>
    );
  }

  // Wait for the lists the form needs for its first values (division default, URL template).
  // Only before the form first shows: picking a template rewrites `?template=`, and a skeleton then
  // would remount the form, dropping what was typed and the focus (F-7).
  const waiting = divisions.isPending || (search.template !== undefined && urlTemplate.isPending);
  if (!waiting && !formShown) setFormShown(true);
  if (waiting && !formShown) {
    return (
      <div>
        {header}
        <div className={formColumnClass}>
          <SkeletonBlock className="h-16 rounded-lg" />
          <SkeletonBlock className="h-16 rounded-lg" />
          <SkeletonBlock className="h-32 rounded-lg" />
          <LoadingStatus />
        </div>
      </div>
    );
  }
  if (!divisions.data) {
    return (
      <div>
        {header}
        <ErrorState error={divisions.error} onRetry={() => void divisions.refetch()} />
      </div>
    );
  }

  // `Division.permissions.can_create_project` (display only; POST /projects re-checks).
  const options = divisionsWhere(divisions.data.options, "can_create_project");
  if (options.length === 0) {
    return (
      <div>
        {header}
        <EmptyState
          kind="no-data"
          title={t`Not in a division`}
          description={t`Ask an admin to add you to a division`}
        />
      </div>
    );
  }

  // Templates are optional: if the URL's template fails to load, a blank project can still be made.
  return (
    <div>
      {header}
      {urlTemplate.error && !isForbiddenError(urlTemplate.error) ? (
        <ErrorState
          className="mb-6"
          error={urlTemplate.error}
          onRetry={() => void urlTemplate.refetch()}
        />
      ) : null}
      <NewProjectForm
        divisions={options}
        initialTemplateId={search.template}
        initialTemplate={urlTemplate.data}
      />
    </div>
  );
}

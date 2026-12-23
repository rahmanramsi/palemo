import { useSession } from "@/app/session";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { Link, useNavigate } from "@tanstack/react-router";

import { formColumnClass } from "@/shared/forms/form-page";
import { useProjectAccess } from "@/features/projects/access";
import { DivisionField } from "@/features/projects/components/new-project-fields";
import {
  ProjectDateField,
  ProjectDescriptionField,
  ProjectNameField,
} from "@/features/projects/components/project-fields";
import { useCreateProject } from "@/features/projects/mutations";
import { projectCreateFormSchema, textOrNull, todayIso } from "@/features/projects/schemas";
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

function NewProjectForm({ divisions }: { divisions: readonly DivisionOption[] }) {
  const { me } = useSession();
  const { t } = useLingui();
  const navigate = useNavigate();
  const errors = useApiFormErrors();
  const create = useCreateProject();

  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      division_id: defaultDivisionId(divisions, me?.active_division_id),
      name: "",
      description: "",
      start_date: todayIso(),
      finish_date: "",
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
          start_date: value.start_date,
          finish_date: value.finish_date,
        });
        skipNextDiscardGuard();
        void navigate({ to: "/projects/$projectId", params: { projectId: project.id } });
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
      <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
      <form.Field name="division_id">
        {(field) => <DivisionField field={field} options={divisions} />}
      </form.Field>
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
      <DiscardChangesGuard dirty={dirty} />
    </ApiForm>
  );
}

export function NewProjectPage() {
  const { t } = useLingui();
  const access = useProjectAccess();
  const divisions = useDivisionLookup();

  const header = (
    <>
      <BackLink to="/projects" search={recallListSearch("/projects", {})}>{t`Projects`}</BackLink>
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

  if (divisions.isPending) {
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

  return (
    <div>
      {header}
      <NewProjectForm divisions={options} />
    </div>
  );
}

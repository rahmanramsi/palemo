// Route `/projects/templates/new` (manager/admin; the API answers 403 otherwise): a long form on
// its own route (UX §8.2). POST /project-templates with an Idempotency-Key. 422 errors land on the
// indexed task fields; a duplicate name (409 `conflict`) lands on the name field.
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";

import { useProjectAccess } from "@/features/projects/access";
import { TemplateFormBody } from "@/features/projects/components/template-form-body";
import { useCreateTemplate } from "@/features/projects/template-mutations";
import { toTemplateCreate } from "@/features/projects/template-schemas";
import { handleTemplateSaveError, useTemplateForm } from "@/features/projects/use-template-form";
import { EmptyState } from "@/shared/async/empty-state";
import { BackLink } from "@/shared/components/back-link";
import { CancelLink } from "@/shared/forms/form-actions";
import { recallListSearch } from "@/shared/lib/list-memory";
import { PageHeader } from "@/shared/components/page";
import { useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";

const title = msg`Create template`;

function NewTemplateForm() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const errors = useApiFormErrors();
  const create = useCreateTemplate();

  const form = useTemplateForm(errors, async (value, formApi) => {
    errors.clear();
    try {
      const template = await create(toTemplateCreate(value));
      // No toast: the result is on screen (W-27, F-r4-069).
      skipNextDiscardGuard();
      void navigate({
        to: "/projects/templates/$templateId",
        params: { templateId: template.id },
      });
    } catch (e) {
      handleTemplateSaveError(errors, formApi, e);
    }
  });

  return (
    <TemplateFormBody
      form={form}
      errors={errors}
      submitLabel={t`Create template`}
      pendingLabel={t`Creating…`}
      cancel={<CancelLink to="/projects/templates">{t`Cancel`}</CancelLink>}
    />
  );
}

export function NewTemplatePage() {
  const { t } = useLingui();
  const access = useProjectAccess();

  return (
    <div>
      <BackLink
        to="/projects/templates"
        search={recallListSearch("/projects/templates", {})}
      >{t`Project templates`}</BackLink>
      <PageHeader title={title} />
      {access.canManageTemplates ? (
        <NewTemplateForm />
      ) : (
        <EmptyState kind="no-data" title={t`View only`} />
      )}
    </div>
  );
}

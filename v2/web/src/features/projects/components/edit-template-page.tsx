// Route `/projects/templates/$templateId/edit` (manager/admin; the API answers 403 otherwise): the
// template builder pre-filled with the saved template. PATCH /project-templates/{id} with If-Match;
// `tasks` replaces the whole list (projects already created keep their tasks). If-Match always uses
// the version the form was filled from, so a background refetch never hides someone else's save.
// 412 → "Load latest version" refetches the template and refills the form from it (the whole
// template is sent on save, so keeping stale input would overwrite the other person's changes).
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import type { ProjectTemplateDetail } from "@/api/generated/model/projectTemplateDetail";
import { Forbidden } from "@/app/access-pages";
import { toast } from "@/components/ui/toast-manager";
import { useProjectAccess } from "@/features/projects/access";
import { TemplateFormBody } from "@/features/projects/components/template-form-body";
import { useTemplateUnavailable } from "@/features/projects/components/template-unavailable";
import { useTemplate } from "@/features/projects/queries";
import { useUpdateTemplate } from "@/features/projects/template-mutations";
import { templateToFormValues, toTemplateCreate } from "@/features/projects/template-schemas";
import { handleTemplateSaveError, useTemplateForm } from "@/features/projects/use-template-form";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { BackLink } from "@/shared/components/back-link";
import { CancelLink } from "@/shared/forms/form-actions";
import { PageHeader } from "@/shared/components/page";
import { isRecordId, isUnavailableError } from "@/shared/detail/detail-nav";
import { DetailUnavailable } from "@/shared/detail/detail-states";
import { formColumnClass } from "@/shared/forms/form-page";
import { useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";

const title = msg`Edit template`;
const routeApi = getRouteApi("/_app/projects/templates/$templateId/edit");

function EditTemplateForm({
  template,
  onLoadLatest,
}: {
  template: ProjectTemplateDetail;
  onLoadLatest: () => void;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const errors = useApiFormErrors();
  const update = useUpdateTemplate();
  const templateId = template.id;
  // The baseline the user sees: its version goes into If-Match (not a later background refetch).
  const [baseline] = useState(template);
  const [initialValues] = useState(() => templateToFormValues(baseline));

  const form = useTemplateForm(
    errors,
    async (value, formApi) => {
      errors.clear();
      try {
        // The full template (same shape as create): `tasks` replaces the list in one request.
        const saved = await update(baseline, toTemplateCreate(value));
        const name = saved.name;
        toast.add({ type: "success", title: t`Template “${name}” saved` });
        skipNextDiscardGuard();
        void navigate({ to: "/projects/templates/$templateId", params: { templateId } });
      } catch (e) {
        handleTemplateSaveError(errors, formApi, e);
      }
    },
    initialValues,
  );

  return (
    <TemplateFormBody
      form={form}
      errors={errors}
      submitLabel={t`Save template`}
      pendingLabel={t`Saving…`}
      onLoadLatest={() => {
        errors.clear();
        onLoadLatest();
      }}
      cancel={
        <CancelLink to="/projects/templates/$templateId" params={{ templateId }}>
          {t`Cancel`}
        </CancelLink>
      }
    />
  );
}

export function EditTemplatePage() {
  const { t } = useLingui();
  const { templateId } = routeApi.useParams();
  const access = useProjectAccess();
  const validId = isRecordId(templateId);
  const query = useTemplate(validId && access.canManageTemplates ? templateId : undefined);
  useRecordPageDocumentTitle(query.data?.name, t`Edit`, t`Project templates`);
  const unavailable = useTemplateUnavailable();
  // Bumped after "Load latest version": remounts the form filled from the refetched template.
  const [formKey, setFormKey] = useState(0);

  if (!access.canManageTemplates) return <Forbidden embedded />;
  // 404, 403 and malformed ids look the same as on the detail route (D-26).
  if (!validId || isUnavailableError(query.error)) return <DetailUnavailable {...unavailable} />;

  return (
    <div>
      <BackLink to="/projects/templates/$templateId" params={{ templateId }}>
        {query.data?.name ?? t`Project template`}
      </BackLink>
      <PageHeader title={title} />
      {query.data ? (
        // Mounted once with the loaded values; background refetches don't touch the form.
        <EditTemplateForm
          key={formKey}
          template={query.data}
          onLoadLatest={() =>
            void query.refetch().then((result) => {
              if (result.data) setFormKey((k) => k + 1);
            })
          }
        />
      ) : query.isPending ? (
        <div className="grid max-w-3xl gap-8">
          <div className={formColumnClass}>
            <SkeletonBlock className="h-16 rounded-lg" />
            <SkeletonBlock className="h-32 rounded-lg" />
            <SkeletonBlock className="h-16 rounded-lg" />
          </div>
          <SkeletonBlock className="h-40 rounded-xl" />
          <LoadingStatus />
        </div>
      ) : (
        <ErrorState
          title={t`Template couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      )}
    </div>
  );
}

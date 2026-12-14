// Lazy chunk: confirm deleting a project template (soft delete, manager/admin). DELETE with
// If-Match from the known version; 412 offers "Load latest version" and the next try uses it.
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { isConflictError, isNotFoundError } from "@/api/client";
import { getGetProjectTemplateQueryOptions } from "@/api/generated/endpoints/projects/projects";
import { toast } from "@/components/ui/toast-manager";
import { useDeleteTemplate } from "@/features/projects/template-mutations";
import { forgetTemplate, invalidateTemplateLists } from "@/features/projects/template-queries";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export type TemplateRef = { id: string; name: string; version: number };

export default function DeleteTemplateDialog({
  template,
  open,
  onOpenChange,
  onDeleted,
}: {
  template: TemplateRef;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: (templateId: string) => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const del = useDeleteTemplate();
  const [error, setError] = useState<unknown>(undefined);
  // The version used for If-Match; refreshed by "Load latest version" after a 412.
  const [version, setVersion] = useState(template.version);
  const name = template.name;

  const run = async () => {
    setError(undefined);
    try {
      await del.remove({ id: template.id, version });
      toast.add({ type: "success", title: t`Template “${name}” deleted` });
      onOpenChange(false);
      onDeleted(template.id);
      forgetTemplate(queryClient, template.id);
    } catch (e) {
      // Already deleted elsewhere: refresh the lists so the row disappears.
      if (isNotFoundError(e)) void invalidateTemplateLists(queryClient);
      setError(e);
    }
  };

  const loadLatest = async () => {
    setError(undefined);
    try {
      const latest = await queryClient.fetchQuery({
        ...getGetProjectTemplateQueryOptions(template.id),
        staleTime: 0,
      });
      setVersion(latest.version);
      void invalidateTemplateLists(queryClient);
    } catch (e) {
      setError(e);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(undefined);
        onOpenChange(next);
      }}
      title={t`Delete template “${name}”?`}
      description={t`Projects created from it keep their tasks.`}
      confirmLabel={t`Delete template`}
      destructive
      pending={del.isPending}
      onConfirm={() => void run()}
    >
      <FormErrorAlert
        error={error}
        {...(isConflictError(error) ? { onLoadLatest: () => void loadLatest() } : {})}
      />
    </ConfirmDialog>
  );
}

import { useQueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import {
  getGetProjectTemplateQueryKey,
  useCreateProjectTemplate as useCreateProjectTemplateMutation,
  useDeleteProjectTemplate as useDeleteProjectTemplateMutation,
  useUpdateProjectTemplate as useUpdateProjectTemplateMutation,
} from "@/api/generated/endpoints/projects/projects";
import type { ProjectTemplateCreate } from "@/api/generated/model/projectTemplateCreate";
import type { ProjectTemplateUpdate } from "@/api/generated/model/projectTemplateUpdate";
import { invalidateTemplateLists } from "@/features/projects/template-queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

/** POST /project-templates (manager/admin) with an Idempotency-Key tied to the payload. */
export function useCreateTemplate() {
  const queryClient = useQueryClient();
  const mutation = useCreateProjectTemplateMutation({
    mutation: {
      onSuccess: (template) => {
        queryClient.setQueryData(getGetProjectTemplateQueryKey(template.id), template);
        return invalidateTemplateLists(queryClient);
      },
    },
  });
  return useIdempotentAction((data: ProjectTemplateCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
}

/**
 * PATCH /project-templates/{id} (manager/admin) with If-Match from the version the form was loaded
 * with (412 → "Load latest version"). `tasks` replaces the whole task list; projects already created
 * from the template keep their tasks.
 */
export function useUpdateTemplate() {
  const queryClient = useQueryClient();
  const mutation = useUpdateProjectTemplateMutation({
    mutation: {
      onSuccess: (template) => {
        queryClient.setQueryData(getGetProjectTemplateQueryKey(template.id), template);
        return invalidateTemplateLists(queryClient);
      },
    },
  });
  return (template: { id: string; version: number }, data: ProjectTemplateUpdate) =>
    mutation.mutateAsync({
      templateId: template.id,
      data,
      headers: { "If-Match": ifMatch(template.version) },
    });
}

/**
 * DELETE /project-templates/{id} (soft delete). If-Match is optional in the contract; it is sent
 * whenever the version is known so a template changed meanwhile answers 412 instead of vanishing.
 * Projects already created from it keep their tasks.
 */
export function useDeleteTemplate() {
  const queryClient = useQueryClient();
  const mutation = useDeleteProjectTemplateMutation({
    mutation: { onSuccess: () => invalidateTemplateLists(queryClient) },
  });
  return {
    remove: (template: { id: string; version?: number | undefined }) =>
      mutation.mutateAsync({
        templateId: template.id,
        ...(template.version !== undefined
          ? { headers: { "If-Match": ifMatch(template.version) } }
          : {}),
      }),
    isPending: mutation.isPending,
  };
}

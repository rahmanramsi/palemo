import { useQueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import {
  getGetProjectQueryKey,
  useCreateProject as useCreateProjectMutation,
  useDeleteProject as useDeleteProjectMutation,
  useSetProjectPeople as useSetProjectPeopleMutation,
  useUpdateProject as useUpdateProjectMutation,
} from "@/api/generated/endpoints/projects/projects";
import type { PersonAssignmentInput } from "@/api/generated/model/personAssignmentInput";
import type { ProjectCreate } from "@/api/generated/model/projectCreate";
import type { ProjectUpdate } from "@/api/generated/model/projectUpdate";
import { invalidateProjectLists, storeProject } from "@/features/projects/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { refreshScoresInBackground } from "@/shared/lib/score-cache";

type Versioned = { id: string; version: number };

export function useCreateProject() {
  const queryClient = useQueryClient();
  const mutation = useCreateProjectMutation({
    mutation: {
      onSuccess: (project) => storeProject(queryClient, project),
    },
  });
  return useIdempotentAction((data: ProjectCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
}

export function useUpdateProject() {
  const queryClient = useQueryClient();
  const mutation = useUpdateProjectMutation({
    mutation: { onSuccess: (project) => storeProject(queryClient, project) },
  });
  return {
    save: (project: Versioned, data: ProjectUpdate) =>
      mutation.mutateAsync({
        projectId: project.id,
        data,
        headers: { "If-Match": ifMatch(project.version) },
      }),
    isPending: mutation.isPending,
  };
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  const mutation = useDeleteProjectMutation({
    mutation: {
      onSuccess: () => {
        refreshScoresInBackground(queryClient);
        return invalidateProjectLists(queryClient);
      },
    },
  });
  return {
    remove: (project: Versioned) =>
      mutation.mutateAsync({
        projectId: project.id,
        headers: { "If-Match": ifMatch(project.version) },
      }),
    forget: (projectId: string) =>
      queryClient.removeQueries({ queryKey: getGetProjectQueryKey(projectId) }),
    isPending: mutation.isPending,
  };
}

export function useSetProjectPeople() {
  const queryClient = useQueryClient();
  const mutation = useSetProjectPeopleMutation({
    mutation: { onSuccess: (project) => storeProject(queryClient, project) },
  });
  return {
    save: (project: Versioned, people: PersonAssignmentInput[]) =>
      mutation.mutateAsync({
        projectId: project.id,
        data: { people },
        headers: { "If-Match": ifMatch(project.version) },
      }),
    isPending: mutation.isPending,
  };
}

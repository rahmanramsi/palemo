import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { createIdempotencyKey, ifMatch } from "@/api/client";
import {
  archiveDivision,
  unarchiveDivision,
  useCreateDivision as useCreateDivisionMutation,
  useCreateTeam as useCreateTeamMutation,
  useSetDivisionSupervisors as useSetDivisionSupervisorsMutation,
  useSetTeamMembers as useSetTeamMembersMutation,
  useUpdateDivision as useUpdateDivisionMutation,
  useUpdateTeam as useUpdateTeamMutation,
  useUpdateTenant,
} from "@/api/generated/endpoints/organization/organization";
import type { DivisionCreate } from "@/api/generated/model/divisionCreate";
import type { DivisionUpdate } from "@/api/generated/model/divisionUpdate";
import type { TeamCreate } from "@/api/generated/model/teamCreate";
import type { Tone } from "@/api/generated/model/tone";
import { getListPeopleQueryKey } from "@/api/generated/endpoints/users/users";
import { meQueryOptions } from "@/app/session";
import type { Tenant } from "@/api/generated/model/tenant";
import type { Division } from "@/api/generated/model/division";
import {
  refreshAfterArchiveChange,
  storeDivision,
  storeTeam,
  storeTenant,
} from "@/features/org/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

type Versioned = { id: string; version: number };

export function useCreateDivision() {
  const queryClient = useQueryClient();
  const mutation = useCreateDivisionMutation({
    mutation: { onSuccess: (division) => storeDivision(queryClient, division) },
  });
  return useIdempotentAction((data: DivisionCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
}

export function useUpdateDivision() {
  const queryClient = useQueryClient();
  const mutation = useUpdateDivisionMutation({
    mutation: { onSuccess: (division) => storeDivision(queryClient, division) },
  });
  return (division: Versioned, data: DivisionUpdate) =>
    mutation.mutateAsync({
      divisionId: division.id,
      data,
      headers: { "If-Match": ifMatch(division.version) },
    });
}

export function useSetDivisionSupervisors() {
  const queryClient = useQueryClient();
  const mutation = useSetDivisionSupervisorsMutation({
    mutation: { onSuccess: (division) => storeDivision(queryClient, division) },
  });
  return {
    save: (division: Versioned, userIds: string[]) =>
      mutation.mutateAsync({
        divisionId: division.id,
        data: { user_ids: userIds },
        headers: { "If-Match": ifMatch(division.version) },
      }),
    isPending: mutation.isPending,
  };
}

export async function archiveDivisionAction(
  queryClient: QueryClient,
  division: Versioned,
  idempotencyKey: string = createIdempotencyKey(),
): Promise<Division> {
  const archived = await archiveDivision(division.id, {
    "Idempotency-Key": idempotencyKey,
    "If-Match": ifMatch(division.version),
  });
  await refreshAfterArchiveChange(queryClient, archived);
  return archived;
}

export async function unarchiveDivisionAction(
  queryClient: QueryClient,
  division: Versioned,
  idempotencyKey: string = createIdempotencyKey(),
): Promise<Division> {
  const restored = await unarchiveDivision(division.id, {
    "Idempotency-Key": idempotencyKey,
    "If-Match": ifMatch(division.version),
  });
  await refreshAfterArchiveChange(queryClient, restored);
  return restored;
}

export function useCreateTeam() {
  const queryClient = useQueryClient();
  const mutation = useCreateTeamMutation({
    mutation: { onSuccess: (team) => storeTeam(queryClient, team) },
  });
  return useIdempotentAction((data: TeamCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
}

export function useRenameTeam() {
  const queryClient = useQueryClient();
  const mutation = useUpdateTeamMutation({
    mutation: { onSuccess: (team) => storeTeam(queryClient, team) },
  });
  return (team: Versioned, name: string) =>
    mutation.mutateAsync({
      teamId: team.id,
      data: { name },
      headers: { "If-Match": ifMatch(team.version) },
    });
}

export function useSetTeamMembers() {
  const queryClient = useQueryClient();
  const mutation = useSetTeamMembersMutation({
    mutation: {
      onSuccess: async (team) => {
        await Promise.all([
          storeTeam(queryClient, team),
          queryClient.invalidateQueries({ queryKey: getListPeopleQueryKey() }),
        ]);
      },
    },
  });
  return {
    save: (team: Versioned, userIds: string[]) =>
      mutation.mutateAsync({
        teamId: team.id,
        data: { user_ids: userIds },
        headers: { "If-Match": ifMatch(team.version) },
      }),
    isPending: mutation.isPending,
  };
}

export function useUpdateTenantTone() {
  const queryClient = useQueryClient();
  const mutation = useUpdateTenant({
    mutation: {
      onSuccess: async (tenant) => {
        storeTenant(queryClient, tenant);
        await queryClient.invalidateQueries({ queryKey: meQueryOptions.queryKey });
      },
    },
  });
  return {
    ...mutation,
    save: (tenant: Pick<Tenant, "version">, tone: Tone) =>
      mutation.mutateAsync({ data: { tone }, headers: { "If-Match": ifMatch(tenant.version) } }),
  };
}

export function useUpdateTenantTimeZone() {
  const queryClient = useQueryClient();
  const mutation = useUpdateTenant({
    mutation: {
      onSuccess: async (tenant) => {
        storeTenant(queryClient, tenant);
        await queryClient.invalidateQueries();
      },
    },
  });
  return {
    ...mutation,
    save: (tenant: Pick<Tenant, "version">, timezone: string) =>
      mutation.mutateAsync({
        data: { timezone },
        headers: { "If-Match": ifMatch(tenant.version) },
      }),
  };
}

export function useUpdateTenantAuditRetention() {
  const queryClient = useQueryClient();
  const mutation = useUpdateTenant({
    mutation: { onSuccess: (tenant) => storeTenant(queryClient, tenant) },
  });
  return {
    ...mutation,
    save: (tenant: Pick<Tenant, "version">, days: number) =>
      mutation.mutateAsync({
        data: { audit_retention_days: days },
        headers: { "If-Match": ifMatch(tenant.version) },
      }),
  };
}

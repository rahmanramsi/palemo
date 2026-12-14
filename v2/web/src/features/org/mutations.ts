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

/** POST /divisions with an Idempotency-Key tied to the payload (retries reuse it). */
export function useCreateDivision() {
  const queryClient = useQueryClient();
  const mutation = useCreateDivisionMutation({
    mutation: { onSuccess: (division) => storeDivision(queryClient, division) },
  });
  return useIdempotentAction((data: DivisionCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
}

/** PATCH /divisions/{id} (name, vision, mission) with If-Match from the record's version. */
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

/** PUT /divisions/{id}/supervisors (complete set) with If-Match from the division version. */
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

/**
 * POST /divisions/{id}/archive with If-Match from the division version and an Idempotency-Key
 * made once per user action (a retry of the same action resends it). Plain function, not a hook:
 * an "Undo" in a toast may run after the component that started it has unmounted.
 */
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

/**
 * POST /divisions/{id}/unarchive ("Restore", and "Undo" after archiving with the version the
 * archive response returned). Same headers and cache refresh as archiveDivisionAction.
 */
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

/** POST /teams with an Idempotency-Key. */
export function useCreateTeam() {
  const queryClient = useQueryClient();
  const mutation = useCreateTeamMutation({
    mutation: { onSuccess: (team) => storeTeam(queryClient, team) },
  });
  return useIdempotentAction((data: TeamCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
}

/** PATCH /teams/{id} (rename) with If-Match. */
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

/** PUT /teams/{id}/members (complete set) with If-Match. Team lists show member_count. */
export function useSetTeamMembers() {
  const queryClient = useQueryClient();
  const mutation = useSetTeamMembersMutation({
    mutation: {
      onSuccess: async (team) => {
        // Membership changes which divisions people belong to (`/people` division_ids).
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

/**
 * PATCH /tenant {tone} with `If-Match` from `Tenant.version`. On success the new tenant (new version)
 * is stored and `/me` is invalidated so the shell re-themes (Me.tone is the tenant tone, read-only
 * in /me).
 */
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

/**
 * PATCH /tenant {timezone} with `If-Match` from `Tenant.version` (only the changed field). The zone
 * drives every calendar rule on the server ("today", due filters, weeks, risk), so on success the
 * tenant is stored and every cached query is invalidated (active ones refetch, /me included).
 */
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

/**
 * PATCH /tenant {audit_retention_days} with `If-Match` from `Tenant.version` (only this field).
 * On success the new tenant (new version) is stored; nothing else depends on the value.
 */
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

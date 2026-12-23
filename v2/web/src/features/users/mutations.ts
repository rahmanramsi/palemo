import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import {
  getListDivisionsQueryKey,
  getListTeamsQueryKey,
} from "@/api/generated/endpoints/organization/organization";
import {
  getListPeopleQueryKey,
  useCreateUser as useCreateUserMutation,
  useRevokeUserSessions,
  useUpdateUser,
} from "@/api/generated/endpoints/users/users";
import type { User } from "@/api/generated/model/user";
import type { UserCreate } from "@/api/generated/model/userCreate";
import type { UserUpdate } from "@/api/generated/model/userUpdate";
import { storeUser } from "@/features/users/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

const membershipRoots = [
  getListDivisionsQueryKey()[0],
  getListTeamsQueryKey()[0],
  getListPeopleQueryKey()[0],
];

function invalidateMemberships(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey }) =>
      typeof queryKey[0] === "string" &&
      membershipRoots.some((root) => (queryKey[0] as string).startsWith(root)),
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  const mutation = useCreateUserMutation({
    mutation: {
      onSuccess: (user, { data }) => {
        if (data.team_ids?.length || data.memberships?.length) {
          void invalidateMemberships(queryClient);
        }
        return storeUser(queryClient, user);
      },
    },
  });
  const submit = useIdempotentAction((data: UserCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
  return { submit, isPending: mutation.isPending };
}

export function usePatchUser() {
  const queryClient = useQueryClient();
  const mutation = useUpdateUser({
    mutation: {
      onSuccess: (user, { data }) => {
        if (data.tenant_role !== undefined || data.status !== undefined) {
          void invalidateMemberships(queryClient);
        }
        return storeUser(queryClient, user);
      },
    },
  });
  const patch = (user: Pick<User, "id" | "version">, data: UserUpdate) =>
    mutation.mutateAsync({
      userId: user.id,
      data,
      headers: { "If-Match": ifMatch(user.version) },
    });
  return { patch, isPending: mutation.isPending, error: mutation.error, reset: mutation.reset };
}

export function useSignOutUserEverywhere() {
  const mutation = useRevokeUserSessions();
  return {
    signOut: (userId: string) => mutation.mutateAsync({ userId }),
    isPending: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  };
}

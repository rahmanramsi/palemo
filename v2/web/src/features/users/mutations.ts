import { useQueryClient } from "@tanstack/react-query";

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

/** Query-key roots whose data includes memberships (member/supervisor lists, counts, pickers). */
const membershipRoots = [
  getListDivisionsQueryKey()[0],
  getListTeamsQueryKey()[0],
  getListPeopleQueryKey()[0],
];

/**
 * POST /users with an Idempotency-Key tied to the payload (retries reuse it). With `team_ids` or
 * `division_ids` the new user also changes teams/divisions, so those lists and details refresh.
 */
export function useCreateUser() {
  const queryClient = useQueryClient();
  const mutation = useCreateUserMutation({
    mutation: {
      onSuccess: (user, { data }) => {
        if (data.team_ids?.length || data.division_ids?.length) {
          void queryClient.invalidateQueries({
            predicate: ({ queryKey }) =>
              typeof queryKey[0] === "string" &&
              membershipRoots.some((root) => (queryKey[0] as string).startsWith(root)),
          });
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

/**
 * PATCH /users/{id} with `If-Match` from the record's version. 412 means someone else changed the
 * user: the caller refetches (fetchLatestUser) and retries with the new version.
 */
export function usePatchUser() {
  const queryClient = useQueryClient();
  const mutation = useUpdateUser({
    mutation: { onSuccess: (user) => storeUser(queryClient, user) },
  });
  const patch = (user: Pick<User, "id" | "version">, data: UserUpdate) =>
    mutation.mutateAsync({
      userId: user.id,
      data,
      headers: { "If-Match": ifMatch(user.version) },
    });
  return { patch, isPending: mutation.isPending, error: mutation.error, reset: mutation.reset };
}

/** DELETE /users/{id}/sessions: idempotent by contract, so no Idempotency-Key header exists. */
export function useSignOutUserEverywhere() {
  // No cached query holds sessions, so nothing to invalidate.
  const mutation = useRevokeUserSessions();
  return {
    signOut: (userId: string) => mutation.mutateAsync({ userId }),
    isPending: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  };
}

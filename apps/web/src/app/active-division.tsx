import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createLink, type LinkComponent } from "@tanstack/react-router";
import { forwardRef, type AnchorHTMLAttributes, type MouseEvent } from "react";

import { updateMe } from "@/api/me-session";
import { meQueryOptions, useSession } from "@/app/session";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { clearListSearches } from "@/shared/lib/list-memory-store";

export function useActiveDivisionId(): string | null {
  return useSession().me?.active_division_id ?? null;
}

export function dropDivisionQueries(queryClient: QueryClient, divisionId: string): void {
  queryClient.removeQueries({
    predicate: (query) => query.queryHash.includes(divisionId),
  });
}

export function useSwitchActiveDivision() {
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  const mutation = useMutation({
    mutationFn: (divisionId: string) => updateMe({ active_division_id: divisionId }),
    onMutate: async (divisionId) => {
      await queryClient.cancelQueries(meQueryOptions);
      const before = queryClient.getQueryData(meQueryOptions.queryKey);
      const previous = before?.active_division_id ?? null;
      if (before) {
        queryClient.setQueryData(meQueryOptions.queryKey, {
          ...before,
          active_division_id: divisionId,
          pending_reviews_count: 0,
        });
      }
      if (previous && previous !== divisionId) {
        dropDivisionQueries(queryClient, previous);
        clearListSearches();
      }
      return { before };
    },
    onSuccess: async (me, divisionId) => {
      await queryClient.cancelQueries(meQueryOptions);
      const current = queryClient.getQueryData(meQueryOptions.queryKey)?.active_division_id;
      if (current === divisionId) queryClient.setQueryData(meQueryOptions.queryKey, me);
    },
    onError: (error, divisionId, context) => {
      const current = queryClient.getQueryData(meQueryOptions.queryKey)?.active_division_id;
      if (context?.before && current === divisionId) {
        dropDivisionQueries(queryClient, divisionId);
        queryClient.setQueryData(meQueryOptions.queryKey, context.before);
      }
      showError(error, () => queryClient.invalidateQueries(meQueryOptions));
    },
  });
  return {
    switchTo: (divisionId: string) => mutation.mutate(divisionId),
    isPending: mutation.isPending,
  };
}

export function useSwitchingClick(divisionId: string | undefined) {
  const activeId = useActiveDivisionId();
  const switcher = useSwitchActiveDivision();
  return (e: MouseEvent<HTMLAnchorElement>) => {
    const plain = e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
    if (plain && divisionId && divisionId !== activeId) switcher.switchTo(divisionId);
  };
}

type SwitchingAnchorProps = AnchorHTMLAttributes<HTMLAnchorElement> & { divisionId: string };

const SwitchingAnchor = forwardRef<HTMLAnchorElement, SwitchingAnchorProps>(
  function SwitchingAnchor({ divisionId, onClick, ...props }, ref) {
    const switching = useSwitchingClick(divisionId);
    return (
      <a
        ref={ref}
        {...props}
        onClick={(e) => {
          switching(e);
          onClick?.(e);
        }}
      />
    );
  },
);

const CreatedDivisionLink = createLink(SwitchingAnchor);

export const ActiveDivisionLink: LinkComponent<typeof SwitchingAnchor> = (props) => (
  <CreatedDivisionLink {...props} />
);

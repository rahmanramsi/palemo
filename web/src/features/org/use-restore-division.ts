import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";

import { isConflictError, isProblem } from "@/api/client";
import type { Division } from "@/api/generated/model/division";
import { toast } from "@/components/ui/toast-manager";
import { unarchiveDivisionAction } from "@/features/org/mutations";
import {
  fetchLatestDivision,
  invalidateDivisionLists,
  refreshAfterArchiveChange,
} from "@/features/org/queries";
import { useActionErrorToast } from "@/shared/async/action-error-toast";

type Target = Pick<Division, "id" | "name" | "version">;

export function useRestoreDivision() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();

  return async (division: Target, idempotencyKey?: string): Promise<boolean> => {
    const name = division.name;
    const done = t`${name} restored`;
    const alreadyActive = t`${name} is already active`;
    const latest = () =>
      fetchLatestDivision(queryClient, division.id).then(
        (d) => d,
        () => null,
      );
    try {
      await unarchiveDivisionAction(queryClient, division, idempotencyKey);
      toast.add({ type: "success", title: done });
      return true;
    } catch (e) {
      const notArchived = isProblem(e, "division_not_archived", 409);
      if (notArchived || isConflictError(e)) {
        const current = await latest();
        if (current !== null && current.archived_at === null) {
          await refreshAfterArchiveChange(queryClient, current);
          toast.add({ type: "info", title: alreadyActive });
          return false;
        }
        void invalidateDivisionLists(queryClient);
        if (notArchived) {
          toast.add({ type: "info", title: alreadyActive });
          return false;
        }
      }
      showError(e, () => invalidateDivisionLists(queryClient));
      return false;
    }
  };
}

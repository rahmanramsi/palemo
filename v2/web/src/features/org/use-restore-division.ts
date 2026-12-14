// "Restore" of an archived division (row action on Organization › Divisions, and the "Undo" of the
// archive toast). POST /divisions/{id}/unarchive with If-Match + Idempotency-Key, then the cache
// refresh of refreshAfterArchiveChange. Errors: 409 `division_not_archived` (restored elsewhere)
// and 412 when the latest record is already active (restored elsewhere, ARCH-7) refresh the cache
// with that record and say "{name} is already active"; any other 412 refreshes the lists at once
// (the row gets the current version) and says so with "Reload"; anything else shows the API
// problem message.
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

/**
 * Returns `restore(division, idempotencyKey?)`. The closure only uses module functions and values
 * captured at render, so it still works from a toast after the caller unmounted. Resolves `true`
 * on success, `false` once the error was shown.
 */
export function useRestoreDivision() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();

  return async (division: Target, idempotencyKey?: string): Promise<boolean> => {
    const name = division.name;
    const done = t`${name} restored`;
    const alreadyActive = t`${name} is already active`;
    // The latest record, or null when it couldn't be loaded.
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

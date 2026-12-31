import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import { useDeleteKpiCheckin } from "@/api/generated/endpoints/kpis/kpis";
import { toast } from "@/components/ui/toast-manager";
import { undoEntries, type SavedEntry } from "@/features/my-kpis/save-entries";
import { invalidateAfterCheckins } from "@/features/objectives/checkins";
import { useActionErrorToast } from "@/shared/async/action-error-toast";

export function useSavedToast() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const remove = useDeleteKpiCheckin();
  const showError = useActionErrorToast();
  const undo = async (saved: readonly SavedEntry[]) => {
    const failure = await undoEntries(saved, (checkin) =>
      remove.mutateAsync({
        kpiId: checkin.kpi_id,
        checkinId: checkin.id,
        headers: { "If-Match": ifMatch(checkin.version) },
      }),
    );
    const refresh = () =>
      invalidateAfterCheckins(
        queryClient,
        saved.map(({ target }) => target.kpi),
      );
    await refresh().catch(() => undefined);
    if (failure) showError(failure.error, refresh);
  };
  return (saved: readonly SavedEntry[]) => {
    const count = saved.length;
    toast.add({
      type: "success",
      title: plural(count, { one: "# actual saved", other: "# actuals saved" }),
      actionProps: { children: t`Undo`, onClick: () => void undo(saved) },
    });
  };
}

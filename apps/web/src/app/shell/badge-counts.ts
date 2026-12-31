import { useSession } from "@/app/session";
import { useInboxUnread, useOtherDivisionsWithUnread } from "@/app/shell/inbox-unread";
import {
  anythingWaiting,
  hasMenuItem,
  type BadgeCounts,
  type ShellViewer,
} from "@/app/shell/shell-model";
import { useActualsToFill } from "@/features/my-kpis/actuals-to-fill";

export function useBadgeCounts(viewer: ShellViewer | null): BadgeCounts {
  const { me } = useSession();
  const inbox = useInboxUnread();
  const actuals = useActualsToFill({
    enabled: viewer !== null && hasMenuItem(viewer, "my-kpis"),
  });
  return {
    pendingReviews: me?.pending_reviews_count ?? 0,
    inboxUnread: inbox.count,
    actualsToFill: actuals.count,
  };
}

export function useAnythingWaiting(viewer: ShellViewer | null): boolean {
  const counts = useBadgeCounts(viewer);
  const elsewhere = useOtherDivisionsWithUnread();
  return anythingWaiting(counts) || elsewhere.length > 0;
}

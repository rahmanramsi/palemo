import { useSession } from "@/app/session";
import { useInboxUnread } from "@/app/shell/inbox-unread";
import { hasRailItem, type BadgeCounts, type ShellViewer } from "@/app/shell/shell-model";
import { useActualsToFill } from "@/features/my-kpis/actuals-to-fill";

export function useBadgeCounts(viewer: ShellViewer | null): BadgeCounts {
  const { me } = useSession();
  const inbox = useInboxUnread();
  const actuals = useActualsToFill({
    enabled: viewer !== null && hasRailItem(viewer, "my-kpis"),
  });
  return {
    pendingReviews: me?.pending_reviews_count ?? 0,
    inboxUnread: inbox.count,
    actualsToFill: actuals.count,
  };
}

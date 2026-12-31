import { plural } from "@lingui/core/macro";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { getUnreadCount, unreadCountQueryKey } from "@/api/me-unread-count";
import { useActiveDivisionId } from "@/app/active-division";

const UNREAD_STALE_MS = 60_000;
const ANNOUNCE_MIN_INTERVAL_MS = 60_000;
const UNREAD_DISPLAY_MAX = 99;

function unreadBadgeText(count: number, capped: boolean): string {
  return capped || count > UNREAD_DISPLAY_MAX ? `${UNREAD_DISPLAY_MAX}+` : String(count);
}

function useUnreadCount() {
  const divisionId = useActiveDivisionId() ?? "";
  const params = { division_id: divisionId };
  return useQuery({
    queryKey: unreadCountQueryKey(params),
    queryFn: ({ signal }) => getUnreadCount(params, signal),
    staleTime: UNREAD_STALE_MS,
    enabled: Boolean(divisionId),
  });
}

export function useInboxUnread(): { count: number; text: string | null } {
  const query = useUnreadCount();
  const count = query.data?.count ?? 0;
  return {
    count,
    text: count > 0 ? unreadBadgeText(count, query.data?.capped ?? false) : null,
  };
}

const NO_DIVISIONS: readonly string[] = [];

export type WaitingElsewhere = { unread: readonly string[]; reviews: readonly string[] };

export function useWaitingElsewhere(): WaitingElsewhere {
  const { data } = useUnreadCount();
  return {
    unread: data?.other_division_ids ?? NO_DIVISIONS,
    reviews: data?.review_division_ids ?? NO_DIVISIONS,
  };
}

export function InboxAnnouncer() {
  const query = useUnreadCount();
  const count = query.data?.count ?? 0;
  const previous = useRef<number | null>(null);
  const lastAnnounced = useRef(0);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    if (query.data === undefined) return;
    const before = previous.current;
    previous.current = count;
    if (before === null || count <= before) return;
    const now = Date.now();
    if (now - lastAnnounced.current < ANNOUNCE_MIN_INTERVAL_MS) return;
    lastAnnounced.current = now;
    const added = count - before;
    setAnnouncement(plural(added, { one: "# new notification", other: "# new notifications" }));
  }, [count, query.data]);

  return (
    <span role="status" aria-live="polite" className="sr-only">
      {announcement}
    </span>
  );
}

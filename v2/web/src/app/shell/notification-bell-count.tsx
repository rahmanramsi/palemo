import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";

import { useGetMyUnreadNotificationCount } from "@/api/generated/endpoints/me/me";
import { unreadBadgeText } from "@/features/collaboration/labels";

const ANNOUNCE_MIN_INTERVAL_MS = 60_000;

function useUnreadCount() {
  return useGetMyUnreadNotificationCount(undefined, { query: { staleTime: 60_000 } });
}

export function BellCount({ placement }: { placement: "bar" | "sidebar" }) {
  const { t } = useLingui();
  const query = useUnreadCount();
  const count = query.data?.count ?? 0;
  const text = unreadBadgeText(count, query.data?.capped ?? false);
  if (count <= 0) return null;
  return (
    <span
      data-slot="notification-count"
      className={cn(
        "absolute grid h-5 min-w-5 place-items-center rounded-full px-1 font-numeric text-xs/none font-bold",
        placement === "bar"
          ? "-end-1 -top-1 bg-primary text-primary-foreground"
          : "end-3 top-1/2 -translate-y-1/2 bg-sidebar-active-foreground text-sidebar md:max-lg:end-0.5 md:max-lg:top-0.5 md:max-lg:translate-y-0",
      )}
    >
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">
        {", "}
        {t`${text} unread`}
      </span>
    </span>
  );
}

export function BellAnnouncer() {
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

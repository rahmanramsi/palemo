import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { useEffect, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

const NOTICE_VISIBLE_MS = 5000;

interface Notice {
  key: number;
  label: string;
  reopen: () => void;
}

let notice: Notice | null = null;
let noticeCount = 0;
const listeners = new Set<() => void>();

function publish(next: Notice | null) {
  notice = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function showEvictionNotice(label: string, reopen: () => void) {
  publish({ key: ++noticeCount, label, reopen });
}

export function dismissEvictionNotice() {
  if (notice) publish(null);
}

export function EvictionNotice({ className }: { className?: string }) {
  const { t } = useLingui();
  const current = useSyncExternalStore(subscribe, () => notice);
  const [heldKey, setHeldKey] = useState<number | null>(null);
  const held = current !== null && heldKey === current.key;
  useEffect(() => {
    if (!current || held) return;
    const timer = setTimeout(dismissEvictionNotice, NOTICE_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [current, held]);
  useEffect(() => () => dismissEvictionNotice(), []);
  const label = current?.label ?? "";
  return (
    <div
      role="status"
      data-slot="tab-eviction-notice"
      className={cn("pointer-events-none absolute inset-y-0 end-0 flex items-center", className)}
    >
      {current ? (
        <div
          key={current.key}
          onPointerEnter={() => setHeldKey(current.key)}
          onPointerLeave={() => setHeldKey(null)}
          onFocus={() => setHeldKey(current.key)}
          onBlur={() => setHeldKey(null)}
          className="pointer-events-auto flex h-9 max-w-full min-w-0 items-center gap-2 rounded-lg border bg-popover ps-3 pe-1 text-sm text-popover-foreground shadow-md"
        >
          <span className="min-w-0 truncate" title={label}>
            {t`${label} closed`}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t`Reopen ${label}`}
            onClick={() => {
              const reopen = current.reopen;
              setHeldKey(null);
              dismissEvictionNotice();
              reopen();
            }}
            className="shrink-0"
          >
            {t`Reopen`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

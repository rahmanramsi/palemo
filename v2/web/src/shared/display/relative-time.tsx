import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useSyncExternalStore } from "react";

import { PopoverContent } from "@/components/ui/popover";
import { useFormat } from "@/shared/lib/format";
import { relativeAge, type RelativeAge } from "@/shared/lib/relative-age";
import { cn } from "@/shared/lib/utils";

const TICK_MS = 30_000;
const listeners = new Set<() => void>();
let now = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;

function tick() {
  now = Date.now();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    now = Date.now();
    timer = setInterval(tick, TICK_MS);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

function getNow() {
  if (timer === undefined && Date.now() - now > TICK_MS) now = Date.now();
  return now;
}

function useRelativeAgeText(): (age: RelativeAge) => string {
  const { t } = useLingui();
  return (age) => {
    switch (age.kind) {
      case "just_now":
        return t`just now`;
      case "minutes":
        return plural(age.count, { one: "# minute ago", other: "# minutes ago" });
      case "hours":
        return plural(age.count, { one: "# hour ago", other: "# hours ago" });
      case "yesterday":
        return t`yesterday`;
      case "days":
        return plural(age.count, { one: "# day ago", other: "# days ago" });
      case "date":
        return age.text;
    }
  };
}

export function RelativeTime({ timestamp, className }: { timestamp: string; className?: string }) {
  const format = useFormat();
  const ageText = useRelativeAgeText();
  const current = useSyncExternalStore(subscribe, getNow);
  const exact = format.dateTime(timestamp, { zoneName: true });
  const age = relativeAge(format.locale, timestamp, current, format.timeZone);
  const relative = age ? ageText(age) : timestamp;
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger
        openOnHover
        delay={300}
        className={cn(
          "inline-flex min-h-6 cursor-default items-center rounded-sm whitespace-nowrap underline decoration-dotted underline-offset-4",
          className,
        )}
        aria-label={`${relative}, ${exact}`}
      >
        <time dateTime={timestamp}>{relative}</time>
      </PopoverPrimitive.Trigger>
      <PopoverContent side="top" className="w-auto p-2 text-xs">
        <span className="font-numeric tabular-nums">{exact}</span>
      </PopoverContent>
    </PopoverPrimitive.Root>
  );
}

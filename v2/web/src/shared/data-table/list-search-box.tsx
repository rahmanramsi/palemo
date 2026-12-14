// List search box: debounced into `?q=` with replace (typing doesn't flood history). The URL value
// is the source of truth; Clear filters / Back update the box. Generic version of the users search.
import { useLingui } from "@lingui/react/macro";
import { SearchIcon } from "lucide-react";
import { useEffect, useEffectEvent, useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { HelpPopover } from "@/shared/display/help-popover";
import { SEARCH_DEBOUNCE_MS } from "@/shared/lib/use-debounced-value";

export function ListSearchBox({
  q,
  placeholder,
  maxLength = 100,
  hint,
  className,
}: {
  /** Current `?q=` from the route's search. */
  q: string | undefined;
  placeholder?: string;
  /** Contract limit of the operation's `q` parameter. */
  maxLength?: number;
  /**
   * Query-syntax help: behind a "?" popover next to the label (W-5; tap + keyboard, fixed size, no
   * layout shift) and read by screen readers with the field (aria-describedby). One rule per
   * entry, each on its own line (no stacked middle dots, W-22).
   */
  hint?: readonly string[];
  className?: string;
}) {
  const { t } = useLingui();
  const id = useId();
  const hintId = useId();
  const list = useListSearch();
  const [draft, setDraft] = useState(q ?? "");
  const [syncedQ, setSyncedQ] = useState(q);

  if (q !== syncedQ) {
    setSyncedQ(q);
    if ((draft.trim() || undefined) !== q) setDraft(q ?? "");
  }

  const next = draft.trim().slice(0, maxLength) || undefined;
  const commit = useEffectEvent((value: string | undefined) =>
    list.setFilters({ q: value }, { replace: true }),
  );
  useEffect(() => {
    if (next === q) return;
    const timer = window.setTimeout(() => commit(next), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [next, q]);

  return (
    <div className={className ?? "grid gap-1.5"}>
      {hint ? (
        // -my-1: the 24 px "?" button does not make this label row taller than its neighbours'.
        <div className="flex items-center gap-1">
          <Label htmlFor={id}>{t`Search`}</Label>
          <HelpPopover label={t`Search`} className="-my-1">
            <ul className="grid gap-1">
              {hint.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </HelpPopover>
        </div>
      ) : (
        <Label htmlFor={id}>{t`Search`}</Label>
      )}
      <div className="relative">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id={id}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={maxLength}
          placeholder={placeholder}
          aria-describedby={hint ? hintId : undefined}
          className="pl-8"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      </div>
      {hint ? (
        <p id={hintId} className="sr-only">
          {hint.map((line) => `${line}.`).join(" ")}
        </p>
      ) : null}
    </div>
  );
}

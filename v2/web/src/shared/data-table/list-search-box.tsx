import { useLingui } from "@lingui/react/macro";
import { SearchIcon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { HelpPopover } from "@/shared/display/help-popover";
import { SEARCH_DEBOUNCE_MS } from "@/shared/lib/use-debounced-value";
import { cn } from "@/shared/lib/utils";

export function ListSearchBox({
  q,
  placeholder,
  maxLength = 100,
  hint,
  className,
  autoFocus = false,
  onFocus,
  onClose,
}: {
  q: string | undefined;
  placeholder?: string;
  maxLength?: number;
  hint?: readonly string[];
  className?: string;
  autoFocus?: boolean;
  onFocus?: () => void;
  onClose?: () => void;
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
      <Label htmlFor={id} className="sr-only">
        {t`Search`}
      </Label>
      <div className="flex min-w-0 items-center gap-1">
        <div className="relative min-w-0 flex-1">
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
            className={cn("pl-8", onClose && "pr-11 [&::-webkit-search-cancel-button]:hidden")}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoFocus={autoFocus}
            onFocus={onFocus}
            onKeyDown={(e) => {
              if (!onClose || e.key !== "Escape") return;
              e.preventDefault();
              onClose();
            }}
          />
          {onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t`Close search`}
              className="absolute end-0 top-1/2 -translate-y-1/2"
              onClick={onClose}
            >
              <XIcon aria-hidden="true" />
            </Button>
          ) : null}
        </div>
        {hint ? (
          <HelpPopover label={t`Search`}>
            <ul className="grid gap-1">
              {hint.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </HelpPopover>
        ) : null}
      </div>
      {hint ? (
        <p id={hintId} className="sr-only">
          {hint.map((line) => `${line}.`).join(" ")}
        </p>
      ) : null}
    </div>
  );
}

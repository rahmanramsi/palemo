import { useLingui } from "@lingui/react/macro";
import { SlidersHorizontalIcon, XIcon } from "lucide-react";
import {
  Children,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { inlineFilterCount } from "@/shared/data-table/filter-layout";
import { revealOnOpen } from "@/shared/lib/motion";
import { cn } from "@/shared/lib/utils";
import { MD_QUERY, useMediaQuery } from "@/shared/overlays/use-media-query";

const focusableSelector =
  "button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])";

export function CollapsibleFilters({
  label,
  search,
  activeCount,
  moreActiveCount,
  primary,
  onClearAll,
  className,
  children,
}: {
  label: string;
  search?: ReactNode;
  activeCount: number;
  moreActiveCount?: number;
  primary?: number;
  onClearAll?: () => void;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  const desktop = useMediaQuery(MD_QUERY);
  const fields = Children.toArray(children);
  const inline = inlineFilterCount({ fields: fields.length, hasSearch: Boolean(search), primary });

  if (desktop && inline < fields.length) {
    return (
      <DesktopFilters
        label={label}
        search={search}
        inline={fields.slice(0, inline)}
        more={fields.slice(inline)}
        activeCount={activeCount}
        moreActiveCount={moreActiveCount ?? activeCount}
        onClearAll={onClearAll}
        expanded={expanded}
        setExpanded={setExpanded}
        className={className}
      />
    );
  }

  return (
    <div role="search" aria-label={label} className={cn("grid items-start gap-3", className)}>
      <div className="flex items-end gap-2 md:contents">
        {search ? <div className="grid min-w-0 flex-1 md:contents">{search}</div> : null}
        <Button
          type="button"
          variant="outline"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((v) => !v)}
          className="shrink-0 pointer-coarse:h-11 md:hidden"
        >
          <SlidersHorizontalIcon aria-hidden="true" data-icon="inline-start" />
          {activeCount > 0 ? t`Filters (${activeCount})` : t`Filters`}
        </Button>
      </div>
      <div
        id={panelId}
        className={cn(
          expanded ? ["grid items-start gap-3 sm:grid-cols-2", revealOnOpen] : "hidden",
          "md:contents",
        )}
      >
        {children}
      </div>
    </div>
  );
}

function DesktopFilters({
  label,
  search,
  inline,
  more,
  activeCount,
  moreActiveCount,
  onClearAll,
  expanded,
  setExpanded,
  className,
}: {
  label: string;
  search: ReactNode;
  inline: ReactNode[];
  more: ReactNode[];
  activeCount: number;
  moreActiveCount: number;
  onClearAll: (() => void) | undefined;
  expanded: boolean;
  setExpanded: (next: boolean) => void;
  className: string | undefined;
}) {
  const { t } = useLingui();
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const focusPanel = useRef(false);

  useEffect(() => {
    if (!expanded || !focusPanel.current) return;
    focusPanel.current = false;
    panelRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus();
  }, [expanded]);

  const toggle = () => {
    focusPanel.current = !expanded;
    setExpanded(!expanded);
  };

  const closeOnEscape = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (!(e.target instanceof Node) || !panelRef.current?.contains(e.target)) return;
    e.preventDefault();
    setExpanded(false);
    buttonRef.current?.focus();
  };

  return (
    <div role="search" aria-label={label} className={cn("grid items-start gap-3", className)}>
      <div className="col-span-full grid gap-3">
        <div className="flex flex-wrap items-end gap-3">
          {search ? (
            <div className="grid min-w-56 flex-1 basis-64 lg:max-w-md">{search}</div>
          ) : null}
          {inline.map((field, i) => (
            <div key={i} className="grid w-52 min-w-0">
              {field}
            </div>
          ))}
          <Button
            ref={buttonRef}
            type="button"
            variant="outline"
            aria-expanded={expanded}
            aria-controls={panelId}
            aria-label={moreActiveCount > 0 ? t`Filters, ${moreActiveCount} active` : undefined}
            onClick={toggle}
            className="shrink-0"
          >
            <SlidersHorizontalIcon aria-hidden="true" data-icon="inline-start" />
            {t`Filters`}
            {moreActiveCount > 0 ? (
              <Badge variant="secondary" className="font-numeric tabular-nums">
                {moreActiveCount}
              </Badge>
            ) : null}
          </Button>
          {onClearAll && activeCount > 0 ? (
            <Button
              type="button"
              variant="ghost"
              className="shrink-0"
              onClick={() => {
                onClearAll();
                buttonRef.current?.focus();
              }}
            >
              <XIcon aria-hidden="true" data-icon="inline-start" />
              {t`Clear filters`}
            </Button>
          ) : null}
        </div>
        <div
          ref={panelRef}
          id={panelId}
          onKeyDown={closeOnEscape}
          className={cn(
            expanded
              ? ["grid items-start gap-3 md:grid-cols-2 lg:grid-cols-4", revealOnOpen]
              : "hidden",
          )}
        >
          {more}
        </div>
      </div>
    </div>
  );
}

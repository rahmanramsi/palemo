import { Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { initialsOf } from "@/shared/lib/initials";
import { isPlainClick } from "@/shared/lib/plain-click";
import { cn } from "@/shared/lib/utils";
import { useListRow } from "@/shared/list-reader/context";
import { findReaderFocus } from "@/shared/list-reader/dom";
import { openedFromList, steppedInReader } from "@/shared/list-reader/history-state";
import { wantFocus } from "@/shared/list-reader/list-memory";

const rowBodyClass =
  "flex min-h-15 min-w-0 flex-1 items-center gap-[0.6875rem] rounded-lg px-2.5 py-[0.5625rem] text-start max-md:min-h-16.5 max-md:rounded-none max-md:px-4 max-md:py-2.5";

export function RowAvatar({ name }: { name: string }) {
  return (
    <Avatar aria-hidden="true" className="size-8.5">
      <AvatarFallback className="text-[0.78125rem] font-semibold text-foreground">
        {initialsOf(name)}
      </AvatarFallback>
    </Avatar>
  );
}

export function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-8.5 shrink-0 place-items-center rounded-full text-muted-foreground inset-ring-[1.5px] inset-ring-border"
    >
      <Icon className="size-4" />
    </span>
  );
}

export interface ListRowContent {
  lead?: ReactNode;
  title: ReactNode;
  time?: ReactNode;
  unread?: boolean | undefined;
  tag?: ReactNode;
  snippet?: ReactNode;
  state?: ReactNode;
  stateTone?: "late" | undefined;
}

export function ListRowLines({
  lead,
  title,
  time,
  unread,
  tag,
  snippet,
  state,
  stateTone,
}: ListRowContent) {
  const hasSecondLine = Boolean(tag || snippet || state);
  return (
    <>
      {lead}
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
          <span className="line-clamp-2 min-w-0 flex-[1_1_5rem] text-sm/5 font-medium [overflow-wrap:anywhere]">
            {title}
          </span>
          {time || unread !== undefined ? (
            <span className="inline-flex max-w-full shrink-0 items-center gap-1.5 text-end text-[0.8125rem]/5 text-muted-foreground tabular-nums">
              {unread === undefined ? null : (
                <span
                  className={cn("size-2 shrink-0 rounded-full bg-mark", !unread && "invisible")}
                >
                  {unread ? (
                    <span className="sr-only">
                      <Trans>Unread</Trans>
                    </span>
                  ) : null}
                </span>
              )}
              {time}
            </span>
          ) : null}
        </span>
        {hasSecondLine ? (
          <span className="flex min-h-5 min-w-0 items-baseline gap-2.5 text-[0.8125rem]/5 text-muted-foreground">
            <span className="min-w-0 flex-1 truncate">
              {tag ? <span className="me-1.5 font-semibold text-foreground">{tag}</span> : null}
              {snippet}
            </span>
            {state ? (
              <span
                className={cn(
                  "max-w-[55%] shrink-0 text-end tabular-nums",
                  stateTone === "late" && "font-semibold text-status-late",
                )}
              >
                {state}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
    </>
  );
}

export function ListRowLink({ children, className }: { children: ReactNode; className?: string }) {
  const { rowKey, link, selected, tabStop, replace, single } = useListRow();
  if (!link)
    return (
      <div data-list-row="" className={cn(rowBodyClass, className)}>
        {children}
      </div>
    );
  return (
    <Link
      {...link}
      replace={replace}
      state={replace ? steppedInReader : openedFromList}
      resetScroll={false}
      preload={false}
      draggable={false}
      data-list-key={rowKey}
      aria-current={selected ? "true" : undefined}
      tabIndex={tabStop ? 0 : -1}
      onClick={(event) => {
        if (!isPlainClick(event)) return;
        const byKeyboard = event.detail === 0;
        if (selected) {
          event.preventDefault();
          if (byKeyboard)
            findReaderFocus(event.currentTarget.closest("[data-list-reader]"))?.focus();
          return;
        }
        wantFocus(rowKey, single || byKeyboard ? "reader" : "row");
      }}
      className={cn(
        rowBodyClass,
        "select-none focus-visible:-outline-offset-2 max-md:active:bg-muted",
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function ListRow({
  action,
  className,
  ...content
}: ListRowContent & {
  action?: (props: { tabIndex: 0 | -1 }) => ReactNode;
  className?: string;
}) {
  const { selected, tabStop, single } = useListRow();
  return (
    <li
      data-selected={selected || undefined}
      className={cn(
        "group/list-row relative flex items-center rounded-lg max-md:rounded-none",
        selected && !single ? "bg-selected" : "pointer-fine:hover:bg-card",
        className,
      )}
    >
      <ListRowLink {...(action ? { className: "pe-0 max-md:pe-0" } : {})}>
        <ListRowLines {...content} />
      </ListRowLink>
      {action ? (
        <span className="mx-1 flex shrink-0 items-center max-md:mx-0.5">
          {action({ tabIndex: tabStop || single ? 0 : -1 })}
        </span>
      ) : null}
    </li>
  );
}

export function ListRowSkeleton({ lead = true }: { lead?: boolean }) {
  return (
    <div aria-hidden="true" className={rowBodyClass}>
      {lead ? <SkeletonBlock className="size-8.5 shrink-0 rounded-full" /> : null}
      <span className="grid flex-1 gap-2">
        <SkeletonBlock className="h-3.5 w-3/4 rounded-md" />
        <SkeletonBlock className="h-3 w-1/2 rounded-md" />
      </span>
    </div>
  );
}

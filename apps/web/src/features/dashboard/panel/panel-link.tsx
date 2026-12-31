import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { usePanel } from "@/features/dashboard/panel/panel-context";
import { panelRefText, type PanelRef } from "@/features/dashboard/panel/panel-ref";
import { isPlainClick } from "@/shared/lib/plain-click";
import { cn } from "@/shared/lib/utils";

export const panelRowsClass = "[&_tr:has([data-current])]:bg-selected";

export function PanelLink({
  record,
  onIntent,
  className,
  children,
}: {
  record: PanelRef;
  onIntent?: () => void;
  className?: string;
  children: ReactNode;
}) {
  const panel = usePanel();
  const text = panelRefText(record);
  const current = panel?.root === text;
  return (
    <Link
      to="."
      search={((prev: Record<string, unknown>) => ({ ...prev, show: text })) as never}
      resetScroll={false}
      data-panel-row={text}
      data-current={current ? "" : undefined}
      aria-current={current ? "true" : undefined}
      onMouseEnter={onIntent}
      onFocus={onIntent}
      onClick={(event) => {
        if (!panel || !isPlainClick(event)) return;
        event.preventDefault();
        panel.open(record);
      }}
      className={cn(
        "font-medium [overflow-wrap:anywhere] outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring",
        className,
      )}
    >
      {children}
    </Link>
  );
}

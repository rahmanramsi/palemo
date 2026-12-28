import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useEffect, useRef } from "react";

import type { InsertGroup, InsertItem } from "@/features/tasks/description/insert-items";
import { cn } from "@/shared/lib/utils";

export const optionId = (menuId: string, itemId: string) => `${menuId}-${itemId}`;

export function InsertMenu({
  id,
  groups,
  active,
  onActive,
  onPick,
}: {
  id: string;
  groups: readonly InsertGroup[];
  active: string | undefined;
  onActive: (id: string) => void;
  onPick: (item: InsertItem) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div
      ref={ref}
      id={id}
      role="listbox"
      aria-label={t`Insert`}
      data-description-insert-menu=""
      className="max-h-72 w-60 overflow-y-auto overscroll-contain rounded-xl bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
    >
      {groups.length === 0 ? (
        <p className="px-2 py-1.5 text-sm text-muted-foreground">{t`No matches`}</p>
      ) : null}
      {groups.map((group) => (
        <div key={group.id} role="group" aria-labelledby={optionId(id, group.id)}>
          <p
            id={optionId(id, group.id)}
            className="px-2 py-1 text-xs font-medium text-muted-foreground"
          >
            {i18n._(group.label)}
          </p>
          {group.items.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                id={optionId(id, item.id)}
                role="option"
                aria-selected={item.id === active}
                className={cn(
                  "flex min-h-8 cursor-default items-center gap-2 rounded-md px-2 text-sm select-none pointer-coarse:min-h-11",
                  item.id === active && "bg-accent text-accent-foreground",
                )}
                onPointerMove={() => {
                  if (item.id !== active) onActive(item.id);
                }}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPick(item)}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                {i18n._(item.label)}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

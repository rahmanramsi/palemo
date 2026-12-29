import { useLingui } from "@lingui/react/macro";
import { MoreHorizontalIcon, type LucideIcon } from "lucide-react";
import type { ReactNode, RefObject } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";

interface DetailActionBase {
  id: string;
  label: string;
  icon: LucideIcon;
  destructive?: boolean;
  disabledReason?: string | undefined;
}

export type DetailAction = DetailActionBase &
  (
    | { onSelect: () => void; checked?: boolean; submenu?: never }
    | { submenu: ReactNode; onSelect?: never; checked?: never }
  );

export function DetailOverflowMenu({
  actions,
  variant = "outline",
  triggerRef,
}: {
  actions: readonly DetailAction[];
  variant?: "outline" | "ghost";
  triggerRef?: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useLingui();
  if (actions.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            {...(triggerRef ? { ref: triggerRef } : {})}
            variant={variant}
            size="icon"
            aria-label={t`More`}
            className="pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {actions.map((action) => {
          const Icon = action.icon;
          if (action.submenu !== undefined) {
            return (
              <DropdownMenuSub key={action.id}>
                <DropdownMenuSubTrigger>
                  <Icon aria-hidden="true" />
                  {action.label}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-64">{action.submenu}</DropdownMenuSubContent>
              </DropdownMenuSub>
            );
          }
          const disabled = action.disabledReason !== undefined;
          const className = cn(
            "items-start",
            disabled && "text-muted-foreground data-disabled:opacity-100",
          );
          const content = (
            <>
              <Icon aria-hidden="true" className="mt-0.5" />
              <span className="grid gap-0.5">
                <span>{action.label}</span>
                {disabled ? <span className="text-xs">{action.disabledReason}</span> : null}
              </span>
            </>
          );
          if (action.checked !== undefined) {
            return (
              <DropdownMenuCheckboxItem
                key={action.id}
                checked={action.checked}
                disabled={disabled}
                onCheckedChange={() => action.onSelect()}
                className={className}
              >
                {content}
              </DropdownMenuCheckboxItem>
            );
          }
          return (
            <DropdownMenuItem
              key={action.id}
              variant={action.destructive && !disabled ? "destructive" : "default"}
              disabled={disabled}
              onClick={action.onSelect}
              className={className}
            >
              {content}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

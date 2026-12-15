import { useLingui } from "@lingui/react/macro";
import { MoreHorizontalIcon, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";

export interface DetailAction {
  id: string;
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
  disabledReason?: string | undefined;
}

export function DetailOverflowMenu({
  actions,
  variant = "outline",
}: {
  actions: readonly DetailAction[];
  variant?: "outline" | "ghost";
}) {
  const { t } = useLingui();
  if (actions.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant={variant}
            size="icon"
            aria-label={t`More actions`}
            className="pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {actions.map((action) => {
          const Icon = action.icon;
          const disabled = action.disabledReason !== undefined;
          return (
            <DropdownMenuItem
              key={action.id}
              variant={action.destructive && !disabled ? "destructive" : "default"}
              disabled={disabled}
              onClick={action.onSelect}
              className={cn(
                "items-start",
                disabled && "text-muted-foreground data-disabled:opacity-100",
              )}
            >
              {Icon ? <Icon aria-hidden="true" className="mt-0.5" /> : null}
              <span className="grid gap-0.5">
                <span>{action.label}</span>
                {disabled ? <span className="text-xs">{action.disabledReason}</span> : null}
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// "More" menu of a detail header (D-1): secondary actions in priority order. An action the role
// never has is left out by the caller (from `permissions`, D-28); an action blocked by the record's
// state stays listed but disabled, with the reason under its label.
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
  /** Set when the record's state blocks the action (e.g. "Delete its KPIs first."). */
  disabledReason?: string | undefined;
}

export function DetailOverflowMenu({ actions }: { actions: readonly DetailAction[] }) {
  const { t } = useLingui();
  if (actions.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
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
              // Readable reason: muted text instead of the default 50 % opacity.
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

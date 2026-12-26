import { useLingui } from "@lingui/react/macro";
import { MoreHorizontalIcon } from "lucide-react";
import type { RefObject } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DetailAction } from "@/shared/detail/detail-actions";
import { cn } from "@/shared/lib/utils";

export function PhoneMenu({
  actions,
  triggerRef,
}: {
  actions: readonly DetailAction[];
  triggerRef?: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useLingui();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t`More`}
            className="shrink-0"
            {...(triggerRef ? { ref: triggerRef } : {})}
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
                "min-h-11",
                disabled && "text-muted-foreground data-disabled:opacity-100",
              )}
            >
              <Icon aria-hidden="true" />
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

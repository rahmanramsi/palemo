import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactElement, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { shortcutLabel } from "@/features/knowledge/document/editor/shortcut-label";
import { cn } from "@/shared/lib/utils";

export function ToolButton({
  icon: Icon,
  isPressed,
  className,
  children,
  ...props
}: ComponentProps<typeof Button> & {
  icon: LucideIcon;
  isPressed?: boolean | undefined;
  children?: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      focusableWhenDisabled
      aria-pressed={isPressed}
      className={cn(
        "size-8 pointer-coarse:size-11 aria-pressed:bg-primary/15 aria-pressed:text-tone-text aria-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <Icon aria-hidden="true" />
      {children}
    </Button>
  );
}

export function ToolTip({
  label,
  keys,
  children,
}: {
  label: string;
  keys?: string | undefined;
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side="bottom">
        {label}
        {keys ? <span className="opacity-70">{shortcutLabel(keys)}</span> : null}
      </TooltipContent>
    </Tooltip>
  );
}

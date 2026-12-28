import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/shared/lib/utils";

export type ViewToggleOption<T extends string> = {
  value: T;
  label: string;
  icon?: LucideIcon;
  count?: ReactNode;
  search?: (prev: Record<string, unknown>) => Record<string, unknown>;
  onIntent?: () => void;
};

export function ViewToggle<T extends string>({
  value,
  options,
  onChange,
  label,
  compact = false,
  className,
}: {
  value: T;
  options: readonly ViewToggleOption<T>[];
  onChange?: (value: T) => void;
  label: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "flex h-9 w-fit items-center gap-0.5 rounded-lg bg-muted p-0.5 pointer-coarse:h-11",
        className,
      )}
    >
      {options.map((option) => {
        const pressed = value === option.value;
        const Icon = option.icon;
        const hideLabel = compact && !pressed;
        const itemClass = buttonVariants({
          variant: pressed ? "outline" : "ghost",
          className: cn("h-8 px-3 pointer-coarse:h-10", compact && pressed && "max-sm:flex-1"),
        });
        const content = (
          <>
            {Icon ? <Icon aria-hidden="true" data-icon="inline-start" /> : null}
            <span className={cn(hideLabel && "sr-only")}>{option.label}</span>
            {option.count ? (
              <span className="font-numeric text-xs text-muted-foreground tabular-nums">
                {option.count}
              </span>
            ) : null}
          </>
        );
        const withTooltip = (item: ReactElement) =>
          hideLabel ? (
            <Tooltip key={option.value}>
              <TooltipTrigger render={item} />
              <TooltipContent>{option.label}</TooltipContent>
            </Tooltip>
          ) : (
            item
          );
        if (option.search) {
          return withTooltip(
            <Link
              key={option.value}
              to="."
              search={option.search}
              aria-current={pressed ? "true" : undefined}
              className={itemClass}
              resetScroll={false}
              replace
              onPointerEnter={option.onIntent}
              onFocus={option.onIntent}
            >
              {content}
            </Link>,
          );
        }
        return withTooltip(
          <button
            key={option.value}
            type="button"
            aria-pressed={pressed}
            className={itemClass}
            onClick={() => onChange?.(option.value)}
            onPointerEnter={option.onIntent}
            onFocus={option.onIntent}
          >
            {content}
          </button>,
        );
      })}
    </div>
  );
}

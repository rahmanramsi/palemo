import { useLingui } from "@lingui/react/macro";
import { SlidersHorizontalIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";

type DataAttributes = Record<`data-${string}`, string>;

export function FilterPopoverContent({
  title,
  panelProps,
  children,
  ...props
}: Omit<ComponentProps<typeof PopoverContent>, "title" | "children" | "className"> & {
  title: string;
  panelProps?: DataAttributes | undefined;
  children: ReactNode;
}) {
  return (
    <PopoverContent className="w-[min(22rem,calc(100vw-2rem))] gap-3 p-3" {...props}>
      <PopoverHeader>
        <PopoverTitle>{title}</PopoverTitle>
      </PopoverHeader>
      <div className="grid gap-3" {...panelProps}>
        {children}
      </div>
    </PopoverContent>
  );
}

export function FilterButton({
  count,
  title,
  align = "start",
  buttonProps,
  panelProps,
  children,
}: {
  count: number;
  title: string;
  align?: "start" | "end";
  buttonProps?: DataAttributes;
  panelProps?: DataAttributes;
  children: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="shrink-0 pointer-coarse:h-11"
            aria-label={count > 0 ? t`Filter, ${count} active` : undefined}
            {...buttonProps}
          />
        }
      >
        <SlidersHorizontalIcon aria-hidden="true" data-icon="inline-start" />
        {t`Filter`}
        {count > 0 ? (
          <Badge variant="secondary" className="font-numeric tabular-nums">
            {count}
          </Badge>
        ) : null}
      </PopoverTrigger>
      <FilterPopoverContent align={align} title={title} panelProps={panelProps}>
        {children}
      </FilterPopoverContent>
    </Popover>
  );
}

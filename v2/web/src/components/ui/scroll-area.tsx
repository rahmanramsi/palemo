import type { ComponentProps } from "react";
import { DirectionProvider } from "@base-ui/react/direction-provider";
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import { cn } from "cn";

type Orientation = "vertical" | "horizontal";

function ScrollArea({
  orientation = "vertical",
  className,
  viewportProps,
  contentClassName,
  children,
  ...props
}: Omit<ScrollAreaPrimitive.Root.Props, "className"> & {
  orientation?: Orientation;
  className?: string | undefined;
  viewportProps?: Omit<ComponentProps<"div">, "children" | "style" | "tabIndex"> & {
    "data-slot"?: string;
  };
  contentClassName?: string | undefined;
}) {
  const vertical = orientation === "vertical";
  return (
    <DirectionProvider direction={document.documentElement.dir === "rtl" ? "rtl" : "ltr"}>
      <ScrollAreaPrimitive.Root
        data-slot="scroll-area"
        className={cn("min-h-0 min-w-0", className)}
        {...props}
      >
        <ScrollAreaPrimitive.Viewport
          data-slot="scroll-area-viewport"
          {...viewportProps}
          tabIndex={undefined}
          style={{ overflow: vertical ? "hidden auto" : "auto hidden" }}
          className={cn("isolate size-full", viewportProps?.className)}
        >
          <ScrollAreaPrimitive.Content
            data-slot="scroll-area-content"
            style={{ minWidth: vertical ? 0 : "100%" }}
            className={cn(vertical ? null : "h-full w-max", contentClassName)}
          >
            {children}
          </ScrollAreaPrimitive.Content>
        </ScrollAreaPrimitive.Viewport>
        <ScrollBar orientation={orientation} />
      </ScrollAreaPrimitive.Root>
    </DirectionProvider>
  );
}

function ScrollBar({ orientation }: { orientation: Orientation }) {
  const vertical = orientation === "vertical";
  return (
    <ScrollAreaPrimitive.Scrollbar
      data-slot="scroll-area-scrollbar"
      orientation={orientation}
      className={cn(
        "pointer-events-none flex p-px opacity-0 transition-opacity duration-150 data-hovering:pointer-events-auto data-hovering:opacity-100 data-scrolling:pointer-events-auto data-scrolling:opacity-100",
        vertical ? "w-2" : "h-2 flex-col",
      )}
    >
      <ScrollAreaPrimitive.Thumb
        data-slot="scroll-area-thumb"
        className={cn(
          "rounded-full bg-current/60",
          vertical
            ? "h-(--scroll-area-thumb-height) w-full"
            : "h-full w-(--scroll-area-thumb-width)",
        )}
      />
    </ScrollAreaPrimitive.Scrollbar>
  );
}

export { ScrollArea };

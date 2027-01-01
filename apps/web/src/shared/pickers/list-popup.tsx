import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode, RefObject } from "react";

import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverTitle } from "@/components/ui/popover";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import { cn } from "@/shared/lib/utils";
import { useIsMobile } from "@/shared/overlays/use-media-query";

export const typedReasons: readonly string[] = ["input-change", "input-clear", "input-paste"];
const skeletonWidths = ["60%", "45%", "70%", "50%", "65%"];

export function ListPopupStatus({
  loading,
  error,
  onRetry,
  emptyText,
}: {
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  emptyText: string | null;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  if (loading) {
    return (
      <div className="grid">
        <LoadingStatus />
        {skeletonWidths.map((width) => (
          <div key={width} className="flex h-11 items-center px-1.5">
            <SkeletonText width={width} />
          </div>
        ))}
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="grid justify-items-center gap-2 px-2 py-4 text-center">
        <p className="text-sm">{i18n._(problemMessage(error))}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="pointer-coarse:h-11"
          onClick={onRetry}
        >
          {t`Try again`}
        </Button>
      </div>
    );
  }
  if (!emptyText) return null;
  return (
    <p role="status" className="px-2 py-4 text-center text-sm text-muted-foreground">
      {emptyText}
    </p>
  );
}

export function ListPopup({
  open,
  onDismiss,
  title,
  counter,
  triggerRef,
  inputRef,
  contentRef,
  className,
  children,
}: {
  open: boolean;
  onDismiss: () => void;
  title: string;
  counter?: ReactNode;
  triggerRef: RefObject<HTMLElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  className?: string | undefined;
  children: ReactNode;
}) {
  const mobile = useIsMobile();
  if (mobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={(next) => {
          if (!next) onDismiss();
        }}
      >
        <DrawerContent
          finalFocus={triggerRef}
          initialFocus={(openType) => {
            const touch =
              openType === "touch" ||
              openType === "pen" ||
              (!openType && window.matchMedia("(pointer: coarse)").matches);
            if (touch) return contentRef.current?.closest<HTMLElement>("[role=dialog]") ?? true;
            return inputRef.current ?? true;
          }}
          className="pb-[max(1rem,env(safe-area-inset-bottom))] data-[swipe-axis=y]:[--drawer-height:min(32rem,calc(100dvh-6rem))]"
        >
          <DrawerHeader className="flex-row items-baseline justify-center gap-2">
            <DrawerTitle>{title}</DrawerTitle>
            {counter}
          </DrawerHeader>
          <div ref={contentRef} className="flex min-h-0 flex-1 flex-col p-4">
            {children}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        if (next) return;
        const target = details.event?.target;
        const onTrigger = target instanceof Node && triggerRef.current?.contains(target);
        if (onTrigger && details.reason !== "escape-key") return;
        onDismiss();
      }}
    >
      <PopoverContent
        anchor={triggerRef}
        align="start"
        initialFocus={inputRef}
        finalFocus={triggerRef}
        className={cn("h-96 max-h-(--available-height) w-72 gap-2 p-2", className)}
      >
        <div className="flex shrink-0 items-baseline justify-between gap-2 px-1 pt-0.5">
          <PopoverTitle className="min-w-0 truncate" title={title}>
            {title}
          </PopoverTitle>
          {counter}
        </div>
        <div ref={contentRef} className="flex min-h-0 flex-1 flex-col">
          {children}
        </div>
      </PopoverContent>
    </Popover>
  );
}

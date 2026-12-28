import { useLingui } from "@lingui/react/macro";
import { Component, Suspense, type ReactNode, type RefObject } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverTitle } from "@/components/ui/popover";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const DateFieldCalendar = lazyWithRetry(() => import("@/shared/pickers/date-field-calendar"));

export function preloadCalendar() {
  void DateFieldCalendar.preload();
}

export type DateFieldPopupProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  value: string;
  min?: string | undefined;
  max?: string | undefined;
  onSelect: (value: string) => void;
  onClear?: (() => void) | undefined;
  anchorRef: RefObject<HTMLElement | null>;
  triggerRef: RefObject<HTMLElement | null>;
};

function CalendarSkeleton() {
  return (
    <div
      className="[--cell-size:--spacing(8)] pointer-coarse:[--cell-size:--spacing(10)] p-2"
      aria-busy="true"
    >
      <LoadingStatus />
      <div className="flex w-[calc(var(--cell-size)*7)] flex-col gap-4">
        <div className="flex h-(--cell-size) items-center justify-center">
          <SkeletonBlock className="h-4 w-28" />
        </div>
        <div>
          <div className="h-4" />
          {Array.from({ length: 6 }, (_, i) => (
            <SkeletonBlock key={i} className="mt-1 h-(--cell-size) w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}

class CalendarLoadBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function CalendarSlot({ value, min, max, onSelect }: DateFieldPopupProps) {
  const { t } = useLingui();
  return (
    <CalendarLoadBoundary
      fallback={
        <div className="[--cell-size:--spacing(8)] pointer-coarse:[--cell-size:--spacing(10)] grid w-[calc(var(--cell-size)*7+1rem)] place-items-center p-4 text-center text-sm text-muted-foreground">
          <p role="alert">{t`Calendar couldn’t be loaded · Enter the date in the field`}</p>
        </div>
      }
    >
      <Suspense fallback={<CalendarSkeleton />}>
        <DateFieldCalendar value={value} min={min} max={max} onSelect={onSelect} />
      </Suspense>
    </CalendarLoadBoundary>
  );
}

export default function DateFieldPopup(props: DateFieldPopupProps) {
  const { open, onOpenChange, title, anchorRef, triggerRef, onClear, value } = props;
  const mobile = useIsMobile();
  const { t } = useLingui();
  const clear =
    onClear && value ? (
      <div className="p-2 pt-0">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full pointer-coarse:h-11"
          onClick={onClear}
        >
          {t`Clear date`}
        </Button>
      </div>
    ) : null;

  if (mobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent
          finalFocus={triggerRef}
          className="items-center pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <DrawerHeader className="w-full">
            <DrawerTitle>{title}</DrawerTitle>
          </DrawerHeader>
          <div data-base-ui-swipe-ignore="" className="p-2">
            <CalendarSlot {...props} />
          </div>
          {clear ? <div className="w-full px-2">{clear}</div> : null}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        const target = details.event?.target;
        const isOutsidePressOfSelfTogglingTrigger =
          details.reason !== "escape-key" &&
          target instanceof Node &&
          triggerRef.current?.contains(target);
        if (!next && isOutsidePressOfSelfTogglingTrigger) return;
        onOpenChange(next);
      }}
    >
      <PopoverContent
        anchor={anchorRef}
        align="start"
        finalFocus={triggerRef}
        className="w-auto gap-0 p-0"
      >
        <PopoverTitle className="sr-only">{title}</PopoverTitle>
        <CalendarSlot {...props} />
        {clear}
      </PopoverContent>
    </Popover>
  );
}

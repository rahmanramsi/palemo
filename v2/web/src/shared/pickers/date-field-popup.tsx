// Lazy part of DateField (default export, loaded on hover/focus/open): Popover on desktop, bottom
// Drawer on phones (UX §8.6 F-14), with the calendar in its own lazy chunk behind a skeleton of the
// calendar's exact size (F-15) and an error boundary that points back to typing the date.
import { useLingui } from "@lingui/react/macro";
import { Component, Suspense, type ReactNode, type RefObject } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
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
  /** The field's label (popover/drawer title). */
  title: string;
  value: string;
  min?: string | undefined;
  max?: string | undefined;
  onSelect: (value: string) => void;
  /** Field box the popover aligns to. */
  anchorRef: RefObject<HTMLElement | null>;
  /** Calendar button: focus returns here on close. */
  triggerRef: RefObject<HTMLElement | null>;
};

/** Same box as the Calendar: 7 cells wide, caption + weekday row + 6 fixed weeks high. */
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
  const { open, onOpenChange, title, anchorRef, triggerRef } = props;
  const mobile = useIsMobile();

  if (mobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        {/* No DrawerTrigger (opened from state): return focus to the calendar button explicitly,
            or iOS Safari (taps don't focus buttons) leaves it on <body>. */}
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
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        // The calendar button toggles itself; ignore the outside press it causes, or the popover
        // would close on pointerdown and reopen on click.
        const target = details.event?.target;
        if (!next && target instanceof Node && triggerRef.current?.contains(target)) return;
        onOpenChange(next);
      }}
    >
      <PopoverContent
        anchor={anchorRef}
        align="start"
        finalFocus={triggerRef}
        className="w-auto p-0"
      >
        <PopoverTitle className="sr-only">{title}</PopoverTitle>
        <CalendarSlot {...props} />
      </PopoverContent>
    </Popover>
  );
}

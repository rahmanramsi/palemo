"use client";

import * as React from "react";
import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import {
  overlayBarSelector,
  overlayBarClearance,
  stickyBarSelector,
  toastBarClearance,
} from "@/components/ui/toast-clearance";
import { toast, type ToastSecondaryAction } from "@/components/ui/toast-manager";
import {
  XIcon,
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from "lucide-react";

function ToastProvider({ ...props }: ToastPrimitive.Provider.Props) {
  return <ToastPrimitive.Provider {...props} />;
}

function ToastPortal({ ...props }: ToastPrimitive.Portal.Props) {
  return <ToastPrimitive.Portal data-slot="toast-portal" {...props} />;
}

function useStickyBarClearance(viewport: React.RefObject<HTMLDivElement | null>, active: boolean) {
  React.useLayoutEffect(() => {
    const el = viewport.current;
    if (!active || !el) return;
    let frame = 0;
    const resized = new ResizeObserver(() => schedule());
    const observeBars = (bars: HTMLElement[]) => {
      resized.disconnect();
      resized.observe(document.body);
      for (const bar of bars) {
        resized.observe(bar);
        const parent = bar.parentElement;
        if (!parent) continue;
        resized.observe(parent);
        for (const sibling of parent.children) resized.observe(sibling);
      }
    };
    const restsInCorner = window.matchMedia("(min-width: 40rem)");
    const measure = (reobserve: boolean) => {
      const bars = [...document.querySelectorAll<HTMLElement>(stickyBarSelector)];
      const overlayBars = [...document.querySelectorAll<HTMLElement>(overlayBarSelector)];
      if (reobserve) observeBars([...bars, ...overlayBars]);
      const viewportHeight = document.documentElement.clientHeight;
      const rectsOf = (elements: HTMLElement[]) =>
        elements.map((bar) => bar.getBoundingClientRect());
      const setClearance = (px: number) => el.style.setProperty("--toast-bar-clearance", `${px}px`);
      const inCorner = restsInCorner.matches;
      const raising = inCorner ? [...bars, ...overlayBars] : overlayBars;
      setClearance(inCorner ? 0 : toastBarClearance(rectsOf(bars), viewportHeight));
      if (raising.length === 0) return;
      const { left, right, bottom } = el.getBoundingClientRect();
      const height = el.querySelector<HTMLElement>("[data-slot=toast]")?.offsetHeight ?? 0;
      const resting = viewportHeight - bottom;
      const raised = overlayBarClearance(
        rectsOf(raising),
        { left, right, height, clearance: resting },
        viewportHeight,
      );
      if (raised > resting) setClearance(raised);
    };
    let reobservePending = false;
    function schedule(reobserve = false) {
      reobservePending ||= reobserve;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        measure(reobservePending);
        reobservePending = false;
      });
    }
    const onScrollOrResize = () => schedule();
    const mutated = new MutationObserver(() => schedule(true));
    mutated.observe(document.body, { childList: true, subtree: true });
    measure(true);
    window.addEventListener("scroll", onScrollOrResize, { capture: true, passive: true });
    window.addEventListener("resize", onScrollOrResize);
    document.addEventListener("transitionend", onScrollOrResize, { capture: true });
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      mutated.disconnect();
      window.removeEventListener("scroll", onScrollOrResize, { capture: true });
      window.removeEventListener("resize", onScrollOrResize);
      document.removeEventListener("transitionend", onScrollOrResize, { capture: true });
      el.style.removeProperty("--toast-bar-clearance");
    };
  }, [viewport, active]);
}

function ToastViewport({ className, ...props }: ToastPrimitive.Viewport.Props) {
  const { t } = useLingui();
  const { toasts } = ToastPrimitive.useToastManager();
  const ref = React.useRef<HTMLDivElement>(null);
  useStickyBarClearance(ref, toasts.length > 0);
  return (
    <ToastPrimitive.Viewport
      ref={ref}
      data-slot="toast-viewport"
      aria-label={t`Notifications`}
      className={cn(
        "pointer-events-none fixed inset-x-4 bottom-[max(calc(var(--shell-bottom-h,0px)+1rem),var(--toast-bar-clearance,0px))] z-60 mx-auto w-auto max-w-sm outline-none sm:right-4 sm:bottom-[max(1rem,var(--toast-bar-clearance,0px))] sm:left-auto sm:mx-0 sm:w-full",
        className,
      )}
      {...props}
    />
  );
}

function Toast({
  className,
  swipeDirection = ["up", "down", "right"],
  ...props
}: ToastPrimitive.Root.Props) {
  const keepFocusOnPointerPress = (event: React.MouseEvent) => event.preventDefault();
  return (
    <ToastPrimitive.Root
      data-slot="toast"
      swipeDirection={swipeDirection}
      onMouseDown={keepFocusOnPointerPress}
      className={cn(
        "group/toast pointer-events-auto absolute right-0 bottom-0 z-[calc(1000-var(--toast-index))] w-full origin-bottom rounded-xl border bg-popover text-popover-foreground shadow-lg will-change-transform select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        "[--dir:-1] [--gap:0.75rem] [--height:var(--toast-frontmost-height,var(--toast-height))] [--offset-y:calc(var(--dir)*(var(--toast-offset-y)+var(--toast-index)*var(--gap))+var(--toast-swipe-movement-y))] [--peek:0.75rem] [--scale:calc(max(0,1-(var(--toast-index)*0.1)))] [--shrink:calc(1-var(--scale))]",
        "h-(--height) [transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)+var(--dir)*((var(--toast-index)*var(--peek))+(var(--shrink)*var(--height)))))_scale(var(--scale))] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] data-ending-style:pointer-events-none data-ending-style:duration-200 motion-reduce:transition-opacity",
        "after:absolute after:left-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-[''] after:top-full",
        "data-expanded:h-(--toast-height) data-expanded:[transform:translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))]",
        "data-limited:opacity-0 motion-safe:data-starting-style:[transform:translateY(calc(var(--dir)*-150%))] motion-reduce:data-starting-style:opacity-0",
        "motion-safe:[&[data-ending-style]:not([data-limited]):not([data-swipe-direction])]:[transform:translateY(calc(var(--dir)*-150%))] motion-reduce:data-ending-style:opacity-0",
        "data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-ending-style:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
        "data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
        "data-ending-style:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]",
        "data-expanded:data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-expanded:data-ending-style:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
        "data-expanded:data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
        "data-expanded:data-ending-style:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]",
        className,
      )}
      {...props}
    />
  );
}

function ToastContent({ className, ...props }: ToastPrimitive.Content.Props) {
  return (
    <ToastPrimitive.Content
      data-slot="toast-content"
      className={cn(
        "flex h-full items-center gap-3 overflow-hidden p-4 transition-opacity duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] data-behind:opacity-0 data-expanded:opacity-100",
        className,
      )}
      {...props}
    />
  );
}

function ToastTitle({ className, ...props }: ToastPrimitive.Title.Props) {
  return (
    <ToastPrimitive.Title
      data-slot="toast-title"
      className={cn("text-sm font-medium", className)}
      {...props}
    />
  );
}

function ToastDescription({ className, ...props }: ToastPrimitive.Description.Props) {
  return (
    <ToastPrimitive.Description
      data-slot="toast-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function ToastAction({
  className,
  render = <Button variant="outline" size="sm" />,
  ...props
}: ToastPrimitive.Action.Props) {
  return (
    <ToastPrimitive.Action
      data-slot="toast-action"
      render={render}
      className={cn("shrink-0 pointer-coarse:h-11", className)}
      {...props}
    />
  );
}

function ToastClose({
  className,
  children,
  render = <Button variant="ghost" size="icon-sm" />,
  ...props
}: ToastPrimitive.Close.Props) {
  const { t } = useLingui();
  return (
    <ToastPrimitive.Close
      data-slot="toast-close"
      aria-label={t`Close notification`}
      render={render}
      className={cn(
        "relative shrink-0 text-muted-foreground after:absolute after:-inset-2 after:content-[''] hover:text-foreground",
        className,
      )}
      {...props}
    >
      {children ?? <XIcon aria-hidden="true" />}
    </ToastPrimitive.Close>
  );
}

function ToastIcon({ type }: { type: string | undefined }) {
  let icon: React.ReactNode = null;

  if (type === "success") {
    icon = <CircleCheckIcon aria-hidden="true" />;
  }

  if (type === "info") {
    icon = <InfoIcon aria-hidden="true" />;
  }

  if (type === "warning") {
    icon = <TriangleAlertIcon aria-hidden="true" />;
  }

  if (type === "error") {
    icon = <OctagonXIcon className="text-destructive" aria-hidden="true" />;
  }

  if (type === "loading") {
    icon = <Loader2Icon className="animate-spin" aria-hidden="true" />;
  }

  if (!icon) {
    return null;
  }

  return (
    <span
      data-slot="toast-icon"
      className="shrink-0 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4"
    >
      {icon}
    </span>
  );
}

function ToastList() {
  const { toasts } = ToastPrimitive.useToastManager();

  return toasts.map((toastItem) => {
    const secondary = (toastItem.data as { secondaryAction?: ToastSecondaryAction } | undefined)
      ?.secondaryAction;
    return (
      <Toast key={toastItem.id} toast={toastItem}>
        <ToastContent className={secondary ? "flex-wrap" : undefined}>
          <ToastIcon type={toastItem.type} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <ToastTitle />
            <ToastDescription />
          </div>
          {secondary ? (
            <>
              <ToastClose />
              <div className="flex w-full justify-end gap-2">
                <ToastAction />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 pointer-coarse:h-11"
                  data-slot="toast-action"
                  onClick={secondary.onClick}
                >
                  {secondary.children}
                </Button>
              </div>
            </>
          ) : (
            <>
              <ToastAction />
              <ToastClose />
            </>
          )}
        </ToastContent>
      </Toast>
    );
  });
}

function Toaster({ children, toastManager = toast, ...props }: ToastPrimitive.Provider.Props) {
  return (
    <ToastProvider toastManager={toastManager} {...props}>
      {children}
      <ToastPortal>
        <ToastViewport>
          <ToastList />
        </ToastViewport>
      </ToastPortal>
    </ToastProvider>
  );
}

const createToastManager = ToastPrimitive.createToastManager;
const useToastManager = ToastPrimitive.useToastManager;

export default Toaster;

export {
  Toaster,
  Toast,
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastPortal,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  createToastManager,
  toast,
  useToastManager,
};

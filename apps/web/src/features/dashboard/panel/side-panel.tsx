import { useLingui } from "@lingui/react/macro";
import { Link, type LinkOptions } from "@tanstack/react-router";
import { ArrowLeftIcon, Maximize2Icon, XIcon } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/shared/lib/utils";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const LAYERS = "[role=dialog], [role=alertdialog], [role=menu], [role=listbox]";
const TYPING = "input, textarea, [contenteditable=true]";

export interface SidePanelContent {
  id: string;
  label: string;
  page?: LinkOptions | null | undefined;
  back?: { label: string; onBack: () => void } | undefined;
  body: ReactNode;
}

function useEscape(active: boolean, close: () => void) {
  const onEscape = useEffectEvent(close);
  useEffect(() => {
    if (!active) return;
    let layered = false;
    const before = (event: KeyboardEvent) => {
      if (event.key === "Escape") layered = document.querySelector(LAYERS) !== null;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || layered) return;
      if (event.target instanceof Element && event.target.closest(TYPING)) return;
      event.preventDefault();
      onEscape();
    };
    window.addEventListener("keydown", before, true);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", before, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [active]);
}

function PanelHeader({ content, onClose }: { content: SidePanelContent; onClose: () => void }) {
  const { t } = useLingui();
  const { back, page } = content;
  return (
    <header className="flex min-h-12 flex-none items-center gap-1 border-b px-3 pointer-coarse:min-h-14">
      {back ? (
        <Button
          type="button"
          variant="ghost"
          className="min-w-0 shrink text-muted-foreground"
          aria-label={t`Back to ${back.label}`}
          onClick={back.onBack}
        >
          <ArrowLeftIcon aria-hidden="true" className="rtl:-scale-x-100" />
          <span className="max-w-52 truncate">{back.label}</span>
        </Button>
      ) : null}
      <span className="flex-1" />
      {page ? (
        <Link {...page} className={buttonVariants({ variant: "ghost", className: "shrink-0" })}>
          <Maximize2Icon aria-hidden="true" data-icon="inline-start" />
          {t`Open page`}
        </Link>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="text-muted-foreground"
        aria-label={t`Close`}
        onClick={onClose}
      >
        <XIcon aria-hidden="true" />
      </Button>
    </header>
  );
}

export function SidePanelLayout({
  content,
  onClose,
  focusOnClose,
  focusPanelOnOpen = false,
  onUse,
  children,
}: {
  content: SidePanelContent | null;
  onClose: () => void;
  focusOnClose: () => HTMLElement | null;
  focusPanelOnOpen?: boolean;
  onUse?: (inPanel: boolean) => void;
  children: ReactNode;
}) {
  const phone = useIsMobile();
  const paneRef = useRef<HTMLElement>(null);
  const [last, setLast] = useState(content);
  if (content && content !== last) setLast(content);
  const id = content?.id ?? null;
  const beside = !phone && content !== null;

  const close = () => {
    const active = document.activeElement;
    const target =
      !phone && (active === document.body || paneRef.current?.contains(active))
        ? focusOnClose()
        : null;
    onClose();
    if (target) requestAnimationFrame(() => target.focus({ preventScroll: true }));
  };
  useEscape(beside, close);

  const movesFocus = useEffectEvent(() => focusPanelOnOpen);
  useLayoutEffect(() => {
    if (id !== null && movesFocus()) paneRef.current?.focus({ preventScroll: true });
  }, [id]);

  const uses = (inPanel: boolean) =>
    onUse
      ? {
          onPointerDownCapture: (_: SyntheticEvent) => onUse(inPanel),
          onKeyDownCapture: (_: SyntheticEvent) => onUse(inPanel),
        }
      : {};

  return (
    <div
      className="group/panel-host @container/panel-host relative flex min-h-0 min-w-0 flex-1"
      data-panel-open={beside ? "" : undefined}
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col" {...uses(false)}>
        {children}
      </div>
      {beside ? (
        <aside
          ref={paneRef}
          tabIndex={-1}
          data-side-panel=""
          aria-label={content.label}
          className="@container/reader z-10 flex min-h-0 w-[min(35rem,max(25rem,50cqw))] shrink-0 flex-col overflow-hidden rounded-ss-lg border-s border-t bg-card outline-none @max-[44rem]/panel-host:absolute @max-[44rem]/panel-host:inset-0 @max-[44rem]/panel-host:w-full"
          {...uses(true)}
        >
          <PanelHeader content={content} onClose={close} />
          <div key={content.id} className="flex min-h-0 flex-1 flex-col">
            {content.body}
          </div>
        </aside>
      ) : null}
      {phone ? (
        <Sheet
          open={content !== null}
          onOpenChange={(open) => {
            if (!open) onClose();
          }}
        >
          <SheetContent
            side="right"
            showCloseButton={false}
            finalFocus={() => focusOnClose() ?? true}
            className="@container/reader gap-0 rounded-none! border-0! bg-card pt-[env(safe-area-inset-top,0px)] data-[side=right]:w-full data-[side=right]:sm:max-w-none"
            {...uses(true)}
          >
            {last ? (
              <>
                <SheetTitle className="sr-only">{last.label}</SheetTitle>
                <PanelHeader content={last} onClose={onClose} />
                <div key={last.id} className="flex min-h-0 flex-1 flex-col">
                  {last.body}
                </div>
              </>
            ) : null}
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}

export function PanelScroller({
  name,
  className,
  children,
}: {
  name: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-scroll-restoration-id={name}
      className="min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-width:thin]"
    >
      <div
        className={cn(
          "grid grid-cols-[minmax(0,1fr)] content-start gap-4 px-4 pt-4 pb-[calc(var(--shell-bottom-h)+1.5rem)] group-data-[panel-open]/panel-host:min-w-[100cqw] md:pb-16",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

import { useLingui } from "@lingui/react/macro";
import { XIcon } from "lucide-react";
import { useCallback, useRef, type ReactNode, type RefObject } from "react";

import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent } from "@/components/ui/drawer";
import { partOfEditor } from "@/features/knowledge/canvas/toolbar";
import { SCROLLER_ID } from "@/features/knowledge/canvas/editor-options";

export type DrawerRoom = { below: number; highest: number };

export function ToolDrawer({
  open,
  heading,
  room,
  bar,
  onHeight,
  onClose,
  focusAfter,
  children,
}: {
  open: boolean;
  heading: ReactNode;
  room: DrawerRoom;
  bar: RefObject<HTMLElement | null>;
  onHeight: (height: number) => void;
  onClose: () => void;
  focusAfter: () => HTMLElement | false;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const tappedText = useRef(false);
  const measure = useCallback(
    (popup: HTMLDivElement | null) => {
      if (!popup) return;
      const observer = new ResizeObserver(() => onHeight(popup.offsetHeight));
      observer.observe(popup);
      return () => {
        observer.disconnect();
        onHeight(0);
      };
    },
    [onHeight],
  );
  return (
    <Drawer
      modal={false}
      open={open}
      onOpenChange={(next, details) => {
        if (next) return;
        const target = details.event.target;
        const pressed = target instanceof Node ? target : null;
        if (details.reason === "focus-out" || bar.current?.contains(pressed)) {
          details.cancel();
          return;
        }
        tappedText.current =
          details.reason === "outside-press" &&
          document.getElementById(SCROLLER_ID)?.contains(pressed) === true;
        onClose();
      }}
    >
      <DrawerContent
        {...partOfEditor}
        ref={measure}
        style={{ bottom: room.below, maxHeight: room.highest }}
        finalFocus={() => (tappedText.current ? false : focusAfter())}
      >
        <div className="flex min-h-14 shrink-0 items-center gap-1 ps-4 pe-2">
          {heading}
          <DrawerClose
            render={<Button variant="ghost" size="icon" className="ms-auto size-11 shrink-0" />}
          >
            <XIcon aria-hidden="true" />
            <span className="sr-only">{t`Close`}</span>
          </DrawerClose>
        </div>
        <div
          data-slot="tool-drawer-body"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]"
        >
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

import { Plural, useLingui } from "@lingui/react/macro";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import type { EntrySheet } from "@/features/my-kpis/use-entry-sheet";
import { PendingLabel } from "@/shared/async/pending-label";

function useStayAboveKeyboard() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      const inset = viewport.scale > 1 ? 0 : Math.max(0, Math.round(covered));
      ref.current?.style.setProperty("--keyboard-inset", `${inset}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return ref;
}

export function EntrySaveBar({ sheet }: { sheet: EntrySheet }) {
  const { t } = useLingui();
  const ref = useStayAboveKeyboard();
  const { typedCount, failedCount, unplaced, saving } = sheet;
  return (
    <div
      ref={ref}
      data-sticky-footer=""
      className="sticky bottom-[calc(var(--shell-bottom-h)+var(--keyboard-inset,0px))] z-20 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-background px-4 py-3 md:mx-0 md:px-0"
    >
      <Button
        type="button"
        data-entry-save=""
        className="scroll-mb-[calc(-1*(var(--shell-bottom-h,0px)+var(--sticky-footer-h,0px)))] max-md:w-full"
        aria-disabled={saving || undefined}
        onClick={sheet.save}
      >
        <PendingLabel pending={saving} pendingLabel={t`Saving…`}>
          {typedCount === 0 ? (
            t`Save`
          ) : (
            <Plural value={typedCount} one="Save # actual" other="Save # actuals" />
          )}
        </PendingLabel>
      </Button>
      <p role="status" className="text-sm text-destructive empty:hidden">
        {failedCount > 0 ? (
          <Plural value={failedCount} one="# actual not saved" other="# actuals not saved" />
        ) : unplaced > 0 ? (
          <Plural
            value={unplaced}
            one="# pasted value has no row"
            other="# pasted values have no row"
          />
        ) : null}
      </p>
    </div>
  );
}

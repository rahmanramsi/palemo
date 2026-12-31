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
  const problem = failedCount > 0 || unplaced > 0;
  return (
    <div
      ref={ref}
      data-sticky-footer=""
      className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1.5 border-t bg-background px-2.5 pt-3 pb-3 max-md:px-4 max-md:pb-[calc(max(0.75rem,env(safe-area-inset-bottom,0px))+var(--keyboard-inset,0px))]"
    >
      <Button
        type="button"
        data-entry-save=""
        className="max-md:w-full"
        aria-disabled={saving || undefined}
        onClick={sheet.save}
      >
        <PendingLabel pending={saving} pendingLabel={t`Saving…`}>
          {t`Save`}
        </PendingLabel>
      </Button>
      <p
        role="status"
        className={
          problem
            ? "min-h-5 text-[0.8125rem]/5 text-destructive tabular-nums max-md:order-first max-md:w-full"
            : "min-h-5 text-[0.8125rem]/5 text-muted-foreground tabular-nums max-md:order-first max-md:w-full"
        }
      >
        {failedCount > 0 ? (
          <Plural value={failedCount} one="# actual not saved" other="# actuals not saved" />
        ) : unplaced > 0 ? (
          <Plural
            value={unplaced}
            one="# pasted value has no row"
            other="# pasted values have no row"
          />
        ) : typedCount > 0 ? (
          <Plural value={typedCount} one="# actual filled in" other="# actuals filled in" />
        ) : null}
      </p>
    </div>
  );
}

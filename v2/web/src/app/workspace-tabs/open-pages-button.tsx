// Tablets (md up to lg): the strip needs lg (WT-9, WT-12) and the More sheet is phone only, so the
// top bar has an "Open pages" button with the count; it opens the same list as the More sheet.
import { useLingui } from "@lingui/react/macro";
import { PanelsTopLeftIcon } from "lucide-react";
import { useState } from "react";

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

import { OpenPagesList } from "./open-pages-list";
import { useTabsState } from "./store";

const rowClass =
  "press flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium";

/**
 * `hidden` set: the desktop strip's overflow control (research workspace-tabs.md "+{n}", Zendesk/
 * Fiori pattern): "+n" for the tabs scrolled out of view, opening the list of all open pages.
 */
export function OpenPagesButton({ hidden }: { hidden?: number } = {}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const count = useTabsState().tabs.length;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {hidden !== undefined ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className="press grid h-9 min-w-9 shrink-0 place-items-center rounded-lg px-2 text-sm font-medium text-muted-foreground tabular-nums hover:bg-muted hover:text-foreground"
        >
          {/* Name "+3 more open pages": starts with the visible text (SC 2.5.3). */}
          <span>+{hidden}</span>
          <span className="sr-only"> {t`more open pages`}</span>
        </button>
      ) : (
        <button
          type="button"
          aria-haspopup="dialog"
          title={t`Open pages`}
          onClick={() => setOpen(true)}
          className="press relative grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {/* Named by its content, not aria-label: the count badge is visible text (SC 2.5.3). */}
          <PanelsTopLeftIcon aria-hidden="true" className="size-5" />
          <span className="sr-only">{t`Open pages`}</span>
          {count > 0 ? (
            <span
              aria-hidden="true"
              className="absolute -end-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.625rem] font-semibold text-primary-foreground tabular-nums"
            >
              {count}
            </span>
          ) : null}
        </button>
      )}
      <SheetContent side="right" className="gap-0">
        <SheetHeader className="pe-14">
          <SheetTitle>{t`Open pages`}</SheetTitle>
        </SheetHeader>
        <div className="overflow-y-auto overscroll-contain px-4 pt-1 pb-4">
          <OpenPagesList onNavigate={() => setOpen(false)} rowClass={rowClass} titled={false} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

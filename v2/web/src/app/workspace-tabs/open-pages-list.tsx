// Below lg: the open pages as a list, in the phones' "More" sheet (WT-9) and in the tablets' "Open
// pages" sheet (open-pages-button.tsx). Same tabs as the desktop strip: a link per page (aria-current) and a separate close button.
import { useLingui } from "@lingui/react/macro";
import { useRouter } from "@tanstack/react-router";
import { PinIcon, XIcon } from "lucide-react";

import { cn } from "@/shared/lib/utils";

import { canClose, closeTab, openTab } from "./actions";
import { useTabsState } from "./store";
import { useTabLabels } from "./titles";

export function OpenPagesList({
  onNavigate,
  rowClass,
  titled = true,
}: {
  /** Closes the sheet after a page was chosen. */
  onNavigate: () => void;
  rowClass: string;
  /** False inside a sheet that is already titled "Open pages". */
  titled?: boolean;
}) {
  const { t } = useLingui();
  const router = useRouter();
  const state = useTabsState();
  const labelOf = useTabLabels(state.activeId);
  if (state.tabs.length === 0) return null;
  return (
    <nav
      aria-labelledby={titled ? "more-open-pages" : undefined}
      aria-label={titled ? undefined : t`Open pages`}
      // minmax(0,1fr) + min-w-0: a long unbreakable title truncates instead of widening the sheet (BR-1).
      className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5", titled && "border-t pt-6")}
    >
      {titled ? (
        <h2 id="more-open-pages" className="px-3 text-xs font-semibold text-muted-foreground">
          {t`Open pages`}
        </h2>
      ) : null}
      <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5">
        {state.tabs.map((tab) => {
          const label = labelOf(tab);
          const active = tab.id === state.activeId;
          return (
            <li key={tab.id} className="flex min-w-0 items-center gap-1">
              <a
                href={tab.href}
                aria-current={active ? "page" : undefined}
                onClick={(event) => {
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey)
                    return;
                  event.preventDefault();
                  openTab(router, tab);
                  onNavigate();
                }}
                className={cn(
                  rowClass,
                  "min-w-0 flex-1",
                  active && "bg-accent font-semibold text-accent-foreground",
                )}
              >
                {tab.pinned ? (
                  <>
                    <PinIcon aria-hidden="true" className="size-4 shrink-0" />
                    <span className="sr-only">{t`Pinned:`} </span>
                  </>
                ) : null}
                <span className="min-w-0 truncate">{label}</span>
              </a>
              {canClose(state, tab) ? (
                <button
                  type="button"
                  aria-label={t`Close ${label}`}
                  onClick={() => closeTab(router, tab.id)}
                  className="press grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
                >
                  <XIcon aria-hidden="true" className="size-5" />
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

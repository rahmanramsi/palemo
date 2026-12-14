// Typed text a field holds but has not turned into a form value yet (a date that doesn't parse,
// "13/45/2026"). The form value is unchanged, so the form's own dirty check misses it; the overlay
// still has to ask "Discard changes?" before closing (IA-22, F-9, F-r8-038).
import { createContext, useCallback, useContext, useEffect, useId, useState } from "react";

type Report = (id: string, unsaved: boolean) => void;

const UnsavedTextContext = createContext<Report | null>(null);

export const UnsavedTextProvider = UnsavedTextContext.Provider;

/** For an overlay: `[hasUnsavedText, report]`; pass `report` to UnsavedTextProvider. */
export function useUnsavedTextTracker(): [boolean, Report] {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const report = useCallback<Report>((id, unsaved) => {
    setIds((prev) => {
      if (prev.has(id) === unsaved) return prev;
      const next = new Set(prev);
      if (unsaved) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  return [ids.size > 0, report];
}

/** For a field: tells the enclosing overlay (if any) that it holds unsaved typed text. */
export function useReportUnsavedText(unsaved: boolean) {
  const report = useContext(UnsavedTextContext);
  const id = useId();
  useEffect(() => {
    if (!report) return;
    report(id, unsaved);
    return () => report(id, false);
  }, [report, id, unsaved]);
}

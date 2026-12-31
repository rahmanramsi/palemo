import { createContext, useCallback, useContext, useId, useLayoutEffect, useState } from "react";

type Report = (id: string, unsaved: boolean) => void;

const UnsavedTextContext = createContext<Report | null>(null);

export const UnsavedTextProvider = UnsavedTextContext.Provider;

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

export function useReportUnsavedText(unsaved: boolean) {
  const report = useContext(UnsavedTextContext);
  const id = useId();
  useLayoutEffect(() => {
    if (!report) return;
    report(id, unsaved);
    return () => report(id, false);
  }, [report, id, unsaved]);
}

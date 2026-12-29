import type { ReactNode } from "react";

import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { UnsavedTextProvider, useUnsavedTextTracker } from "@/shared/overlays/unsaved-text";

export function UnsavedTextGuard({ children }: { children: ReactNode }) {
  const [unsavedText, reportUnsavedText] = useUnsavedTextTracker();
  return (
    <UnsavedTextProvider value={reportUnsavedText}>
      {children}
      <DiscardChangesGuard dirty={unsavedText} allowSamePath />
    </UnsavedTextProvider>
  );
}

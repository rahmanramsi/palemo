import { createContext, use } from "react";

import type { PanelRef } from "@/features/dashboard/panel/panel-ref";

export interface PanelControl {
  root: string | undefined;
  open: (ref: PanelRef) => void;
}

export const PanelContext = createContext<PanelControl | null>(null);

export function usePanel(): PanelControl | null {
  return use(PanelContext);
}

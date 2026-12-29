import { createContext, use } from "react";

export type PickerStart = { onClosed: () => void };

export const PickerStartContext = createContext<PickerStart | null>(null);

export function usePickerStart(): PickerStart | null {
  return use(PickerStartContext);
}

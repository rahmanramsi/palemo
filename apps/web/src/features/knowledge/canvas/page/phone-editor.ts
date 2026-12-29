import type { PhoneEditingProps } from "@/features/knowledge/canvas/phone-editing/phone-editing-screen";
import { lazyWithRetry } from "@/shared/lib/lazy";

export type PhoneEditorProps = PhoneEditingProps;

export const phoneEditor = lazyWithRetry(
  () => import("@/features/knowledge/canvas/phone-editing/phone-editing-screen"),
);

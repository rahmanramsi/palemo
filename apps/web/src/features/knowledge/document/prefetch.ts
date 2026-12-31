import type { QueryClient } from "@tanstack/react-query";

import { prefetchContent } from "@/features/knowledge/document/document-content";
import { lazyWithRetry } from "@/shared/lib/lazy";

export const DocumentScreen = lazyWithRetry(
  () => import("@/features/knowledge/document/document-screen"),
);

export const loadDocumentScreen = () => DocumentScreen.preload();

export function prefetchDocument(queryClient: QueryClient, id: string) {
  void loadDocumentScreen();
  prefetchContent(queryClient, id);
}

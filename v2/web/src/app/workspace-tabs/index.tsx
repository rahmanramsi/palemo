// Open pages (workspace tabs). The shell imports only this file's lazy loaders, so the entry chunk
// carries no tab code (budget ≤ 4 kB gzip); the chunk is requested right after the shell loads.
import { lazyWithRetry } from "@/shared/lib/lazy";

const load = () => import("./chunk");

export const WorkspaceTabsController = lazyWithRetry(() =>
  load().then((m) => ({ default: m.WorkspaceTabsController })),
);
export const TabStrip = lazyWithRetry(() => load().then((m) => ({ default: m.TabStrip })));
export const OpenPagesButton = lazyWithRetry(() =>
  load().then((m) => ({ default: m.OpenPagesButton })),
);

void WorkspaceTabsController.preload();

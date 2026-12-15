import { lazyWithRetry } from "@/shared/lib/lazy";

const load = () => import("./chunk");

export const WorkspaceTabsController = lazyWithRetry(() =>
  load().then((m) => ({ default: m.WorkspaceTabsController })),
);
export const TabStrip = lazyWithRetry(() => load().then((m) => ({ default: m.TabStrip })));
export const EvictionNotice = lazyWithRetry(() =>
  load().then((m) => ({ default: m.EvictionNotice })),
);
export const OpenPagesButton = lazyWithRetry(() =>
  load().then((m) => ({ default: m.OpenPagesButton })),
);

void WorkspaceTabsController.preload();

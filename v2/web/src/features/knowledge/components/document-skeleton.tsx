import { SkeletonBlock } from "@/shared/async/skeletons";

export function DocumentPageSkeleton({ toolbar = false }: { toolbar?: boolean }) {
  return (
    <div
      data-slot="editor-canvas-skeleton"
      aria-hidden="true"
      className="absolute inset-0 flex flex-col bg-muted"
    >
      {toolbar ? <div className="h-12 shrink-0 border-b bg-background" /> : null}
      <div className="flex min-h-0 flex-1 justify-center p-4">
        <SkeletonBlock className="h-full w-full max-w-[794px] rounded-none" />
      </div>
    </div>
  );
}

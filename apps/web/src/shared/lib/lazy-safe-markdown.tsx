import { Suspense, useState, type ComponentType } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import type { SafeMarkdownProps } from "@/shared/lib/safe-markdown";
import { cn } from "@/shared/lib/utils";

const SafeMarkdown = lazyWithRetry(() => import("@/shared/lib/safe-markdown"));

let loaded: ComponentType<SafeMarkdownProps> | undefined;

export const safeMarkdownReady = async () => {
  const module = await SafeMarkdown.preload();
  loaded ??= module?.default;
};

export const preloadSafeMarkdown = () => void safeMarkdownReady();

const widths = ["100%", "96%", "88%", "92%", "70%"];

export function LazySafeMarkdown({
  fallbackLines = 6,
  ...props
}: SafeMarkdownProps & { fallbackLines?: number }) {
  const [Loaded] = useState(() => loaded);
  if (Loaded) return <Loaded {...props} />;
  return (
    <Suspense
      fallback={
        <div
          className={cn("grid max-w-[72ch] gap-[0.5lh] text-sm/6 md:text-base/7", props.className)}
        >
          {Array.from({ length: fallbackLines }, (_, i) => (
            <SkeletonText key={i} width={widths[i % widths.length] ?? "100%"} />
          ))}
          <LoadingStatus />
        </div>
      }
    >
      <SafeMarkdown {...props} />
    </Suspense>
  );
}

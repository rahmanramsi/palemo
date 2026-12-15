import { Suspense } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import type { SafeMarkdownProps } from "@/shared/lib/safe-markdown";
import { cn } from "@/shared/lib/utils";

const SafeMarkdown = lazyWithRetry(() => import("@/shared/lib/safe-markdown"));

export const preloadSafeMarkdown = () => void SafeMarkdown.preload();

const widths = ["100%", "96%", "88%", "92%", "70%"];

export function LazySafeMarkdown({
  fallbackLines = 6,
  ...props
}: SafeMarkdownProps & { fallbackLines?: number }) {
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

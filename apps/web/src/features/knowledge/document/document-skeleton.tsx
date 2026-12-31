import { useLingui } from "@lingui/react/macro";

import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { PageFrame } from "@/shared/components/page-frame";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const lines = ["100%", "94%", "97%", "62%"];

export function TextSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-6 text-base/[1.6]">
      {[0, 1].map((block) => (
        <div key={block} className="grid">
          {lines.map((width) => (
            <SkeletonText key={width} width={width} />
          ))}
        </div>
      ))}
      <LoadingStatus />
    </div>
  );
}

export function DocumentSkeleton({ crumbs }: { crumbs: readonly DetailCrumb[] }) {
  const { t } = useLingui();
  const phone = useIsMobile();
  if (phone) {
    return (
      <PageFrame title={t`Document`} heading="content" barTitle={<span />} pending body="fill">
        <div className="fixed inset-x-0 top-0 z-40 flex h-dvh flex-col bg-background">
          <div className="flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b px-4 pt-[env(safe-area-inset-top)]">
            <SkeletonBlock className="h-5 w-48 rounded-md" />
          </div>
          <div className="px-4 pt-4">
            <TextSkeleton />
          </div>
        </div>
      </PageFrame>
    );
  }
  return (
    <PageFrame
      title={t`Document`}
      pending
      crumbs={crumbs}
      body="fill"
      actions={<SkeletonBlock className="h-9 w-32 rounded-lg" />}
    >
      <div className="h-12 shrink-0 border-b" />
      <div className="mx-auto w-full max-w-184 px-14 pt-10">
        <SkeletonBlock className="mb-5 h-10 w-3/5 rounded-md" />
        <TextSkeleton />
      </div>
    </PageFrame>
  );
}

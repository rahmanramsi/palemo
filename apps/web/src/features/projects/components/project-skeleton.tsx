import { useLingui } from "@lingui/react/macro";

import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { PageFrame } from "@/shared/components/page-frame";
import { DETAIL_PANEL_ID, DETAIL_PANEL_STORAGE_KEY } from "@/shared/detail/detail-page";
import { useAreaCrumbs } from "@/shared/detail/detail-states";
import { useSidePanel } from "@/shared/detail/side-panel-state";

const propertyRows = 4;

function PropertyRows() {
  return (
    <div aria-hidden="true" className="grid gap-3">
      {Array.from({ length: propertyRows }, (_, i) => (
        <SkeletonText key={i} width="10rem" className="h-6" />
      ))}
    </div>
  );
}

export function ProjectSkeleton({ withActions }: { withActions: boolean }) {
  const { t } = useLingui();
  const [frameRef, panel] = useSidePanel(DETAIL_PANEL_STORAGE_KEY);
  const crumbs = useAreaCrumbs();
  return (
    <PageFrame
      title={t`Project`}
      pending
      crumbs={crumbs}
      frameRef={frameRef}
      actions={
        withActions ? (
          <SkeletonBlock className="h-9 w-20 rounded-lg sm:w-64 pointer-coarse:h-11" />
        ) : null
      }
      panel={{
        id: DETAIL_PANEL_ID,
        label: t`Properties`,
        state: panel,
        content: (
          <div className="grid gap-2">
            <SkeletonText width="5rem" className="h-7" />
            <PropertyRows />
          </div>
        ),
      }}
    >
      {panel.fits ? null : (
        <div className="rounded-xl border bg-card p-4">
          <PropertyRows />
        </div>
      )}
      <div aria-hidden="true" className="grid gap-4">
        <SkeletonText width="70%" className="h-5" />
        <SkeletonBlock className="h-9 rounded-lg" />
        <SkeletonBlock className="h-80 rounded-xl" />
      </div>
      <LoadingStatus />
    </PageFrame>
  );
}

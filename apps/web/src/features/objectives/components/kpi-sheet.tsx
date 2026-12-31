import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { KpiView, useKpiObjective } from "@/features/objectives/components/kpi-view";
import { useKpiSheetPanels } from "@/features/objectives/kpi-panels";
import { useKpi } from "@/features/objectives/queries";
import { ReaderBody, ReaderError, ReaderPending } from "@/shared/list-reader/reader-parts";

function SheetKpi({ kpiId, onClose }: { kpiId: string; onClose: () => void }) {
  const { t } = useLingui();
  const query = useKpi(kpiId);
  const panels = useKpiSheetPanels();
  const { settled } = useKpiObjective(query.data?.objective_id);
  if (query.data && settled)
    return (
      <ReaderBody>
        <KpiView
          key={kpiId}
          kpi={query.data}
          panels={panels}
          onDeleted={() => Promise.resolve(onClose())}
        />
      </ReaderBody>
    );
  if (query.error)
    return (
      <ReaderError
        error={query.error}
        errorTitle={t`KPI couldn’t be loaded`}
        unavailableTitle={t`KPI not available`}
        onRetry={() => void query.refetch()}
      />
    );
  return <ReaderPending />;
}

export function KpiSheet({ kpiId, onClose }: { kpiId: string | undefined; onClose: () => void }) {
  const { t } = useLingui();
  const [shownId, setShownId] = useState(kpiId);
  if (kpiId && kpiId !== shownId) setShownId(kpiId);
  return (
    <Sheet
      open={kpiId !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        className="@container/reader w-full gap-0 bg-card pt-[env(safe-area-inset-top,0px)] data-[side=right]:w-full data-[side=right]:md:w-[max(50%,34rem)] data-[side=right]:sm:max-w-[60rem]"
      >
        <SheetTitle className="sr-only">{t`KPI`}</SheetTitle>
        <div className="flex h-14 flex-none items-center justify-end gap-1 pe-4 max-md:pe-1.5">
          {shownId ? (
            <Link
              to="/kpis/$kpiId"
              params={{ kpiId: shownId }}
              className={buttonVariants({ variant: "ghost", className: "text-muted-foreground" })}
            >
              <ArrowUpRightIcon aria-hidden="true" data-icon="inline-start" />
              {t`Open page`}
            </Link>
          ) : null}
          <SheetClose
            render={
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground"
                aria-label={t`Close`}
              />
            }
          >
            <XIcon aria-hidden="true" />
          </SheetClose>
        </div>
        {shownId ? <SheetKpi kpiId={shownId} onClose={onClose} /> : null}
      </SheetContent>
    </Sheet>
  );
}

export default KpiSheet;

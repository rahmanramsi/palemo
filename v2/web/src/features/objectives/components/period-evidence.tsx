import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { ChevronDownIcon, ChevronUpIcon, PaperclipIcon } from "lucide-react";
import { useId, useState } from "react";

import type { KpiCheckin } from "@/api/generated/model/kpiCheckin";
import { Button } from "@/components/ui/button";
import { EvidenceItem } from "@/features/objectives/components/evidence-item";
import { useCheckinEvidence } from "@/features/objectives/evidence";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonBlock } from "@/shared/async/skeletons";

function PeriodEvidenceList({
  id,
  kpiId,
  checkinId,
}: {
  id: string;
  kpiId: string;
  checkinId: string;
}) {
  const { t } = useLingui();
  const query = useCheckinEvidence(kpiId, checkinId);
  if (query.error) {
    return (
      <ErrorState
        title={t`Evidence couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!query.data) return <SkeletonBlock className="h-10 w-full rounded-lg" />;
  return (
    <ul id={id} className="grid min-w-0 divide-y text-start" data-slot="period-evidence-list">
      {query.data.items.map((evidence) => (
        <li key={evidence.id}>
          <EvidenceItem kpiId={kpiId} evidence={evidence} />
        </li>
      ))}
    </ul>
  );
}

export function PeriodEvidence({ kpiId, checkin }: { kpiId: string; checkin: KpiCheckin }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const count = checkin.evidence_count;
  if (count <= 0) return null;
  const label = plural(count, { one: "# evidence item", other: "# evidence items" });
  const Chevron = open ? ChevronUpIcon : ChevronDownIcon;
  return (
    <div className="grid min-w-0 justify-items-start gap-1">
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="-ms-2 font-normal text-muted-foreground pointer-coarse:h-11"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
        data-period-evidence={count}
      >
        <PaperclipIcon aria-hidden="true" data-icon="inline-start" />
        <span className="font-numeric tabular-nums">{count}</span>
        <Chevron aria-hidden="true" data-icon="inline-end" />
      </Button>
      {open ? <PeriodEvidenceList id={id} kpiId={kpiId} checkinId={checkin.id} /> : null}
    </div>
  );
}

import { useLingui } from "@lingui/react/macro";
import { ChevronDownIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import type { UserSummary } from "@/api/generated/model/userSummary";
import { Button } from "@/components/ui/button";
import type { DetailFact, DetailFactEntry } from "@/shared/detail/detail-page";
import { useFormat } from "@/shared/lib/format";
import { revealOnOpen } from "@/shared/lib/motion";
import { cn } from "@/shared/lib/utils";

export interface DetailInfoProps {
  createdBy?: Pick<UserSummary, "name"> | null | undefined;
  createdAt?: string | undefined;
  updatedAt?: string | undefined;
  facts?: readonly DetailFactEntry[];
  defaultOpen?: boolean;
  className?: string;
}

function useInfoRows({ createdBy, createdAt, updatedAt, facts = [] }: DetailInfoProps) {
  const { t } = useLingui();
  const format = useFormat();
  const timestamp = (at: string) => (
    <span className="font-numeric tabular-nums">{format.dateTime(at)}</span>
  );
  const rows: DetailFact[] = [
    ...facts.filter((f): f is DetailFact => Boolean(f)),
    ...(createdBy ? [{ label: t`Created by`, value: createdBy.name }] : []),
    ...(createdAt ? [{ label: t`Created`, value: timestamp(createdAt) }] : []),
    ...(updatedAt && updatedAt !== createdAt
      ? [{ label: t`Updated`, value: timestamp(updatedAt) }]
      : []),
  ];
  return rows;
}

export function DetailInfo({ defaultOpen = false, className, ...info }: DetailInfoProps) {
  const rows = useInfoRows(info);
  return (
    <DetailInfoPanel rows={rows} defaultOpen={defaultOpen} {...(className ? { className } : {})} />
  );
}

export function DetailInfoLines(info: DetailInfoProps) {
  const rows = useInfoRows(info);
  if (rows.length === 0) return null;
  return (
    <dl
      data-slot="detail-info"
      className="grid min-w-0 grid-cols-1 gap-1 text-xs/5 text-muted-foreground"
    >
      {rows.map((row) => (
        <div key={row.label} className="grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] gap-x-2">
          <dt className="[overflow-wrap:anywhere]">{row.label}</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DetailInfoPanel({
  rows,
  defaultOpen = false,
  className,
}: {
  rows: readonly DetailFact[];
  defaultOpen?: boolean;
  className?: string;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(defaultOpen);
  const [toggled, setToggled] = useState(false);
  const headingId = useId();
  const panelId = useId();
  if (rows.length === 0) return null;
  return (
    <section
      aria-labelledby={headingId}
      data-slot="detail-info"
      className={cn("grid min-w-0 grid-cols-1 content-start rounded-xl border", className)}
    >
      <h2 id={headingId} className="font-heading text-base font-semibold">
        <Button
          type="button"
          variant="ghost"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            setOpen((v) => !v);
            setToggled(true);
          }}
          className="h-auto min-h-11 w-full justify-between rounded-xl px-4 text-base font-semibold"
        >
          {t`Info`}
          <ChevronDownIcon
            aria-hidden="true"
            data-icon="inline-end"
            className={cn(
              "transition-transform motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </Button>
      </h2>
      <div id={panelId} hidden={!open} className={cn("px-4 pb-4", toggled && revealOnOpen)}>
        <dl className="grid grid-cols-[fit-content(50%)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          {rows.map((row) => (
            <InfoRow key={row.label} label={row.label}>
              {row.value}
            </InfoRow>
          ))}
        </dl>
      </div>
    </section>
  );
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right [overflow-wrap:anywhere]">{children}</dd>
    </>
  );
}

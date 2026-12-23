import { useLingui } from "@lingui/react/macro";
import {
  ArchiveIcon,
  ChevronDownIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import type { Mission } from "@/api/generated/model/mission";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MISSIONS_MAX } from "@/features/objectives/missions";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { DetailFacts, type DetailFactEntry } from "@/shared/detail/detail-page";
import { revealOnOpen } from "@/shared/lib/motion";
import { cn } from "@/shared/lib/utils";

export interface StatementEditing {
  onEditVision: () => void;
  onAddMission: () => void;
  onEditMission: (mission: Mission) => void;
  onArchiveMission: (mission: Mission) => void;
}

function StatementLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <dt className="flex min-h-7 items-center justify-between gap-2 text-sm font-medium text-muted-foreground pointer-coarse:min-h-11">
      <span>{children}</span>
      {action}
    </dt>
  );
}

const labelActionClass = "-me-2 pointer-coarse:h-11";

function MissionMenu({ mission, editing }: { mission: Mission; editing: StatementEditing }) {
  const { t } = useLingui();
  const number = mission.number ?? "";
  const name = t`Mission ${number}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t`Actions for ${name}`}
            className="pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => editing.onEditMission(mission)}>
          <PencilIcon aria-hidden="true" />
          {t`Edit`}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => editing.onArchiveMission(mission)}>
          <ArchiveIcon aria-hidden="true" />
          {t`Archive`}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Missions({
  missions,
  empty,
  editing,
}: {
  missions: readonly Mission[];
  empty: string;
  editing: StatementEditing | undefined;
}) {
  const { t } = useLingui();
  const full = missions.length >= MISSIONS_MAX;
  return (
    <div className="grid min-w-0 content-start gap-1">
      <StatementLabel
        action={
          editing ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={labelActionClass}
              disabled={full}
              onClick={editing.onAddMission}
            >
              <PlusIcon aria-hidden="true" data-icon="inline-start" />
              {full ? t`Mission limit reached (${MISSIONS_MAX})` : t`Add mission`}
            </Button>
          ) : null
        }
      >
        {t`Missions`}
      </StatementLabel>
      <dd className="max-w-[65ch] text-sm [overflow-wrap:anywhere]">
        {missions.length === 0 ? (
          <span className="text-muted-foreground">{empty}</span>
        ) : (
          <ol className="grid">
            {missions.map((m) => (
              <li
                key={m.id}
                className={
                  editing
                    ? "grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start gap-x-1"
                    : "grid grid-cols-[1.5rem_minmax(0,1fr)]"
                }
              >
                <span className="font-numeric text-muted-foreground tabular-nums">{m.number}</span>
                <span>{m.text}</span>
                {editing ? <MissionMenu mission={m} editing={editing} /> : null}
              </li>
            ))}
          </ol>
        )}
      </dd>
    </div>
  );
}

function Statement({
  label,
  value,
  empty,
  action,
}: {
  label: string;
  value: string | null;
  empty: string;
  action?: ReactNode;
}) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <StatementLabel action={action}>{label}</StatementLabel>
      <dd className="max-w-[65ch] text-sm [overflow-wrap:anywhere] whitespace-pre-line">
        {value ?? <span className="text-muted-foreground">{empty}</span>}
      </dd>
    </div>
  );
}

export function DivisionAbout({
  division,
  editing,
  facts,
}: {
  division: Division;
  editing?: StatementEditing | undefined;
  facts: readonly DetailFactEntry[];
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="grid gap-3">
      <Button
        id={headingId}
        type="button"
        variant="ghost"
        size="sm"
        className="-ms-2 w-fit pointer-coarse:h-11"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronDownIcon
          aria-hidden="true"
          data-icon="inline-start"
          className={cn("transition-transform motion-reduce:transition-none", open && "rotate-180")}
        />
        {t`About division`}
      </Button>
      <div id={panelId} hidden={!open} className={cn("grid gap-4", revealOnOpen)}>
        <DetailFacts facts={facts} />
        <dl className="grid gap-4 md:grid-cols-2">
          <Statement
            label={t`Vision`}
            value={division.vision}
            empty={t`No vision yet`}
            action={
              editing ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={labelActionClass}
                  onClick={editing.onEditVision}
                >
                  <PencilIcon aria-hidden="true" data-icon="inline-start" />
                  {t`Edit vision`}
                </Button>
              ) : null
            }
          />
          <Missions missions={division.missions} empty={t`No missions yet`} editing={editing} />
        </dl>
      </div>
    </section>
  );
}

export function StatementsSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-3">
      <SkeletonBlock className="h-8 w-40 rounded-lg pointer-coarse:h-11" />
    </div>
  );
}

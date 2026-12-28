import { useLingui } from "@lingui/react/macro";
import { PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import { Button } from "@/components/ui/button";

function AboutItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" className="-ms-2 text-tone-text" onClick={onClick}>
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {label}
    </Button>
  );
}

export function DivisionAbout({
  division,
  onAddVision,
  onChooseSupervisor,
}: {
  division: Division;
  onAddVision: (() => void) | undefined;
  onChooseSupervisor: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const { vision, supervisors } = division;
  return (
    <dl className="grid gap-5">
      {vision !== null ? (
        <AboutItem label={t`Vision`}>
          <p className="whitespace-pre-line">{vision}</p>
        </AboutItem>
      ) : onAddVision ? (
        <AboutItem label={t`Vision`}>
          <AddButton label={t`Add vision`} onClick={onAddVision} />
        </AboutItem>
      ) : null}
      <AboutItem label={supervisors.length > 1 ? t`Supervisors` : t`Supervisor`}>
        {supervisors.length > 0 ? (
          <ul className="grid gap-1">
            {supervisors.map((person) => (
              <li key={person.id}>{person.name}</li>
            ))}
          </ul>
        ) : onChooseSupervisor ? (
          <AddButton label={t`Choose supervisor`} onClick={onChooseSupervisor} />
        ) : (
          <span className="text-muted-foreground">{t`No supervisor`}</span>
        )}
      </AboutItem>
    </dl>
  );
}

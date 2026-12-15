import { useLingui } from "@lingui/react/macro";

export function TemplateEndDay({ days, taskCount }: { days: number; taskCount: number }) {
  const { t } = useLingui();
  if (taskCount === 0)
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">–</span>
        <span className="sr-only">{t`No tasks`}</span>
      </span>
    );
  return <span className="font-numeric tabular-nums">{t`Ends on day ${days}`}</span>;
}

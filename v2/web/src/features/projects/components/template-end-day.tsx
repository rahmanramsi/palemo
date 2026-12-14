// The span of a template's plan, one wording in the list, detail and builder (F-r8-007): the day
// its last task is due. A project from the template ends on start date + that day
// (`duration_days` = largest `offset_due_days`), and task rows read "Day n" the same way.
import { useLingui } from "@lingui/react/macro";

/** "Ends on day 9"; a template without tasks has no end: a muted "–" (W-11, F-r7-037). */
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

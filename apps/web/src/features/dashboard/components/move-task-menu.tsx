import { useLingui } from "@lingui/react/macro";
import { ArrowRightLeftIcon } from "lucide-react";

import type { Task } from "@/api/generated/model/task";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { moveCandidates } from "@/features/dashboard/workload-load";
import { PersonInitials } from "@/shared/display/person-initials";
import { useFormat } from "@/shared/lib/format";

export function MoveTaskMenu({
  task,
  members,
  pending,
  disabled,
  onMove,
}: {
  task: Task;
  members: readonly UserSummary[];
  pending: boolean;
  disabled: boolean;
  onMove: (to: UserSummary) => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const people = moveCandidates(members, task.assignees);
  if (people.length === 0) return null;
  const { title } = task;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={t`Move ${title}`}
            aria-busy={pending || undefined}
            className="ms-auto active:scale-[0.97] pointer-coarse:h-11"
          />
        }
      >
        <ArrowRightLeftIcon aria-hidden="true" data-icon="inline-start" />
        {t`Move`}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-80 max-w-[calc(100vw-1rem)]">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex justify-between gap-3">
            <span>{t`Move to`}</span>
            <span>{t`Open tasks`}</span>
          </DropdownMenuLabel>
          {people.map((person) => (
            <DropdownMenuItem key={person.id} label={person.name} onClick={() => onMove(person)}>
              <PersonInitials name={person.name} />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{person.name}</span>
              <span className="shrink-0 font-numeric text-muted-foreground tabular-nums">
                {format.number(person.open_task_count ?? 0)}
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
